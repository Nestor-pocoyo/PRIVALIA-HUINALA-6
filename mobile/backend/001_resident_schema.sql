-- Propuesta para PostgreSQL / Supabase. Aplicar solo en un entorno de pruebas.
-- No contiene datos reales. Requiere auth.users, auth.uid(), roles anon/authenticated.
begin;
create schema sector6;
revoke all on schema sector6 from public, anon, authenticated;
grant usage on schema sector6 to authenticated;

create table sector6.homes (
 id uuid primary key default gen_random_uuid(),
 street text not null check (length(btrim(street)) between 1 and 100),
 house_number text not null check (length(btrim(house_number)) between 1 and 20),
 unique(street,house_number)
);
create table sector6.memberships (
 home_id uuid not null references sector6.homes(id),
 user_id uuid not null references auth.users(id) on delete cascade,
 active boolean not null default false,
 primary key(home_id,user_id)
);
create index memberships_user_idx on sector6.memberships(user_id,active,home_id);

create table sector6.charges (
 id uuid primary key default gen_random_uuid(),
 home_id uuid not null references sector6.homes(id),
 source_ref text not null check (length(source_ref) between 1 and 120),
 concept text not null check (concept in ('mensualidad','regularizacion','convenio','extraordinario','tarjeta','anualidad','otro')),
 period date,
 amount_cents bigint not null check (amount_cents between 1 and 1000000000),
 unique(home_id,source_ref), unique(home_id,id),
 check (period is null or extract(day from period)=1)
);
create table sector6.payments (
 id uuid primary key default gen_random_uuid(),
 home_id uuid not null references sector6.homes(id),
 source_ref text not null check (length(source_ref) between 1 and 120),
 paid_on date not null,
 amount_cents bigint not null check (amount_cents between 1 and 1000000000),
 status text not null check (status in ('confirmed','void')),
 unique(home_id,source_ref), unique(home_id,id)
);
create table sector6.allocations (
 home_id uuid not null references sector6.homes(id),
 payment_id uuid not null,
 charge_id uuid not null,
 amount_cents bigint not null check (amount_cents between 1 and 1000000000),
 primary key(payment_id,charge_id),
 foreign key(home_id,payment_id) references sector6.payments(home_id,id),
 foreign key(home_id,charge_id) references sector6.charges(home_id,id)
);
-- El importador futuro deberá impedir sobreaplicaciones en transacciones con bloqueos.
-- No se otorgan permisos de escritura al cliente.
create table sector6.receipts (
 id uuid primary key default gen_random_uuid(),
 home_id uuid not null references sector6.homes(id),
 payment_id uuid not null,
 folio text not null unique check (length(folio) between 1 and 120),
 issued_at timestamptz not null,
 status text not null check (status in ('issued','void')),
 foreign key(home_id,payment_id) references sector6.payments(home_id,id)
);
-- Las rutas privadas de PDF se manejarán en un servicio de servidor separado.
create table sector6.requests (
 id uuid primary key default gen_random_uuid(),
 home_id uuid not null references sector6.homes(id),
 submitted_by uuid references auth.users(id) on delete set null,
 kind text not null check (kind in ('payment_clarification','receipt','access_card','other')),
 status text not null default 'pending' check (status in ('pending','reviewing','resolved','rejected')),
 created_at timestamptz not null default now()
);
create table sector6.audit_log (
 id bigint generated always as identity primary key,
 actor_id uuid,
 home_id uuid references sector6.homes(id),
 action text not null,
 source_ref text,
 created_at timestamptz not null default now()
);
create index charges_home_idx on sector6.charges(home_id);
create index payments_home_idx on sector6.payments(home_id);
create index allocations_home_idx on sector6.allocations(home_id);
create index receipts_home_idx on sector6.receipts(home_id);
create index requests_home_idx on sector6.requests(home_id);

revoke all on all tables in schema sector6 from public, anon, authenticated;
revoke all on all sequences in schema sector6 from public, anon, authenticated;
grant select on sector6.homes,sector6.memberships,sector6.charges,sector6.payments,sector6.allocations,sector6.receipts to authenticated;
-- Solicitudes: solo metadatos; no se exponen datos de otros solicitantes.
grant select(id,home_id,kind,status,created_at) on sector6.requests to authenticated;

alter table sector6.homes enable row level security;
alter table sector6.memberships enable row level security;
alter table sector6.charges enable row level security;
alter table sector6.payments enable row level security;
alter table sector6.allocations enable row level security;
alter table sector6.receipts enable row level security;
alter table sector6.requests enable row level security;
alter table sector6.audit_log enable row level security;

create policy own_membership on sector6.memberships for select to authenticated
 using (user_id = (select auth.uid()) and active);
create policy own_home on sector6.homes for select to authenticated
 using (exists (select 1 from sector6.memberships m where m.home_id=homes.id and m.user_id=(select auth.uid()) and m.active));
create policy own_charges on sector6.charges for select to authenticated
 using (exists (select 1 from sector6.memberships m where m.home_id=charges.home_id and m.user_id=(select auth.uid()) and m.active));
create policy own_payments on sector6.payments for select to authenticated
 using (exists (select 1 from sector6.memberships m where m.home_id=payments.home_id and m.user_id=(select auth.uid()) and m.active));
create policy own_allocations on sector6.allocations for select to authenticated
 using (exists (select 1 from sector6.memberships m where m.home_id=allocations.home_id and m.user_id=(select auth.uid()) and m.active));
create policy own_receipts on sector6.receipts for select to authenticated
 using (exists (select 1 from sector6.memberships m where m.home_id=receipts.home_id and m.user_id=(select auth.uid()) and m.active));
create policy own_requests on sector6.requests for select to authenticated
 using (submitted_by=(select auth.uid()) and exists (select 1 from sector6.memberships m where m.home_id=requests.home_id and m.user_id=(select auth.uid()) and m.active));
-- No políticas de escritura ni acceso de residentes a audit_log.
commit;
