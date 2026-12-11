-- TEST/REVIEW ONLY. Incremental pilot reader; assumes membership foundation exists.
-- No production identity, data, schema exposure, login credentials or grants to API clients.
begin;
create role sector6_pilot_owner nologin nosuperuser nobypassrls noinherit;
create role sector6_pilot_server nologin nosuperuser nobypassrls noinherit;
create schema sector6_pilot_private;
revoke all on schema sector6_pilot_private from public,anon,authenticated;
grant usage on schema sector6_pilot_private to sector6_pilot_owner,sector6_pilot_server;
-- A single approved dwelling, separately managed by the administrator.
create table sector6_pilot_private.scope (
 singleton boolean primary key default true check(singleton),
 home_id uuid not null unique,
 user_id uuid not null,
 foreign key(home_id,user_id) references sector6.memberships(home_id,user_id) on delete cascade
);
alter table sector6_pilot_private.scope enable row level security;
revoke all on sector6_pilot_private.scope from public,anon,authenticated;
grant select on sector6_pilot_private.scope to sector6_pilot_owner;
create policy pilot_owner_scope on sector6_pilot_private.scope for select to sector6_pilot_owner using(true);
grant usage on schema sector6,public to sector6_pilot_owner;
grant select(id,street,house_number) on sector6.homes to sector6_pilot_owner;
create policy pilot_home_read on sector6.homes for select to sector6_pilot_owner
 using(id in(select home_id from sector6_pilot_private.scope));
grant select(home_id,user_id,active) on sector6.memberships to sector6_pilot_owner;
grant select(home_id,home_ref) on sector6.home_source_refs to sector6_pilot_owner;
create policy pilot_membership_read on sector6.memberships for select to sector6_pilot_owner
 using(exists(select 1 from sector6_pilot_private.scope s where s.home_id=memberships.home_id and s.user_id=memberships.user_id));
create policy pilot_mapping_read on sector6.home_source_refs for select to sector6_pilot_owner
 using(home_id in(select home_id from sector6_pilot_private.scope));
grant select(home_code,monthly_status,updated_at) on public.dwellings to sector6_pilot_owner;
grant select(source_key,home_code,folio,payment_date,cover_year,cover_month,concept,amount,status,receipt_path) on public.payment_records to sector6_pilot_owner;
create policy pilot_dwellings_read on public.dwellings for select to sector6_pilot_owner
 using(home_code in(select home_ref from sector6.home_source_refs));
create policy pilot_payments_read on public.payment_records for select to sector6_pilot_owner
 using(home_code in(select home_ref from sector6.home_source_refs));
-- Callable only by the dedicated server role, which must first verify the JWT
-- and derive p_user_id from the verified identity; never accept a client user_id.
create function sector6_pilot_private.read_publication(p_user_id uuid,p_home_id uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 with permitted as (
  select m.home_id,s.home_ref from sector6.memberships m
  join sector6.home_source_refs s using(home_id)
  join sector6_pilot_private.scope x on x.home_id=m.home_id and x.user_id=m.user_id
  where m.user_id=p_user_id and m.home_id=p_home_id and m.active
 ), selected as (
  select h.home_id,d.home_code,d.monthly_status,d.updated_at
  from permitted h join public.dwellings d on d.home_code=h.home_ref
 )
 select jsonb_build_object('home_id',d.home_id,'published_at',d.updated_at,
 'monthly_status',case when jsonb_typeof(d.monthly_status)='object' then d.monthly_status else null end,
 'payment_count',p.total,'payments',case when p.total>500 then null else coalesce(p.rows,'[]'::jsonb) end)
 from selected d cross join lateral (
  select (select count(*) from public.payment_records r where r.home_code=d.home_code) total,
  (select jsonb_agg(to_jsonb(x) order by x.payment_date desc nulls last,x.source_key)
   from (select r.source_key,r.folio,r.payment_date,r.cover_year,r.cover_month,r.concept,r.amount::text amount,r.status,
    (r.status='Aplicado' and r.receipt_path is not null) as receipt_linked
    from public.payment_records r where r.home_code=d.home_code
    order by r.payment_date desc nulls last,r.source_key limit 501) x) rows
 ) p
$$;
alter function sector6_pilot_private.read_publication(uuid,uuid) owner to sector6_pilot_owner;
revoke all on function sector6_pilot_private.read_publication(uuid,uuid) from public,anon,authenticated;
grant execute on function sector6_pilot_private.read_publication(uuid,uuid) to sector6_pilot_server;
-- The server derives identity from Auth. Neither API client role may execute.
create function sector6_pilot_private.list_homes(p_user_id uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',h.id,'street',h.street,'house_number',h.house_number)),'[]'::jsonb)
 from sector6.homes h join sector6.memberships m on m.home_id=h.id
 join sector6_pilot_private.scope s on s.home_id=h.id and s.user_id=m.user_id
 where m.user_id=p_user_id and m.active
$$;
alter function sector6_pilot_private.list_homes(uuid) owner to sector6_pilot_owner;
revoke all on function sector6_pilot_private.list_homes(uuid) from public,anon,authenticated;
grant execute on function sector6_pilot_private.list_homes(uuid) to sector6_pilot_server;
commit;
