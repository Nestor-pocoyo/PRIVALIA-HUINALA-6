-- LAB ONLY. Requires 014_membership_limits_lab.sql. No hosted deployment.
-- Invoker must be a trusted server database role (not provisioned here).
-- p_actor must come from verified server identity/session, never request body.
begin;
create table sector6.membership_admins(
 user_id uuid primary key references auth.users(id) on delete cascade,
 active boolean not null default false
);
create table sector6.membership_operations(
 operation_id uuid primary key,
 actor_id uuid not null,
 home_id uuid not null,
 user_id uuid not null,
 desired_active boolean not null,
 outcome text not null check(outcome in ('activated','revoked','unchanged')),
 created_at timestamptz not null default clock_timestamp()
);
alter table sector6.membership_admins enable row level security;
alter table sector6.membership_operations enable row level security;
revoke all on sector6.membership_admins,sector6.membership_operations from public,anon,authenticated;
create function sector6.manage_membership_lab(p_actor uuid,p_operation uuid,p_home uuid,p_user uuid,p_active boolean)
returns text language plpgsql volatile security invoker set search_path=pg_catalog as $$
declare prior sector6.membership_operations%rowtype;
 current_active boolean; hs smallint; us smallint; result text;
begin
 if p_actor is null or p_operation is null or p_home is null or p_user is null or p_active is null then
  raise exception using errcode='22023',message='INVALID_MEMBERSHIP_OPERATION';
 end if;
 -- Explicit membership administrators only; ordinary community staff are not sufficient.
 perform 1 from sector6.membership_admins where user_id=p_actor and active for share;
 if not found then raise exception using errcode='42501',message='MEMBERSHIP_ADMIN_DENIED';end if;
 -- Serialize the low-volume administrative mutations in this isolated prototype.
 -- 014 remains the final integrity guard even for writes outside this function.
 lock table sector6.memberships in share row exclusive mode;
 select * into prior from sector6.membership_operations where operation_id=p_operation;
 if found then
  if prior.actor_id is distinct from p_actor or prior.home_id is distinct from p_home
   or prior.user_id is distinct from p_user or prior.desired_active is distinct from p_active then
   raise exception using errcode='23505',message='MEMBERSHIP_OPERATION_CONFLICT';
  end if;
  return 'replayed';
 end if;
 if not exists(select 1 from sector6.homes where id=p_home) or
    not exists(select 1 from auth.users where id=p_user) then
  raise exception using errcode='22023',message='MEMBERSHIP_TARGET_UNAVAILABLE';
 end if;
 select active into current_active from sector6.memberships where home_id=p_home and user_id=p_user;
 if coalesce(current_active,false)=p_active then
  result:='unchanged';
 elsif p_active then
  select min(s)::smallint into hs from generate_series(1,2) s
   where not exists(select 1 from sector6.memberships m where m.home_id=p_home and m.active and m.home_slot=s);
  select min(s)::smallint into us from generate_series(1,2) s
   where not exists(select 1 from sector6.memberships m where m.user_id=p_user and m.active and m.user_slot=s);
  if hs is null then raise exception using errcode='23514',message='HOME_MEMBERSHIP_LIMIT';end if;
  if us is null then raise exception using errcode='23514',message='USER_MEMBERSHIP_LIMIT';end if;
  insert into sector6.memberships(home_id,user_id,active,home_slot,user_slot)
   values(p_home,p_user,true,hs,us)
   on conflict(home_id,user_id) do update set active=true,home_slot=excluded.home_slot,user_slot=excluded.user_slot;
  result:='activated';
 else
  update sector6.memberships set active=false,home_slot=null,user_slot=null where home_id=p_home and user_id=p_user;
  result:='revoked';
 end if;
 insert into sector6.membership_operations(operation_id,actor_id,home_id,user_id,desired_active,outcome)
 values(p_operation,p_actor,p_home,p_user,p_active,result);
 insert into sector6.audit_log(actor_id,home_id,action,source_ref)
 values(p_actor,p_home,'membership_'||result,p_operation::text);
 return result;
end $$;
revoke all on function sector6.manage_membership_lab(uuid,uuid,uuid,uuid,boolean) from public,anon,authenticated;
commit;
