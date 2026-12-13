\set ON_ERROR_STOP on
-- Run after the original pilot tests with their synthetic public fixtures.
\ir ../pilot-multi-scope-lab.sql
begin;
insert into auth.users(id) values('00000000-0000-4000-8000-000000000501'),('00000000-0000-4000-8000-000000000502'),('00000000-0000-4000-8000-000000000503');
insert into sector6.homes(id,street,house_number) values('10000000-0000-4000-8000-000000000501','Synthetic Multi','A'),('10000000-0000-4000-8000-000000000502','Synthetic Multi','B');
insert into sector6.memberships values
 ('10000000-0000-4000-8000-000000000501','00000000-0000-4000-8000-000000000501',true),
 ('10000000-0000-4000-8000-000000000502','00000000-0000-4000-8000-000000000501',true),
 ('10000000-0000-4000-8000-000000000501','00000000-0000-4000-8000-000000000502',true),
 ('10000000-0000-4000-8000-000000000501','00000000-0000-4000-8000-000000000503',true);
insert into sector6.home_source_refs values ('MULTI-A','10000000-0000-4000-8000-000000000501'),('MULTI-B','10000000-0000-4000-8000-000000000502');
insert into public.dwellings values ('MULTI-A','{}',now(),'PRIVATE'),('MULTI-B','{}',now(),'PRIVATE');
insert into public.payment_records values ('MULTI-P1','MULTI-A','F1','2026-12-02',2026,12,'Mensualidad',340,'Aplicado',null,'PRIVATE'),('MULTI-P2','MULTI-B','F2','2026-12-02',2026,12,'Mensualidad',80,'Aplicado',null,'PRIVATE');
insert into sector6_pilot_private.pilot_home(home_id) values ('10000000-0000-4000-8000-000000000501');
insert into sector6_pilot_private.scope(home_id,user_id) values
 ('10000000-0000-4000-8000-000000000501','00000000-0000-4000-8000-000000000501'),
 ('10000000-0000-4000-8000-000000000501','00000000-0000-4000-8000-000000000502');
do $$begin
 begin
  insert into sector6_pilot_private.pilot_home(home_id) values ('10000000-0000-4000-8000-000000000502');
  raise exception 'second pilot home allowed';
 exception when unique_violation then null;end;
 begin
  insert into sector6_pilot_private.scope(home_id,user_id) values ('10000000-0000-4000-8000-000000000502','00000000-0000-4000-8000-000000000501');
  raise exception 'grant outside pilot home allowed';
 exception when foreign_key_violation then null;end;
end$$;
set local role sector6_pilot_server;
do $$declare p jsonb;begin
 if jsonb_array_length(sector6_pilot_private.list_homes('00000000-0000-4000-8000-000000000501'))<>1 then raise exception 'single-home scope';end if;
 if jsonb_array_length(sector6_pilot_private.list_homes('00000000-0000-4000-8000-000000000502'))<>1 then raise exception 'shared home explicit grant';end if;
 if jsonb_array_length(sector6_pilot_private.list_homes('00000000-0000-4000-8000-000000000503'))<>0 then raise exception 'same-home scope bypass';end if;
 p:=sector6_pilot_private.read_publication('00000000-0000-4000-8000-000000000502','10000000-0000-4000-8000-000000000501');
 if p is null or p::text like '%PRIVATE%' or p::text like '%MULTI-P2%' then raise exception 'projection leak';end if;
 if sector6_pilot_private.read_publication('00000000-0000-4000-8000-000000000502','10000000-0000-4000-8000-000000000502') is not null then raise exception 'cross-home scope bypass';end if;
 if sector6_pilot_private.read_publication('00000000-0000-4000-8000-000000000503','10000000-0000-4000-8000-000000000501') is not null then raise exception 'shared home unapproved';end if;
 begin perform 1 from public.payment_records;raise exception 'direct INDEX publication read';exception when insufficient_privilege then null;end;
end$$;
reset role;
delete from sector6_pilot_private.scope where home_id='10000000-0000-4000-8000-000000000501' and user_id='00000000-0000-4000-8000-000000000502';
update sector6.memberships set active=false where home_id='10000000-0000-4000-8000-000000000501' and user_id='00000000-0000-4000-8000-000000000501';
set local role sector6_pilot_server;
do $$begin
 if sector6_pilot_private.read_publication('00000000-0000-4000-8000-000000000502','10000000-0000-4000-8000-000000000501') is not null then raise exception 'scope revocation failed';end if;
 if sector6_pilot_private.read_publication('00000000-0000-4000-8000-000000000501','10000000-0000-4000-8000-000000000501') is not null then raise exception 'membership revocation failed';end if;
end$$;
reset role;
rollback;
select 'PASS: per-account home grants, same-home isolation and revocation' as result;
