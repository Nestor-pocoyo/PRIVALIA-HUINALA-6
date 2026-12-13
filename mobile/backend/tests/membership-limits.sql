\set ON_ERROR_STOP on
-- Run last in isolated CI, after historical tests with pre-limit fixtures.
begin;
insert into auth.users(id)
 select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(9101,9107) n;
insert into sector6.homes(id,street,house_number)
 select ('10000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'Synthetic limits',n::text from generate_series(9101,9107) n;
insert into sector6.memberships(home_id,user_id,active) values
 ('10000000-0000-4000-8000-000000009101','00000000-0000-4000-8000-000000009101',true),
 ('10000000-0000-4000-8000-000000009101','00000000-0000-4000-8000-000000009102',true),
 ('10000000-0000-4000-8000-000000009102','00000000-0000-4000-8000-000000009101',true);
\ir ../014_membership_limits_lab.sql
do $$
begin
 if (select count(*) from sector6.memberships where active and home_slot in (1,2) and user_slot in (1,2))<>3 then
  raise exception 'slot backfill failed';
 end if;
 begin
  insert into sector6.memberships(home_id,user_id,active,home_slot,user_slot) values
   ('10000000-0000-4000-8000-000000009101','00000000-0000-4000-8000-000000009103',true,1,1);
  raise exception 'third resident allowed';
 exception when unique_violation then
  if sqlerrm not like '%membership_active_home_slot_unique%' then raise;end if;
 end;
 begin
  insert into sector6.memberships(home_id,user_id,active,home_slot,user_slot) values
   ('10000000-0000-4000-8000-000000009103','00000000-0000-4000-8000-000000009101',true,1,1);
  raise exception 'third home allowed';
 exception when unique_violation then
  if sqlerrm not like '%membership_active_user_slot_unique%' then raise;end if;
 end;
 begin
  insert into sector6.memberships(home_id,user_id,active,home_slot,user_slot) values
   ('10000000-0000-4000-8000-000000009101','00000000-0000-4000-8000-000000009103',true,3,1);
  raise exception 'invalid slot accepted';
 exception when check_violation then null;end;
 begin
  insert into sector6.memberships(home_id,user_id,active) values
   ('10000000-0000-4000-8000-000000009101','00000000-0000-4000-8000-000000009103',true);
  raise exception 'missing slot accepted';
 exception when check_violation then null;end;
end $$;
insert into sector6.memberships(home_id,user_id,active) values
 ('10000000-0000-4000-8000-000000009101','00000000-0000-4000-8000-000000009103',false);
update sector6.memberships set active=false where home_id='10000000-0000-4000-8000-000000009101' and user_id='00000000-0000-4000-8000-000000009102';
update sector6.memberships set active=true,home_slot=2,user_slot=1 where home_id='10000000-0000-4000-8000-000000009101' and user_id='00000000-0000-4000-8000-000000009103';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009101',true);
do $$begin
 if (select count(*) from sector6.homes)<>2 or (select count(*) from sector6.memberships)<>2 then raise exception 'two authorized homes or own membership isolation failed';end if;
 begin
  update sector6.memberships set home_slot=2;
  raise exception 'resident changed membership';
 exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009102',true);
do $$begin
 if exists(select 1 from sector6.homes) then raise exception 'revoked resident retained access';end if;
end$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009103',true);
do $$begin
 if (select count(*) from sector6.homes)<>1 or (select count(*) from sector6.memberships)<>1 then raise exception 'replacement resident isolation failed';end if;
end$$;
reset role;
-- Seed two independent races: last free slot on a home and on an account.
insert into sector6.memberships(home_id,user_id,active,home_slot,user_slot) values
 ('10000000-0000-4000-8000-000000009104','00000000-0000-4000-8000-000000009104',true,1,1),
 ('10000000-0000-4000-8000-000000009105','00000000-0000-4000-8000-000000009107',true,1,1);
commit;
select 'PASS: dual membership limits, backfill, revocation and isolation' as result;
