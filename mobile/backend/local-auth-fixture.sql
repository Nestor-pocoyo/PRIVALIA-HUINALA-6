-- CI-only schema compatible with the existing publication, all synthetic.
create table public.dwellings(home_code text primary key,monthly_status jsonb,updated_at timestamptz not null);
create table public.payment_records(source_key text primary key,home_code text not null references public.dwellings(home_code),folio text,payment_date date,cover_year integer,cover_month smallint,concept text,amount numeric not null,status text,receipt_path text);
alter table public.dwellings enable row level security;
alter table public.payment_records enable row level security;
revoke all on public.dwellings,public.payment_records from public,anon,authenticated;
