-- Laboratory only: atomic INITIAL import for one previously empty dwelling.
-- No API role may execute this function. Trusted server validates v2 and recomputes digest.
begin;
alter table sector6.import_batches drop constraint import_batches_contract_version_check;
alter table sector6.import_batches add check (contract_version in (1,2));
create or replace function sector6.register_import_batch(p_batch_id text,p_version integer,p_digest text)
returns text
language plpgsql
volatile
security invoker
set search_path = pg_catalog
as $$
declare existing sector6.import_batches%rowtype;
begin
  if p_batch_id is null or p_batch_id !~ '^[A-Za-z0-9_-]{1,120}$'
     or (p_version is null or p_version not in (1,2))
     or p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then
    raise exception using errcode='22023', message='INVALID_IMPORT_BATCH';
  end if;

  -- Serialize acceptance, including distinct IDs for the same content.
  -- Release automatically at transaction end. Unique constraints also enforce integrity.
  lock table sector6.import_batches in share row exclusive mode;
  select * into existing from sector6.import_batches b where b.batch_id=p_batch_id;
  if found then
    if existing.contract_version<>p_version or existing.digest<>p_digest then
      raise exception using errcode='23505',message='BATCH_ID_CONFLICT';
    end if;
    return 'duplicate';
  end if;
  if exists(select 1 from sector6.import_batches b where b.contract_version=p_version and b.digest=p_digest) then
    return 'duplicate';
  end if;
  insert into sector6.import_batches(batch_id,contract_version,digest)
    values(p_batch_id,p_version,p_digest);
  return 'new';
end;
$$;
revoke all on function sector6.register_import_batch(text,integer,text) from public,anon,authenticated;

create table sector6.home_source_refs (
 home_ref text primary key check(home_ref ~ '^[A-Za-z0-9_-]{1,120}$'),
 home_id uuid not null unique references sector6.homes(id)
);
create table sector6.historical_coverage (
 home_id uuid not null references sector6.homes(id),
 source_ref text not null check(source_ref ~ '^[A-Za-z0-9_-]{1,120}$'),
 charge_id uuid not null,
 amount_cents bigint not null check(amount_cents between 1 and 1000000000),
 primary key(home_id,source_ref,charge_id),
 foreign key(home_id,charge_id) references sector6.charges(home_id,id)
);
alter table sector6.home_source_refs enable row level security;
alter table sector6.historical_coverage enable row level security;
revoke all on sector6.home_source_refs,sector6.historical_coverage from public,anon,authenticated;
grant select on sector6.historical_coverage to authenticated;
create policy own_historical_coverage on sector6.historical_coverage for select to authenticated
 using (exists(select 1 from sector6.memberships m where m.home_id=historical_coverage.home_id and m.user_id=(select auth.uid()) and m.active));

-- Keep source civil dates separate from timestamps; do not invent a time of issuance.
alter table sector6.receipts alter column issued_at drop not null;
alter table sector6.receipts add column issued_on date;
alter table sector6.receipts add column source_ref text;
alter table sector6.receipts add check (issued_at is not null or issued_on is not null);
alter table sector6.receipts add unique(home_id,source_ref);

create function sector6.import_initial_v2(p_snapshot jsonb,p_digest text)
returns text
language plpgsql
security invoker
set search_path=pg_catalog
as $$
declare v_home uuid; v_ref text; v_batch text; v_result text; v_n integer; v_inserted integer; v_collection text;
begin
 if jsonb_typeof(p_snapshot) is distinct from 'object' or p_snapshot->'version' is distinct from '2'::jsonb then
  raise exception using errcode='22023',message='INVALID_SNAPSHOT';
 end if;
 v_batch:=p_snapshot->>'batch_id';
 foreach v_collection in array array['charges','payments','allocations','historical_coverage','receipts'] loop
  if jsonb_typeof(p_snapshot->v_collection) is distinct from 'array' then
   raise exception using errcode='22023',message='INVALID_COLLECTION';
  end if;
  if jsonb_array_length(p_snapshot->v_collection)>100000 then
   raise exception using errcode='22023',message='INVALID_COLLECTION';
  end if;
 end loop;
 -- Only trusted server may supply digest. Registration and inserts share a transaction.
 v_result:=sector6.register_import_batch(v_batch,2,p_digest);
 if v_result='duplicate' then return v_result; end if;
 -- One approved mapping, no implicit dwelling creation or number-based authorization.
 select count(distinct rowdata->>'home_ref'),min(rowdata->>'home_ref')
 into v_n,v_ref from (
  select jsonb_array_elements(p_snapshot->'charges') rowdata
  union all select jsonb_array_elements(p_snapshot->'payments')
  union all select jsonb_array_elements(p_snapshot->'allocations')
  union all select jsonb_array_elements(p_snapshot->'historical_coverage')
  union all select jsonb_array_elements(p_snapshot->'receipts')
 ) rows;
 if v_n<>1 or v_ref is null then raise exception using errcode='22023',message='SINGLE_HOME_REQUIRED'; end if;
 foreach v_collection in array array['charges','payments','allocations','historical_coverage','receipts'] loop
  if exists(select 1 from jsonb_array_elements(p_snapshot->v_collection) a(value) where a.value->>'home_ref' is distinct from v_ref) then
   raise exception using errcode='22023',message='SINGLE_HOME_REQUIRED';
  end if;
 end loop;
 select h.id into v_home from sector6.home_source_refs m join sector6.homes h on h.id=m.home_id where m.home_ref=v_ref for update of h;
 if not found then raise exception using errcode='22023',message='UNMAPPED_HOME'; end if;
 -- All ledger writers must use this discipline; initial loader refuses any existing ledger.
 if exists(select 1 from sector6.charges where home_id=v_home)
  or exists(select 1 from sector6.payments where home_id=v_home)
  or exists(select 1 from sector6.receipts where home_id=v_home) then
  raise exception using errcode='22023',message='HOME_NOT_EMPTY';
 end if;
 -- Pending/unrecognized rows require private quarantine design, not silent omission.
 if exists(select 1 from jsonb_array_elements(p_snapshot->'payments') a(value) where coalesce(a.value->>'status','') not in ('confirmed','void')) then
  raise exception using errcode='22023',message='UNSUPPORTED_PAYMENT_STATE';
 end if;
 insert into sector6.charges(home_id,source_ref,concept,period,amount_cents)
 select v_home,c.source_ref,c.concept,c.period,c.amount_cents from jsonb_to_recordset(p_snapshot->'charges') c(source_ref text,concept text,period date,amount_cents bigint);
 if exists(select 1 from sector6.charges where home_id=v_home and concept='mensualidad' and period is null) then
  raise exception using errcode='22023',message='MISSING_PERIOD';
 end if;
 insert into sector6.payments(home_id,source_ref,paid_on,amount_cents,status)
 select v_home,p.source_ref,p.paid_on,p.amount_cents,p.status from jsonb_to_recordset(p_snapshot->'payments') p(source_ref text,paid_on date,amount_cents bigint,status text);
 insert into sector6.allocations(home_id,payment_id,charge_id,amount_cents)
 select v_home,p.id,c.id,a.amount_cents
 from jsonb_to_recordset(p_snapshot->'allocations') a(payment_ref text,charge_ref text,amount_cents bigint)
 join sector6.payments p on p.home_id=v_home and p.source_ref=a.payment_ref and p.status='confirmed'
 join sector6.charges c on c.home_id=v_home and c.source_ref=a.charge_ref;
 get diagnostics v_inserted=row_count;
 if v_inserted<>jsonb_array_length(p_snapshot->'allocations') then raise exception using errcode='22023',message='INVALID_ALLOCATION_REF'; end if;
 insert into sector6.historical_coverage(home_id,source_ref,charge_id,amount_cents)
 select v_home,a.source_ref,c.id,a.amount_cents
 from jsonb_to_recordset(p_snapshot->'historical_coverage') a(source_ref text,charge_ref text,amount_cents bigint)
 join sector6.charges c on c.home_id=v_home and c.source_ref=a.charge_ref and c.concept='mensualidad';
 get diagnostics v_inserted=row_count;
 if v_inserted<>jsonb_array_length(p_snapshot->'historical_coverage') then raise exception using errcode='22023',message='INVALID_COVERAGE_REF'; end if;
 if exists(select 1 from sector6.payments p join sector6.allocations a on a.payment_id=p.id where p.home_id=v_home group by p.id,p.amount_cents having sum(a.amount_cents)>p.amount_cents)
 or exists(select 1 from sector6.charges c where c.home_id=v_home and
  coalesce((select sum(a.amount_cents) from sector6.allocations a where a.charge_id=c.id),0)+
  coalesce((select sum(h.amount_cents) from sector6.historical_coverage h where h.charge_id=c.id),0)>c.amount_cents) then
  raise exception using errcode='22023',message='OVERALLOCATED';
 end if;
 insert into sector6.receipts(home_id,payment_id,source_ref,folio,issued_on,status)
 select v_home,p.id,r.source_ref,r.folio,r.issued_on,r.status
 from jsonb_to_recordset(p_snapshot->'receipts') r(source_ref text,payment_ref text,folio text,issued_on date,status text)
 join sector6.payments p on p.home_id=v_home and p.source_ref=r.payment_ref
 where (r.status='void' or (r.status='issued' and p.status='confirmed')) and r.issued_on>=p.paid_on;
 get diagnostics v_inserted=row_count;
 if v_inserted<>jsonb_array_length(p_snapshot->'receipts') then raise exception using errcode='22023',message='INVALID_RECEIPT_REF'; end if;
 insert into sector6.audit_log(home_id,action,source_ref) values(v_home,'initial_import_v2',v_batch);
 return 'imported';
end;
$$;
revoke all on function sector6.import_initial_v2(jsonb,text) from public,anon,authenticated;
commit;
