-- Laboratory: resident read model. Invoker views preserve base-table RLS.
begin;
create view sector6.resident_charge_balances with (security_invoker=true) as
select c.id as charge_id,c.home_id,c.concept,c.period,c.amount_cents,
 coalesce(a.applied_cents,0)::bigint as applied_cents,
 coalesce(h.coverage_cents,0)::bigint as historical_coverage_cents,
 (c.amount_cents-coalesce(a.applied_cents,0)-coalesce(h.coverage_cents,0))::bigint as outstanding_cents,
 (coalesce(a.invalid_count,0)=0 and coalesce(a.applied_cents,0)+coalesce(h.coverage_cents,0)<=c.amount_cents) as consistent
from sector6.charges c
left join lateral (
 select sum(x.amount_cents) filter(where p.status='confirmed') applied_cents,
 count(*) filter(where p.status is distinct from 'confirmed') invalid_count
 from sector6.allocations x left join sector6.payments p on p.id=x.payment_id and p.home_id=x.home_id
 where x.home_id=c.home_id and x.charge_id=c.id
) a on true
left join lateral (
 select sum(x.amount_cents) coverage_cents from sector6.historical_coverage x
 where x.home_id=c.home_id and x.charge_id=c.id
) h on true;

create view sector6.resident_home_balances with (security_invoker=true) as
select h.id home_id,
 coalesce(c.charge_count,0)::bigint charge_count,
 coalesce(p.payment_count,0)::bigint payment_count,
 coalesce(c.charges_cents,0)::bigint charges_cents,
 coalesce(p.confirmed_cents,0)::bigint confirmed_payments_cents,
 coalesce(p.void_cents,0)::bigint void_payments_cents,
 coalesce(c.applied_cents,0)::bigint applied_cents,
 coalesce(c.coverage_cents,0)::bigint historical_coverage_cents,
 (coalesce(p.confirmed_cents,0)-coalesce(c.applied_cents,0))::bigint unapplied_cents,
 coalesce(c.outstanding_cents,0)::bigint outstanding_cents,
 case when coalesce(c.charge_count,0)=0 and coalesce(p.payment_count,0)=0 then 'no_records'
 when not coalesce(c.consistent,true) or coalesce(p.invalid_count,0)>0
 or coalesce(p.confirmed_cents,0)<coalesce(c.applied_cents,0) then 'review'
 else 'recorded' end as data_status
from sector6.homes h
left join lateral (
 select count(*) charge_count,sum(x.amount_cents) charges_cents,sum(x.applied_cents) applied_cents,
 sum(x.historical_coverage_cents) coverage_cents,sum(x.outstanding_cents) outstanding_cents,
 bool_and(x.consistent) consistent from sector6.resident_charge_balances x where x.home_id=h.id
) c on true
left join lateral (
 select count(*) payment_count,sum(x.amount_cents) filter(where x.status='confirmed') confirmed_cents,
 sum(x.amount_cents) filter(where x.status='void') void_cents,
 count(*) filter(where (x.status='confirmed' and coalesce(a.allocated_cents,0)>x.amount_cents)
 or (x.status='void' and coalesce(a.allocated_cents,0)>0)) invalid_count
 from sector6.payments x left join lateral (
  select sum(y.amount_cents) allocated_cents from sector6.allocations y where y.home_id=x.home_id and y.payment_id=x.id
 ) a on true where x.home_id=h.id
) p on true;

-- Only a metadata eligibility filter, not a signed URL or storage authorization.
create view sector6.resident_receipt_eligibility with (security_invoker=true) as
select r.id receipt_id,r.home_id,r.folio,r.issued_at,r.issued_on
from sector6.receipts r join sector6.payments p on p.id=r.payment_id and p.home_id=r.home_id
where r.status='issued' and p.status='confirmed';

revoke all on sector6.resident_charge_balances,sector6.resident_home_balances,sector6.resident_receipt_eligibility from public,anon,authenticated;
grant select on sector6.resident_charge_balances,sector6.resident_home_balances,sector6.resident_receipt_eligibility to authenticated;
commit;
