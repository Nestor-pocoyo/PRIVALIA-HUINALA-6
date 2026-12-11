\set ON_ERROR_STOP on
\ir ../010_request_assignment_notifications_lab.sql
begin;
insert into auth.users(id) values
 ('00000000-0000-4000-8000-000000000071'),('00000000-0000-4000-8000-000000000072'),('00000000-0000-4000-8000-000000000073'),('00000000-0000-4000-8000-000000000074');
insert into sector6.homes(id,street,house_number) values('10000000-0000-4000-8000-000000000071','Synthetic','A');
insert into sector6.memberships values
 ('10000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000071',true),
 ('10000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000072',true);
insert into sector6.community_staff values('00000000-0000-4000-8000-000000000073',true),('00000000-0000-4000-8000-000000000074',true);
do $$
declare a uuid:='00000000-0000-4000-8000-000000000071'; b uuid:='00000000-0000-4000-8000-000000000072';
 staff uuid:='00000000-0000-4000-8000-000000000073'; staff2 uuid:='00000000-0000-4000-8000-000000000074';
 h uuid:='10000000-0000-4000-8000-000000000071'; req uuid:='20000000-0000-4000-8000-000000000071'; event uuid; stamp timestamptz;
begin
 perform sector6.submit_request_lab(a,h,req,'proposal_idea','Synthetic idea','Private');
 begin perform sector6.advance_request_lab(staff,req,'pending','reviewing','Unassigned');raise exception 'unassigned update';exception when insufficient_privilege then null;end;
 begin perform sector6.assign_request_lab(a,req,null,staff);raise exception 'resident assignment';exception when insufficient_privilege then null;end;
 perform sector6.assign_request_lab(staff,req,null,staff);
 perform sector6.assign_request_lab(staff,req,staff,staff);
 if (select count(*) from sector6.request_assignment_history)<>1 then raise exception 'duplicate assignment history';end if;
 begin perform sector6.assign_request_lab(staff2,req,null,staff2);raise exception 'stale assignment';exception when invalid_parameter_value then null;end;
 begin perform sector6.advance_request_lab(staff2,req,'pending','reviewing','Wrong assignee');raise exception 'other staff update';exception when insufficient_privilege then null;end;
 event:=sector6.advance_request_lab(staff,req,'pending','reviewing','Under review');
 if (select count(*) from sector6.request_notifications)<>1 then raise exception 'notification not created';end if;
 begin perform sector6.read_request_notification_lab(b,event);raise exception 'other resident acknowledged';exception when insufficient_privilege then null;end;
 if not sector6.read_request_notification_lab(a,event) then raise exception 'ack failed';end if;
 select read_at into stamp from sector6.request_notifications where event_id=event;
 if stamp is null then raise exception 'ack timestamp absent';end if;
 perform sector6.read_request_notification_lab(a,event);
 if (select read_at from sector6.request_notifications where event_id=event) is distinct from stamp then raise exception 'ack not idempotent';end if;
 perform sector6.assign_request_lab(staff,req,staff,staff2);
 begin perform sector6.advance_request_lab(staff,req,'reviewing','resolved','Old assignee');raise exception 'prior staff update';exception when insufficient_privilege then null;end;
 perform sector6.advance_request_lab(staff2,req,'reviewing','resolved','Done');
 begin perform sector6.assign_request_lab(staff,req,staff2,staff);raise exception 'closed request assigned';exception when invalid_parameter_value then null;end;
 if (select count(*) from sector6.request_notifications)<>2 or (select count(*) from sector6.request_assignment_history)<>2 then raise exception 'event history incomplete';end if;
end$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000071',true);
do $$begin
 if (select count(event_id) from sector6.request_notifications)<>2 then raise exception 'own notifications missing';end if;
 begin perform recipient_id from sector6.request_notifications;raise exception 'recipient identity exposed';exception when insufficient_privilege then null;end;
 begin perform 1 from sector6.request_assignments;raise exception 'assignment leaked';exception when insufficient_privilege then null;end;
 begin update sector6.request_notifications set read_at=now();raise exception 'direct write';exception when insufficient_privilege then null;end;
 begin perform sector6.read_request_notification_lab(null,null);raise exception 'direct function access';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000072',true);
do $$begin
 if exists(select 1 from sector6.request_notifications) then raise exception 'same-home notification leak';end if;
end$$;
reset role;
update sector6.memberships set active=false where user_id='00000000-0000-4000-8000-000000000071';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000071',true);
do $$begin
 if exists(select 1 from sector6.request_notifications) then raise exception 'revoked notification visibility';end if;
end$$;
reset role;
rollback;
select 'PASS: staff assignment CAS, private notification, idempotent read, isolation and history' as result;
