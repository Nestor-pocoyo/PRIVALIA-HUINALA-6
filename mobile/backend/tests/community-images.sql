\set ON_ERROR_STOP on
\ir ../012_community_images_lab.sql
begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000091'),('00000000-0000-4000-8000-000000000092'),('00000000-0000-4000-8000-000000000093');
insert into sector6.homes(id,street,house_number) values('10000000-0000-4000-8000-000000000091','Synthetic images','A');
insert into sector6.memberships values
 ('10000000-0000-4000-8000-000000000091','00000000-0000-4000-8000-000000000091',true),
 ('10000000-0000-4000-8000-000000000091','00000000-0000-4000-8000-000000000092',true);
insert into sector6.community_editors values('00000000-0000-4000-8000-000000000093',true);
do $$
declare a uuid:='00000000-0000-4000-8000-000000000091'; b uuid:='00000000-0000-4000-8000-000000000092'; ed uuid:='00000000-0000-4000-8000-000000000093'; h uuid:='10000000-0000-4000-8000-000000000091';
 req uuid:='20000000-0000-4000-8000-000000000091'; post uuid:='20000000-0000-4000-8000-000000000092'; img uuid:='30000000-0000-4000-8000-000000000091'; photo uuid:='30000000-0000-4000-8000-000000000092'; digest text:=repeat('a',64);
begin
 perform sector6.submit_request_lab(a,h,req,'proposal_maintenance','Synthetic','Private');
 perform sector6.register_request_image_lab(a,req,img,'image/jpeg',100,digest);
 perform sector6.register_request_image_lab(a,req,img,'image/jpeg',100,digest);
 if (select count(*) from sector6.community_images)<>1 then raise exception 'duplicate image';end if;
 begin perform sector6.register_request_image_lab(a,req,img,'image/jpeg',101,digest);raise exception 'conflicting image id';exception when unique_violation then null;end;
 begin perform sector6.register_request_image_lab(b,req,gen_random_uuid(),'image/jpeg',100,digest);raise exception 'same home upload';exception when insufficient_privilege then null;end;
 begin perform sector6.register_request_image_lab(a,req,gen_random_uuid(),'image/svg+xml',100,digest);raise exception 'unsafe mime';exception when invalid_parameter_value then null;end;
 begin perform sector6.register_request_image_lab(a,req,gen_random_uuid(),'image/png',5242881,digest);raise exception 'oversize';exception when invalid_parameter_value then null;end;
 for i in 1..5 loop perform sector6.register_request_image_lab(a,req,gen_random_uuid(),'image/jpeg',100,digest);end loop;
 begin perform sector6.register_request_image_lab(a,req,gen_random_uuid(),'image/jpeg',100,digest);raise exception 'limit bypass';exception when invalid_parameter_value then null;end;
 perform sector6.save_community_post_lab(ed,post,0,'improvement','Synthetic work','Text','planned',null,null,null,false);
 begin perform sector6.register_improvement_image_lab(a,post,1,photo,'before','image/jpeg',100,digest);raise exception 'noneditor';exception when insufficient_privilege then null;end;
 perform sector6.register_improvement_image_lab(ed,post,1,photo,'before','image/jpeg',100,digest);
end$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000091',true);
do $$begin
 if (select count(id) from sector6.community_images)<>6 or exists(select 1 from sector6.community_images where post_id is not null) then raise exception 'draft image leaked';end if;
 begin perform sha256 from sector6.community_images;raise exception 'hash exposed';exception when insufficient_privilege then null;end;
 begin perform sector6.register_request_image_lab(null,null,null,null,null,null);raise exception 'direct execution';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000092',true);
do $$begin if exists(select 1 from sector6.community_images) then raise exception 'private case leaked';end if;end$$;
reset role;
select sector6.change_community_post_state_lab('00000000-0000-4000-8000-000000000093','20000000-0000-4000-8000-000000000092',1,'published');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000092',true);
do $$begin if (select count(id) from sector6.community_images)<>1 then raise exception 'published image visibility';end if;end$$;
reset role;
select sector6.save_community_post_lab('00000000-0000-4000-8000-000000000093','20000000-0000-4000-8000-000000000092',2,'improvement','Revised','Text','planned',null,null,null,false);
select sector6.change_community_post_state_lab('00000000-0000-4000-8000-000000000093','20000000-0000-4000-8000-000000000092',3,'published');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000092',true);
do $$begin if exists(select 1 from sector6.community_images) then raise exception 'old draft image republished';end if;end$$;
reset role;
update sector6.memberships set active=false where user_id='00000000-0000-4000-8000-000000000091';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000091',true);
do $$begin if exists(select 1 from sector6.community_images) then raise exception 'revoked image access';end if;end$$;
reset role;
rollback;
select 'PASS: image registry, limits, idempotence, revision publication and private access' as result;
