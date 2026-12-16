import test from 'node:test';
import assert from 'node:assert/strict';
import {checkMonthlyTotal} from '../web/monthly-detail.mjs';
import {privateResidentView} from '../web/resident-private-view.mjs';

function fixture(){
 const ledger={home_id:'A',data_status:'recorded',charge_count:2,charges_cents:68000,confirmed_payments_cents:8000,
  applied_cents:8000,historical_coverage_cents:34000,unapplied_cents:0,outstanding_cents:26000,void_payments_cents:0,payment_count:1};
 const rows=[
  {home_id:'A',period:'2026-01-01',amount_cents:34000,applied_cents:0,historical_coverage_cents:34000,outstanding_cents:0,coverage_status:'historical'},
  {home_id:'A',period:'2026-02-01',amount_cents:34000,applied_cents:8000,historical_coverage_cents:0,outstanding_cents:26000,coverage_status:'partial_payment'}
 ];
 const publication={home_id:'A',source_status:'published_not_reconciled',published_at:'2026-02-03T12:00:00Z',monthly_status:{'2026-01':'Pagado','2026-02':'Pendiente'},
 payments:[{concept:'Mensualidad',amount_cents:8000,status:'Aplicado',cover_year:2026,cover_month:2,folio:'001',payment_date:'2026-02-02'}]};
 return {publication,rows,ledger};
}
test('monthly totals require an independent matching ledger and verified periods',()=>{
 const {publication,rows,ledger}=fixture();
 const total=checkMonthlyTotal(publication,rows,ledger);
 assert.deepEqual(total,{home_id:'A',count:2,covered:1,outstanding_cents:26000});
 const view=monthly_total=>privateResidentView({status:'authenticated',homes:[{id:'A'}],selected:'A',publication:{...publication,monthly_details:rows,monthly_total}},2026);
 assert.deepEqual(view(total).monthlyTotal,{count:2,covered:1,amount:'$260.00'});
 assert.equal(view(null).monthlyTotal,null);
 assert.equal(view({...total,outstanding_cents:0}).monthlyTotal,null);
 assert.throws(()=>view({...total,home_id:'B'}),/INVALID_PRIVATE_VIEW/);
});
test('zero balance only after full coverage, void payments excluded',()=>{
 const {publication:p,rows,ledger:l}=fixture();
 p.payments.push({...p.payments[0],folio:'2',status:'Cancelado'},{...p.payments[0],folio:'3',amount_cents:26000});
 p.monthly_status['2026-02']='Pagado';
 Object.assign(rows[1],{applied_cents:34000,outstanding_cents:0,coverage_status:'paid'});
 Object.assign(l,{payment_count:3,void_payments_cents:8000,applied_cents:34000,confirmed_payments_cents:34000,outstanding_cents:0});
 assert.deepEqual(checkMonthlyTotal(p,rows,l),{home_id:'A',count:2,covered:2,outstanding_cents:0});
});
for(const [name,change] of [
 ['wrong home',({ledger})=>ledger.home_id='B'],
 ['unapplied funds',({ledger})=>ledger.unapplied_cents=1],
 ['unknown ledger status',({ledger})=>ledger.data_status='review'],
 ['missing charge',({rows})=>rows.pop()],
 ['additional concept',({publication})=>publication.payments[0].concept='Regularización'],
 ['missing period',({publication})=>delete publication.monthly_status['2026-01']],
 ['wrong payment month',({publication})=>publication.payments[0].cover_month=1],
 ['inconsistent month',({publication})=>publication.monthly_status['2026-02']='Pagado'],
 ['wrong aggregate',({ledger})=>ledger.outstanding_cents=0],
 ['duplicate folio',({publication:p,ledger})=>{p.payments[0].amount_cents=4000;p.payments.push({...p.payments[0],folio:'1'});ledger.payment_count=2}]
])test('withhold monthly total for '+name,()=>{
 const f=fixture();change(f);assert.equal(checkMonthlyTotal(f.publication,f.rows,f.ledger),null);
});
