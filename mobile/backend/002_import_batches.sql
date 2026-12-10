-- Migration 002: persistent replay guard. PostgreSQL 16 test environment only.
-- No ledger entries or financial writes are made by this migration.
begin;

create table sector6.import_batches (
  batch_id text primary key check (batch_id ~ '^[A-Za-z0-9_-]{1,120}$'),
  contract_version integer not null check (contract_version = 1),
  digest text not null check (digest ~ '^[0-9a-f]{64}$'),
  registered_at timestamptz not null default clock_timestamp(),
  unique (contract_version,digest)
);
alter table sector6.import_batches enable row level security;
revoke all on sector6.import_batches from public,anon,authenticated;

-- Only a trusted server transaction may register an already validated snapshot.
-- Registration and ALL eventual financial writes must be in the same transaction.
-- 'new' means the caller may proceed with writes; 'duplicate' means no writes.
-- Do not commit a 'new' registration alone in the real importer.
-- The v1 digest excludes batch_id but includes the canonical validated content.
-- Caller must recompute it server-side, never trust a digest supplied by a client.
-- Batch IDs are immutable after acceptance; a digest reused under another ID is rejected as a duplicate.
create function sector6.register_import_batch(p_batch_id text,p_version integer,p_digest text)
returns text
language plpgsql
volatile
security invoker
set search_path = pg_catalog
as $$
declare existing sector6.import_batches%rowtype;
begin
  if p_batch_id is null or p_batch_id !~ '^[A-Za-z0-9_-]{1,120}$'
     or p_version is distinct from 1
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
-- No API role receives execution or table access. Service role provisioning is pending.
commit;
