-- Laboratory-only explicit payment cancellation. No API execution grants.
begin;
create table sector6.payment_void_events (
 command_id text primary key check(command_id ~ '^[A-Za-z0-9_-]{1,120}$'),
 home_id uuid not null references sector6.homes(id),
 payment_id uuid not null,
 expected_amount_cents bigint not null check(expected_amount_cents between 1 and 1000000000),
 expected_paid_on date not null,
 prior_allocations jsonb not null,
 prior_receipts jsonb not null,
 created_at timestamptz not null default clock_timestamp(),
 unique(payment_id),
 foreign key(home_id,payment_id) references sector6.payments(home_id,id)
);
alter table sector6.payment_void_events enable row level security;
revoke all on sector6.payment_void_events from public,anon,authenticated;

-- Caller must establish authorization and an explicit cancellation from Tesorería.
-- A missing row in a spreadsheet is NOT a cancellation.
create function sector6.void_payment_v2(p_command_id text,p_home_ref text,p_payment_ref text,p_expected_amount bigint,p_expected_paid_on date)
returns text
language plpgsql
volatile
security invoker
set search_path=pg_catalog
as $$
declare v_home uuid; v_payment sector6.payments%rowtype; v_event sector6.payment_void_events%rowtype;
begin
 if p_command_id is null or p_command_id !~ '^[A-Za-z0-9_-]{1,120}$'
 or p_home_ref is null or p_home_ref !~ '^[A-Za-z0-9_-]{1,120}$'
 or p_payment_ref is null or p_payment_ref !~ '^[A-Za-z0-9_-]{1,120}$'
 or p_expected_amount is null or p_expected_amount not between 1 and 1000000000
 or p_expected_paid_on is null or not isfinite(p_expected_paid_on) then
  raise exception using errcode='22023',message='INVALID_VOID_COMMAND';
 end if;
 -- Serializes command identity; all ledger writers must also lock the home.
 lock table sector6.payment_void_events in share row exclusive mode;
 select h.id into v_home from sector6.home_source_refs m join sector6.homes h on h.id=m.home_id
 where m.home_ref=p_home_ref for update of h;
 if not found then raise exception using errcode='22023',message='UNMAPPED_HOME';end if;
 select * into v_payment from sector6.payments where home_id=v_home and source_ref=p_payment_ref for update;
 if not found then raise exception using errcode='22023',message='PAYMENT_NOT_FOUND';end if;
 select * into v_event from sector6.payment_void_events where command_id=p_command_id;
 if found then
  if v_event.home_id is distinct from v_home or v_event.payment_id is distinct from v_payment.id
  or v_event.expected_amount_cents is distinct from p_expected_amount or v_event.expected_paid_on is distinct from p_expected_paid_on then
   raise exception using errcode='23505',message='VOID_COMMAND_CONFLICT';
  end if;
  if v_payment.status<>'void' then raise exception using errcode='22023',message='VOID_STATE_MISMATCH';end if;
  return 'duplicate';
 end if;
 if v_payment.amount_cents<>p_expected_amount or v_payment.paid_on<>p_expected_paid_on then
  raise exception using errcode='22023',message='PAYMENT_CHANGED';
 end if;
 if v_payment.status<>'confirmed' then raise exception using errcode='22023',message='PAYMENT_NOT_CONFIRMED';end if;
 -- Preserve prior state in private event; historical credits are independent and untouched.
 insert into sector6.payment_void_events(command_id,home_id,payment_id,expected_amount_cents,expected_paid_on,prior_allocations,prior_receipts)
 values(p_command_id,v_home,v_payment.id,p_expected_amount,p_expected_paid_on,
  coalesce((select jsonb_agg(jsonb_build_object('charge_id',a.charge_id,'amount_cents',a.amount_cents) order by a.charge_id) from sector6.allocations a where a.home_id=v_home and a.payment_id=v_payment.id),'[]'::jsonb),
  coalesce((select jsonb_agg(jsonb_build_object('receipt_id',r.id,'status',r.status) order by r.id) from sector6.receipts r where r.home_id=v_home and r.payment_id=v_payment.id),'[]'::jsonb));
 delete from sector6.allocations where home_id=v_home and payment_id=v_payment.id;
 update sector6.receipts set status='void' where home_id=v_home and payment_id=v_payment.id and status='issued';
 update sector6.payments set status='void' where home_id=v_home and id=v_payment.id;
 insert into sector6.audit_log(home_id,action,source_ref) values(v_home,'payment_void_v2',p_command_id);
 return 'voided';
end;
$$;
revoke all on function sector6.void_payment_v2(text,text,text,bigint,date) from public,anon,authenticated;
commit;
