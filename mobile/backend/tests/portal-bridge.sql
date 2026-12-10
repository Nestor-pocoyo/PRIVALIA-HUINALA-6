\set ON_ERROR_STOP on
-- Isolated fixture of only required columns, not a copy of production DDL/data.
create table public.dwellings(home_code text primary key,monthly_status jsonb,updated_at timestamptz not null,owner_name text);
create table public.payment_records(source_key text primary key,home_code text not null references public.dwellings(home_code),folio text,payment_date date,cover_year integer,cover_month smallint,concept text,amount numeric not null,status text,receipt_path text,notes text);
alter table public.dwellings enable row level security;
alter table public.payment_records enable row level security;
revoke all on public.dwellings,public.payment_records from public,anon,authenticated;
\ir ../portal-bridge-lab.sql
begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002'),('00000000-0000-4000-8000-000000000003');
insert into sector6.homes(id,street,house_number) values ('10000000-0000-4000-8000-000000000001','Synthetic','A'),('10000000-0000-4000-8000-000000000002','Synthetic','B');
insert into sector6.memberships values
 ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',true),
 ('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002',true),
 ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003',false);
insert into sector6.home_source_refs values ('DEMO-A','10000000-0000-4000-8000-000000000001'),('DEMO-B','10000000-0000-4000-8000-000000000002');
insert into public.dwellings values ('DEMO-A','{"2026-01":"Pagado","2026-02":"Pendiente"}','2026-12-01T00:00Z','PRIVATE-A'),('DEMO-B','{"2026-01":"En revisión"}','2026-12-01T00:00Z','PRIVATE-B');
insert into public.payment_records values ('P1','DEMO-A','F1','2026-02-02',2026,2,'Mensualidad',80,'Aplicado','private/a.pdf','PRIVATE-NOTE'),('P2','DEMO-A','F2','2026-02-03',2026,2,'Mensualidad',20,'Cancelado','private/void.pdf','PRIVATE-NOTE'),('P3','DEMO-B','F3','2026-01-02',2026,1,'Mensualidad',340,'Aplicado',null,'PRIVATE-NOTE');
set local role sector6_bridge_server;
do $$
declare a jsonb;
begin
 a:=sector6_internal.read_portal_publication('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001');
 if a is null or (a->>'payment_count')::int<>2 or a->'monthly_status'->>'2026-01'<>'Pagado' then raise exception 'authorized read failed';end if;
 if a::text like '%PRIVATE%' or a::text like '%private/%' or a::text like '%P3%' then raise exception 'private or cross-home data leaked';end if;
 if not exists(select 1 from jsonb_array_elements(a->'payments') x where x->>'source_key'='P1' and x->>'receipt_linked'='true') or not exists(select 1 from jsonb_array_elements(a->'payments') x where x->>'source_key'='P2' and x->>'receipt_linked'='false') then raise exception 'receipt link classification';end if;
 if sector6_internal.read_portal_publication('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002') is not null or sector6_internal.read_portal_publication('00000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001') is not null then raise exception 'membership bypass';end if;
 begin
  perform 1 from public.payment_records;
  raise exception 'server bypassed function';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role authenticated;
do $$ begin
 begin
  perform sector6_internal.read_portal_publication('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001');
  raise exception 'client invoked trusted server function';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
update sector6.memberships set active=false where user_id='00000000-0000-4000-8000-000000000001';
set local role sector6_bridge_server;
do $$ begin
 if sector6_internal.read_portal_publication('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001') is not null then raise exception 'revoked membership access';end if;
end $$;
reset role;
rollback;
select 'PASS: publication bridge authorization, limited projection and revocation' as result;
