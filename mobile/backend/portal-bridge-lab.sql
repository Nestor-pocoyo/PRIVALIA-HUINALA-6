-- LAB ONLY. Test with synthetic public portal tables; not a production migration.
-- Deliberately separate roles: owner cannot log in; server cannot SELECT underlying tables.
begin;
create role sector6_bridge_owner nologin nosuperuser nobypassrls noinherit;
create role sector6_bridge_server nologin nosuperuser nobypassrls noinherit;
create schema sector6_internal;
revoke all on schema sector6_internal from public,anon,authenticated;
grant usage on schema sector6_internal to sector6_bridge_server,sector6_bridge_owner;
grant usage on schema sector6,public to sector6_bridge_owner;
grant select(home_id,user_id,active) on sector6.memberships to sector6_bridge_owner;
grant select(home_id,home_ref) on sector6.home_source_refs to sector6_bridge_owner;
create policy bridge_membership_read on sector6.memberships for select to sector6_bridge_owner using (true);
create policy bridge_mapping_read on sector6.home_source_refs for select to sector6_bridge_owner using (true);
-- Dedicated role sees only columns needed for this projection, not names or private notes.
grant select(home_code,monthly_status,updated_at) on public.dwellings to sector6_bridge_owner;
grant select(source_key,home_code,folio,payment_date,cover_year,cover_month,concept,amount,status,receipt_path) on public.payment_records to sector6_bridge_owner;
create policy bridge_dwellings_read on public.dwellings for select to sector6_bridge_owner using (true);
create policy bridge_payments_read on public.payment_records for select to sector6_bridge_owner using (true);

-- p_user_id comes ONLY from server-verified Auth identity, never caller JSON or metadata.
-- A single statement snapshot checks active membership and reads the original publication.
create function sector6_internal.read_portal_publication(p_user_id uuid,p_home_id uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 with permitted as (
  select m.home_id,s.home_ref
  from sector6.memberships m join sector6.home_source_refs s using(home_id)
  where m.user_id=p_user_id and m.home_id=p_home_id and m.active
 ), selected as (
  select h.home_id,d.home_code,d.monthly_status,d.updated_at
  from permitted h join public.dwellings d on d.home_code=h.home_ref
 )
 select jsonb_build_object(
  'home_id',d.home_id,
  'published_at',d.updated_at,
  'monthly_status',case when jsonb_typeof(d.monthly_status)='object' then d.monthly_status else null end,
  'payment_count',p.total,
  'payments',case when p.total>500 then null else coalesce(p.rows,'[]'::jsonb) end
 )
 from selected d cross join lateral (
  select (select count(*) from public.payment_records r where r.home_code=d.home_code) total,
  (select jsonb_agg(to_jsonb(x) order by x.payment_date desc nulls last,x.source_key)
   from (select r.source_key,r.folio,r.payment_date,r.cover_year,r.cover_month,r.concept,r.amount::text amount,r.status,
     (r.status='Aplicado' and r.receipt_path is not null) as receipt_linked
    from public.payment_records r where r.home_code=d.home_code
    order by r.payment_date desc nulls last,r.source_key limit 501) x) rows
 ) p
$$;
alter function sector6_internal.read_portal_publication(uuid,uuid) owner to sector6_bridge_owner;
revoke all on function sector6_internal.read_portal_publication(uuid,uuid) from public,anon,authenticated;
grant execute on function sector6_internal.read_portal_publication(uuid,uuid) to sector6_bridge_server;
commit;
