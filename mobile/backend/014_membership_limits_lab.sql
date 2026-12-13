-- LAB ONLY. Execute inside a transaction on an isolated database.
-- Do not apply to hosted Supabase. Preserve membership RLS and existing grants.
-- Explicit slots are required for future administrative activation; this is not
-- an enrollment API. Unique indexes enforce both caps even across transactions.
lock table sector6.memberships in access exclusive mode;
do $$
begin
 if exists(select 1 from sector6.memberships where active group by home_id having count(*)>2)
 or exists(select 1 from sector6.memberships where active group by user_id having count(*)>2) then
  raise exception 'MEMBERSHIP_LIMIT_EXISTING_CONFLICT';
 end if;
end $$;
alter table sector6.memberships
 add column home_slot smallint,
 add column user_slot smallint;
with ranked as (
 select home_id,user_id,
 row_number() over(partition by home_id order by user_id)::smallint as hs,
 row_number() over(partition by user_id order by home_id)::smallint as us
 from sector6.memberships where active
)
update sector6.memberships m set home_slot=r.hs,user_slot=r.us
from ranked r where m.home_id=r.home_id and m.user_id=r.user_id;
alter table sector6.memberships
 add constraint membership_home_slot_range check(home_slot in (1,2)),
 add constraint membership_user_slot_range check(user_slot in (1,2)),
 add constraint membership_active_slots_required check(
  not active or (home_slot is not null and user_slot is not null)
 );
create unique index membership_active_home_slot_unique
 on sector6.memberships(home_id,home_slot) where active;
create unique index membership_active_user_slot_unique
 on sector6.memberships(user_id,user_slot) where active;
-- Inactive rows do not occupy a slot; activation requires a free pair.
-- No client write permissions are introduced. Do not relax constraints on conflict.
