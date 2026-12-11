\set ON_ERROR_STOP on
\ir ../011_community_posts_lab.sql
begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000081'),('00000000-0000-4000-8000-000000000082'),('00000000-0000-4000-8000-000000000083'),('00000000-0000-4000-8000-000000000084');
insert into sector6.homes(id,street,house_number) values('10000000-0000-4000-8000-000000000081','Synthetic','A');
insert into sector6.memberships values('10000000-0000-4000-8000-000000000081','00000000-0000-4000-8000-000000000081',true);
insert into sector6.community_editors values('00000000-0000-4000-8000-000000000082',true);
insert into sector6.community_staff values('00000000-0000-4000-8000-000000000083',true);
do $$
declare editor uuid:='00000000-0000-4000-8000-000000000082'; staff uuid:='00000000-0000-4000-8000-000000000083'; a uuid:='20000000-0000-4000-8000-000000000081'; b uuid:='20000000-0000-4000-8000-000000000082';
begin
 begin perform sector6.save_community_post_lab(staff,a,0,'notice','Test','Private',null,null,null,null,false);raise exception 'staff edited without permission';exception when insufficient_privilege then null;end;
 begin perform sector6.save_community_post_lab(editor,b,0,'improvement','Test','Private','planned',null,null,100,false);raise exception 'investment without consent';exception when invalid_parameter_value then null;end;
 begin perform sector6.save_community_post_lab(editor,b,0,'improvement','Test','Private','completed',null,null,null,false);raise exception 'missing completion dates';exception when check_violation then null;end;
 if sector6.save_community_post_lab(editor,a,0,'notice','Synthetic notice','Text',null,null,null,null,false)<>1 then raise exception 'draft failed';end if;
 if sector6.change_community_post_state_lab(editor,a,1,'published')<>2 then raise exception 'publish failed';end if;
 begin perform sector6.save_community_post_lab(editor,a,1,'notice','Stale','Text',null,null,null,null,false);raise exception 'stale edit';exception when invalid_parameter_value then null;end;
 perform sector6.save_community_post_lab(editor,b,0,'improvement','Synthetic improvement','Text','completed',date '2026-01-01',date '2026-01-02',null,false);
end$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000081',true);
do $$begin
 if (select count(id) from sector6.community_posts)<>1 or exists(select 1 from sector6.community_posts where state<>'published') then raise exception 'draft leaked or feed missing';end if;
 begin perform 1 from sector6.community_post_history;raise exception 'history exposed';exception when insufficient_privilege then null;end;
 begin update sector6.community_posts set title='Changed';raise exception 'direct mutation';exception when insufficient_privilege then null;end;
 begin perform sector6.change_community_post_state_lab(null,null,1,'published');raise exception 'direct invocation';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000084',true);
do $$begin if exists(select 1 from sector6.community_posts) then raise exception 'nonresident feed';end if;end$$;
reset role;
select sector6.save_community_post_lab('00000000-0000-4000-8000-000000000082','20000000-0000-4000-8000-000000000081',2,'notice','Edited draft','Text',null,null,null,null,false);
select sector6.change_community_post_state_lab('00000000-0000-4000-8000-000000000082','20000000-0000-4000-8000-000000000082',1,'published');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000081',true);
do $$begin
 if (select count(id) from sector6.community_posts)<>1 or exists(select 1 from sector6.community_posts where kind='notice') then raise exception 'edit not hidden';end if;
end$$;
reset role;
select sector6.change_community_post_state_lab('00000000-0000-4000-8000-000000000082','20000000-0000-4000-8000-000000000082',2,'withdrawn');
do $$begin if (select count(*) from sector6.community_post_history)<>6 then raise exception 'revision history incorrect';end if;end$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000081',true);
do $$begin if exists(select 1 from sector6.community_posts) then raise exception 'withdrawn post visible';end if;end$$;
reset role;
rollback;
select 'PASS: editorial permissions, draft privacy, explicit publication, revision conflict and withdrawal' as result;
