-- Laboratory: three resident detail queries; never bypass base RLS.
begin;
create view sector6.resident_monthly_detail with (security_invoker=true) as
select c.charge_id,c.home_id,c.period,c.amount_cents,c.applied_cents,
 c.historical_coverage_cents,c.outstanding_cents,
 case when not c.consistent or b.data_status='review' or c.period is null then 'review'
 when c.outstanding_cents=0 and c.applied_cents=0 then 'historical'
 when c.outstanding_cents=0 and c.historical_coverage_cents>0 then 'mixed'
 when c.outstanding_cents=0 then 'paid'
 when c.applied_cents>0 and c.historical_coverage_cents>0 then 'partial_mixed'
 when c.applied_cents>0 then 'partial_payment'
 when c.historical_coverage_cents>0 then 'partial_historical'
 else 'unpaid' end as coverage_status
from sector6.resident_charge_balances c
join sector6.resident_home_balances b using(home_id)
where c.concept='mensualidad';

create view sector6.resident_payment_detail with (security_invoker=true) as
select p.id payment_id,p.home_id,p.paid_on,p.amount_cents,p.status,
 coalesce(a.applied_cents,0)::bigint applied_cents,
 case when p.status='confirmed' then (p.amount_cents-coalesce(a.applied_cents,0))::bigint else 0::bigint end unapplied_cents,
 case when coalesce(a.applied_cents,0)>p.amount_cents or (p.status='void' and coalesce(a.applied_cents,0)>0) then 'review'
 when p.status='void' then 'void'
 when coalesce(a.applied_cents,0)=0 then 'unapplied'
 when a.applied_cents<p.amount_cents then 'partially_applied'
 else 'fully_applied' end application_status
from sector6.payments p left join lateral (
 select sum(x.amount_cents) applied_cents from sector6.allocations x
 where x.home_id=p.home_id and x.payment_id=p.id
) a on true;

-- PDF manifest: only verified ingestion service/DB owner may register objects.
-- Generated keys are independent of address, filename and folio.
create table sector6.receipt_pdf_manifest (
 receipt_id uuid primary key references sector6.receipts(id),
 object_key text not null unique,
 sha256 text not null check(sha256 ~ '^[0-9a-f]{64}$'),
 byte_length bigint not null check(byte_length between 5 and 20971520),
 verified_at timestamptz not null default clock_timestamp(),
 check(object_key='receipts/'||receipt_id::text||'.pdf')
);
alter table sector6.receipt_pdf_manifest enable row level security;
revoke all on sector6.receipt_pdf_manifest from public,anon,authenticated;

revoke all on sector6.resident_monthly_detail,sector6.resident_payment_detail from public,anon,authenticated;
grant select on sector6.resident_monthly_detail,sector6.resident_payment_detail to authenticated;
commit;
