\set ON_ERROR_STOP on
\ir ../013_admin_queue_lab.sql
begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000101'),('00000000-0000-4000-8000-000000000102'),('00000000-0000-4000-8000-000000000103');
insert into sector6.homes(id,street,house_number) values('10000000-0000-4000-8000-000000000101','Synthetic','A');
insert into sector6.memberships values('10000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000101',true);
insert into sector6.community_staff values('00000000-0000-4000-8000-000000000102',true),('00000000-0000-4000-8000-000000000103',true);
insert into sector6.community_supervisors values('00000000-0000-4000-8000-000000000103',true);
do $$
declare a uuid:='00000000-0000-4000-8000-000000000101';staff uuid:='00000000-0000-4000-8000-000000000102';supervisor uuid:='00000000-0000-4000-8000-000000000103';h uuid:='10000000-0000-4000-8000-000000000101';p uuid:='20000000-0000-4000-8000-000000000101';q uuid:='20000000-0000-4000-8000-000000000102';cursor record;
begin
 perform sector6.submit_request_lab(a,h,p,'proposal_idea','Synthetic A','Private A');
 perform sector6.submit_request_lab(a,h,q,'receipt','Synthetic B','Private B');
 perform sector6.assign_request_lab(supervisor,p,null,staff);
 if (select count(*) from sector6.admin_request_queue_lab(staff,100,null,null))<>1 then raise exception 'staff queue scope';end if;
 if (select count(*) from sector6.admin_request_queue_lab(supervisor,100,null,null))<>2 then raise exception 'supervisor queue scope';end if;
 if sector6.admin_request_detail_lab(staff,q) is not null then raise exception 'unassigned detail leak';end if;
 if sector6.admin_request_detail_lab(staff,p)->>'description' is distinct from 'Private A' then raise exception 'assigned detail missing';end if;
 select * into cursor from sector6.admin_request_queue_lab(supervisor,1,null,null);
 if (select count(*) from sector6.admin_request_queue_lab(supervisor,1,cursor.created_at,cursor.request_id))<>1 then raise exception 'pagination failed';end if;
 begin perform sector6.admin_request_queue_lab(a,100,null,null);raise exception 'resident admin';exception when insufficient_privilege then null;end;
 begin perform sector6.admin_request_queue_lab(staff,101,null,null);raise exception 'unbounded page';exception when invalid_parameter_value then null;end;
 update sector6.community_staff set active=false where user_id=staff;
 begin perform sector6.admin_request_detail_lab(staff,p);raise exception 'revoked staff';exception when insufficient_privilege then null;end;
end$$;
set local role authenticated;
do $$begin
 begin perform sector6.admin_request_queue_lab(null,1,null,null);raise exception 'direct admin query';exception when insufficient_privilege then null;end;
 begin perform 1 from sector6.community_supervisors;raise exception 'staff directory leak';exception when insufficient_privilege then null;end;
end$$;
reset role;
rollback;
select 'PASS: admin queue and detail, scope, pagination and revocation' as result;
