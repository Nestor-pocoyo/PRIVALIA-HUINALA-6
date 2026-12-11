-- Lab-only incremental guard; apply after 003. No financial writes.
-- Do not apply to the existing production portal/INDEX database.
begin;
create table sector6.import_batch_aliases (
 batch_id text primary key check(batch_id ~ '^[A-Za-z0-9_-]{1,120}$'),
 canonical_batch_id text not null references sector6.import_batches(batch_id) on delete restrict,
 registered_at timestamptz not null default clock_timestamp(),
 check(batch_id<>canonical_batch_id)
);
alter table sector6.import_batch_aliases enable row level security;
revoke all on sector6.import_batch_aliases from public,anon,authenticated;
-- All callers must use the same transaction and server-side digest validation.
-- Lock on canonical import_batches serializes both canonical and alias acceptance.
create or replace function sector6.register_import_batch(p_batch_id text,p_version integer,p_digest text)
returns text
language plpgsql
volatile
security invoker
set search_path = pg_catalog
as $$
declare existing sector6.import_batches%rowtype; canonical_id text;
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
  -- Preserve every accepted identity, including alternative IDs for identical content.
  select b.* into existing from sector6.import_batch_aliases a
  join sector6.import_batches b on b.batch_id=a.canonical_batch_id
  where a.batch_id=p_batch_id;
  if found then
    if existing.contract_version<>p_version or existing.digest<>p_digest then
      raise exception using errcode='23505',message='BATCH_ID_CONFLICT';
    end if;
    return 'duplicate';
  end if;
  select b.batch_id into canonical_id from sector6.import_batches b
  where b.contract_version=p_version and b.digest=p_digest;
  if found then
    insert into sector6.import_batch_aliases(batch_id,canonical_batch_id)
      values(p_batch_id,canonical_id);
    return 'duplicate';
  end if;
  insert into sector6.import_batches(batch_id,contract_version,digest)
    values(p_batch_id,p_version,p_digest);
  return 'new';
end;
$$;
revoke all on function sector6.register_import_batch(text,integer,text) from public,anon,authenticated;

commit;
