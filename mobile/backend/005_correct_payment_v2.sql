-- Laboratory only: explicit replacement of a confirmed payment, preserving history.
begin;
create table sector6.payment_corrections (
 command_id text primary key references sector6.payment_void_events(command_id),
 home_id uuid not null references sector6.homes(id),
 replacement_id uuid not null,
 command_payload jsonb not null,
 created_at timestamptz not null default clock_timestamp(),
 unique(replacement_id),
 foreign key(home_id,replacement_id) references sector6.payments(home_id,id)
);
alter table sector6.payment_corrections enable row level security;
revoke all on sector6.payment_corrections from public,anon,authenticated;

create function sector6.correct_payment_v2(
 p_command_id text,p_home_ref text,p_payment_ref text,p_expected_amount bigint,p_expected_paid_on date,
 p_new_ref text,p_new_amount bigint,p_new_paid_on date,p_allocations jsonb
) returns text
language plpgsql volatile security invoker set search_path=pg_catalog
as $$
declare v_home uuid; v_new uuid; v_payload jsonb; v_existing jsonb; v_result text; v_inserted integer;
begin
 if p_new_ref is null or p_new_ref !~ '^[A-Za-z0-9_-]{1,120}$'
 or p_new_ref=p_payment_ref or p_new_amount is null or p_new_amount not between 1 and 1000000000
 or p_new_paid_on is null or not isfinite(p_new_paid_on)
 or jsonb_typeof(p_allocations) is distinct from 'array' then
  raise exception using errcode='22023',message='INVALID_CORRECTION';
 end if;
 if jsonb_array_length(p_allocations)>100000 then raise exception using errcode='22023',message='INVALID_CORRECTION';end if;
 -- Validate every allocation before casting; exact shape, integer cents, stable reference.
 if exists(select 1 from jsonb_array_elements(p_allocations) a(value)
 where jsonb_typeof(a.value) is distinct from 'object'
 or not (a.value ? 'charge_ref' and a.value ? 'amount_cents')
 or (a.value - 'charge_ref' - 'amount_cents') <> '{}'::jsonb
 or jsonb_typeof(a.value->'charge_ref') is distinct from 'string'
 or coalesce(a.value->>'charge_ref','') !~ '^[A-Za-z0-9_-]{1,120}$'
 or jsonb_typeof(a.value->'amount_cents') is distinct from 'number'
 or coalesce(a.value->>'amount_cents','') !~ '^[1-9][0-9]{0,9}$') then
  raise exception using errcode='22023',message='INVALID_CORRECTION_ALLOCATION';
 end if;
 if exists(select 1 from jsonb_to_recordset(p_allocations) a(charge_ref text,amount_cents bigint) where a.amount_cents>1000000000)
 or exists(select 1 from jsonb_to_recordset(p_allocations) a(charge_ref text,amount_cents bigint) group by a.charge_ref having count(*)>1)
 or (select coalesce(sum(a.amount_cents),0) from jsonb_to_recordset(p_allocations) a(charge_ref text,amount_cents bigint))>p_new_amount then
  raise exception using errcode='22023',message='INVALID_CORRECTION_ALLOCATION';
 end if;
 v_payload:=jsonb_build_object('home_ref',p_home_ref,'payment_ref',p_payment_ref,'expected_amount',p_expected_amount,
  'expected_paid_on',p_expected_paid_on,'new_ref',p_new_ref,'new_amount',p_new_amount,'new_paid_on',p_new_paid_on,
  'allocations',(select coalesce(jsonb_agg(a.value order by a.value->>'charge_ref'),'[]'::jsonb) from jsonb_array_elements(p_allocations) a(value)));
 -- Lock order: correction commands, void commands, dwelling. All future writers must follow it.
 lock table sector6.payment_corrections in share row exclusive mode;
 select command_payload into v_existing from sector6.payment_corrections where command_id=p_command_id;
 if found then
  if v_existing is distinct from v_payload then raise exception using errcode='23505',message='CORRECTION_COMMAND_CONFLICT';end if;
  return 'duplicate';
 end if;
 v_result:=sector6.void_payment_v2(p_command_id,p_home_ref,p_payment_ref,p_expected_amount,p_expected_paid_on);
 if v_result<>'voided' then raise exception using errcode='22023',message='VOID_ALREADY_APPLIED';end if;
 select home_id into strict v_home from sector6.payment_void_events where command_id=p_command_id;
 -- Unique stable ref prevents replacement from overwriting an existing record.
 insert into sector6.payments(home_id,source_ref,paid_on,amount_cents,status)
 values(v_home,p_new_ref,p_new_paid_on,p_new_amount,'confirmed') returning id into v_new;
 insert into sector6.allocations(home_id,payment_id,charge_id,amount_cents)
 select v_home,v_new,c.id,a.amount_cents
 from jsonb_to_recordset(p_allocations) a(charge_ref text,amount_cents bigint)
 join sector6.charges c on c.home_id=v_home and c.source_ref=a.charge_ref;
 get diagnostics v_inserted=row_count;
 if v_inserted<>jsonb_array_length(p_allocations) then raise exception using errcode='22023',message='INVALID_ALLOCATION_REF';end if;
 if exists(select 1 from sector6.charges c where c.home_id=v_home and
  coalesce((select sum(a.amount_cents) from sector6.allocations a where a.charge_id=c.id),0)+
  coalesce((select sum(h.amount_cents) from sector6.historical_coverage h where h.charge_id=c.id),0)>c.amount_cents) then
  raise exception using errcode='22023',message='OVERALLOCATED';
 end if;
 insert into sector6.payment_corrections(command_id,home_id,replacement_id,command_payload) values(p_command_id,v_home,v_new,v_payload);
 insert into sector6.audit_log(home_id,action,source_ref) values(v_home,'payment_correction_v2',p_command_id);
 return 'corrected';
end;
$$;
revoke all on function sector6.correct_payment_v2(text,text,text,bigint,date,text,bigint,date,jsonb) from public,anon,authenticated;
commit;
