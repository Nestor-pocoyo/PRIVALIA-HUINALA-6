-- REVIEW/LAB ONLY. Apply after pilot-publication-lab.sql in an isolated database.
-- Multiple explicitly granted users may share ONE approved pilot home.
-- Never deploy or populate this table without separate authorization.
begin;
create table sector6_pilot_private.pilot_home (
 singleton boolean primary key default true check(singleton),
 home_id uuid not null unique references sector6.homes(id)
);
insert into sector6_pilot_private.pilot_home(home_id)
 select home_id from sector6_pilot_private.scope;
revoke all on sector6_pilot_private.pilot_home from public,anon,authenticated,sector6_pilot_server;
alter table sector6_pilot_private.scope
 drop constraint scope_pkey,
 drop constraint scope_home_id_key,
 drop column singleton;
alter table sector6_pilot_private.scope add primary key(home_id,user_id);
alter table sector6_pilot_private.scope add foreign key(home_id) references sector6_pilot_private.pilot_home(home_id);
create index pilot_scope_user_home_idx on sector6_pilot_private.scope(user_id,home_id);
create or replace function sector6_pilot_private.list_homes(p_user_id uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'street',x.street,'house_number',x.house_number) order by x.id),'[]'::jsonb)
 from (
  select h.id,h.street,h.house_number
  from sector6.homes h join sector6.memberships m on m.home_id=h.id
  join sector6_pilot_private.scope s on s.home_id=h.id and s.user_id=m.user_id
  where m.user_id=p_user_id and m.active order by h.id limit 101
 ) x
$$;
revoke all on function sector6_pilot_private.list_homes(uuid) from public,anon,authenticated;
grant execute on function sector6_pilot_private.list_homes(uuid) to sector6_pilot_server;
commit;
