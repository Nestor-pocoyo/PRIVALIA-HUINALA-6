\set ON_ERROR_STOP on
\ir ../009_community_requests_lab.sql
begin;
insert into auth.users(id) values
 ('00000000-0000-4000-8000-000000000061'),('00000000-0000-4000-8000-000000000062'),('00000000-0000-4000-8000-000000000063');
insert into sector6.homes(id,street,house_number) values ('10000000-0000-4000-8000-000000000061','Synthetic','A'),('10000000-0000-4000-8000-000000000062','Synthetic','B');
insert into sector6.memberships values
 ('10000000-0000-4000-8000-000000000061','00000000-0000-4000-8000-000000000061',true),
 ('10000000-0000-4000-8000-000000000061','00000000-0000-4000-8000-000000000062',true),
 ('10000000-0000-4000-8000-000000000062','00000000-0000-4000-8000-000000000062',true);
insert into sector6.community_staff values('00000000-0000-4000-8000-000000000063',true);
do $$
declare a uuid:='00000000-0000-4000-8000-000000000061';b uuid:='00000000-0000-4000-8000-000000000062';staff uuid:='00000000-0000-4000-8000-000000000063';
 h uuid:='10000000-0000-4000-8000-000000000061'; other uuid:='10000000-0000-4000-8000-000000000062';
 req uuid:='20000000-0000-4000-8000-000000000061'; req2 uuid:='20000000-0000-4000-8000-000000000062';
begin
 if sector6.submit_request_lab(a,h,req,'proposal_maintenance','Synthetic idea','Private text')<>req then raise exception 'submit failed';end if;
 if sector6.submit_request_lab(a,h,req,'proposal_maintenance','Synthetic idea','Private text')<>req then raise exception 'retry failed';end if;
 if (select count(*) from sector6.requests)<>1 or (select count(*) from sector6.audit_log)<>1 then raise exception 'duplicate submission';end if;
 begin perform sector6.submit_request_lab(a,h,req,'proposal_security','Other','Text');raise exception 'conflicting reuse';exception when unique_violation then null;end;
 begin perform sector6.submit_request_lab(a,other,req2,'receipt','Other','Text');raise exception 'cross-home submit';exception when insufficient_privilege then null;end;
 perform sector6.submit_request_lab(b,other,req2,'receipt','Synthetic receipt','Private B');
 begin perform sector6.advance_request_lab(a,req,'pending','reviewing','Not staff');raise exception 'nonstaff update';exception when insufficient_privilege then null;end;
 begin perform sector6.advance_request_lab(staff,req,'pending','resolved','Skip');raise exception 'invalid transition';exception when invalid_parameter_value then null;end;
 perform sector6.advance_request_lab(staff,req,'pending','reviewing','Under review');
 begin perform sector6.advance_request_lab(staff,req,'pending','reviewing','Stale');raise exception 'stale update';exception when invalid_parameter_value then null;end;
 perform sector6.advance_request_lab(staff,req,'reviewing','in_progress','Work started');
 perform sector6.advance_request_lab(staff,req,'in_progress','resolved','Completed');
 if (select count(*) from sector6.request_updates)<>3 or (select status from sector6.requests where id=req)<>'resolved' then raise exception 'history incorrect';end if;
 update sector6.community_staff set active=false where user_id=staff;
 begin perform sector6.advance_request_lab(staff,req2,'pending','reviewing','Revoked');raise exception 'revoked staff';exception when insufficient_privilege then null;end;
end$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000061',true);
do $$begin
 if (select count(request_id) from sector6.request_details)<>1 or (select count(id) from sector6.request_updates)<>3 then raise exception 'own history unavailable';end if;
 begin perform actor_id from sector6.request_updates;raise exception 'staff identity exposed';exception when insufficient_privilege then null;end;
 begin perform 1 from sector6.community_staff;raise exception 'staff list exposed';exception when insufficient_privilege then null;end;
 begin perform sector6.advance_request_lab(null,null,null,null,null);raise exception 'direct function access';exception when insufficient_privilege then null;end;
 begin update sector6.request_details set title='Changed';raise exception 'direct write';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000062',true);
do $$begin
 if (select count(request_id) from sector6.request_details)<>1 or exists(select 1 from sector6.request_updates where request_id='20000000-0000-4000-8000-000000000061') then raise exception 'same-home proposal privacy failed';end if;
end$$;
reset role;
update sector6.memberships set active=false where user_id='00000000-0000-4000-8000-000000000061';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000061',true);
do $$begin
 if exists(select 1 from sector6.request_details) or exists(select 1 from sector6.request_updates) then raise exception 'revoked resident read';end if;
end$$;
reset role;
rollback;
select 'PASS: shared requests/proposals, private history, replay protection, staff transitions and revocation' as result;
