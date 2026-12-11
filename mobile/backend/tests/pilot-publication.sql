\set ON_ERROR_STOP on
-- Run AFTER portal-bridge.sql; its synthetic public tables exist, fixtures rolled back.
\ir ../pilot-publication-lab.sql
begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000091'),('00000000-0000-4000-8000-000000000092');
insert into sector6.homes(id,street,house_number) values ('10000000-0000-4000-8000-000000000091','Synthetic Pilot','A'),('10000000-0000-4000-8000-000000000092','Synthetic Pilot','B');
insert into sector6.memberships values
 ('10000000-0000-4000-8000-000000000091','00000000-0000-4000-8000-000000000091',true),
 ('10000000-0000-4000-8000-000000000092','00000000-0000-4000-8000-000000000091',true),
 ('10000000-0000-4000-8000-000000000092','00000000-0000-4000-8000-000000000092',true),
 ('10000000-0000-4000-8000-000000000091','00000000-0000-4000-8000-000000000092',true);
insert into sector6.home_source_refs values ('PILOT-A','10000000-0000-4000-8000-000000000091'),('PILOT-B','10000000-0000-4000-8000-000000000092');
insert into public.dwellings values ('PILOT-A','{"2026-12":"Pagado"}',now(),'PRIVATE-A'),('PILOT-B','{"2026-12":"Pendiente"}',now(),'PRIVATE-B');
insert into public.payment_records values ('PILOT-P1','PILOT-A','F1','2026-12-02',2026,12,'Mensualidad',340,'Aplicado','private/a.pdf','PRIVATE-NOTE'),('PILOT-P2','PILOT-B','F2','2026-12-02',2026,12,'Mensualidad',80,'Aplicado','private/b.pdf','PRIVATE-NOTE');
set local role sector6_pilot_server;
do $$ begin
 if sector6_pilot_private.read_publication('00000000-0000-4000-8000-000000000091','10000000-0000-4000-8000-000000000091') is not null then raise exception 'empty scope must deny';end if;
end $$;
reset role;
insert into sector6_pilot_private.scope(home_id,user_id) values('10000000-0000-4000-8000-000000000091','00000000-0000-4000-8000-000000000091');
do $$ begin
 begin
  insert into sector6_pilot_private.scope(home_id,user_id) values('10000000-0000-4000-8000-000000000092','00000000-0000-4000-8000-000000000092');
  raise exception 'scope must be singleton';
 exception when unique_violation then null;end;
end $$;
set local role sector6_pilot_owner;
do $$ begin
 if (select count(home_code) from public.dwellings)<>1 or (select count(source_key) from public.payment_records)<>1 then raise exception 'owner scope too broad';end if;
end $$;
reset role;
set local role sector6_pilot_server;
do $$ declare a jsonb;begin
 a:=sector6_pilot_private.read_publication('00000000-0000-4000-8000-000000000091','10000000-0000-4000-8000-000000000091');
 if jsonb_array_length(sector6_pilot_private.list_homes('00000000-0000-4000-8000-000000000091'))<>1 or jsonb_array_length(sector6_pilot_private.list_homes('00000000-0000-4000-8000-000000000092'))<>0 then raise exception 'pilot listing scope';end if;
 if a is null or (a->>'payment_count')::int<>1 or a->'payments'->0->>'folio'<>'F1' then raise exception 'pilot authorized read failed';end if;
 if a::text like '%PRIVATE%' or a::text like '%private/%' or a::text like '%PILOT-P2%' then raise exception 'private data leaked';end if;
 if sector6_pilot_private.read_publication('00000000-0000-4000-8000-000000000091','10000000-0000-4000-8000-000000000092') is not null then raise exception 'second membership must not bypass pilot scope';end if;
 if sector6_pilot_private.read_publication('00000000-0000-4000-8000-000000000092','10000000-0000-4000-8000-000000000091') is not null then raise exception 'other account must not enter pilot';end if;
 begin perform 1 from public.payment_records;raise exception 'server direct read';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role authenticated;
do $$ begin
 begin perform sector6_pilot_private.read_publication('00000000-0000-4000-8000-000000000091','10000000-0000-4000-8000-000000000091');raise exception 'client invoked private function';exception when insufficient_privilege then null;end;
end $$;
reset role;
update sector6.memberships set active=false where home_id='10000000-0000-4000-8000-000000000091';
set local role sector6_pilot_server;
do $$ begin
 if sector6_pilot_private.read_publication('00000000-0000-4000-8000-000000000091','10000000-0000-4000-8000-000000000091') is not null or jsonb_array_length(sector6_pilot_private.list_homes('00000000-0000-4000-8000-000000000091'))<>0 then raise exception 'revoked access';end if;
end $$;
reset role;
rollback;
select 'PASS: incremental pilot scope, restricted role, authorized projection and revocation' as result;
