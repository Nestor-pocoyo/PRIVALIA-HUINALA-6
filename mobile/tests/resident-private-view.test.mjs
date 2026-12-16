import test from 'node:test';
import assert from 'node:assert/strict';
import {privateResidentView} from '../web/resident-private-view.mjs';
const home={id:'A',street:'Ficticia',house_number:'1'};
const state={status:'authenticated',homes:[home],selected:'A',publication:{home_id:'A',source_status:'published_not_reconciled',published_at:'2026-12-10T00:00:00Z',monthly_status:{'2026-01':'Pagado','2026-02':'Pendiente'},payments:[{source_key:'PRIVATE_INTERNAL',concept:'Mensualidad',amount_cents:8000,cover_year:2026,cover_month:2,status:'Aplicado',receipt_availability:'unchecked'}]}};
test('authorized publication displays only provided values, never inferred balance or PDF',()=>{
 const v=privateResidentView(state,2026);
 assert.equal(v.mode,'publication');assert.equal(v.home.label,'Ficticia 1');
 assert.equal(v.months.length,12);assert.equal(v.months[0].status,'Pagado');assert.equal(v.months[2].status,'Sin dato');
 assert.equal(v.payments[0].amount,'$80.00');assert.match(v.payments[0].receipt,/pendiente de validación/);assert.equal(v.balance,null);
 assert.ok(!JSON.stringify(v).includes('PRIVATE_INTERNAL'));
});
test('signed-out or missing authorization never returns cached publication',()=>{
 const v=privateResidentView({...state,status:'signed_out'},2026);assert.deepEqual(v.payments,[]);assert.deepEqual(v.homes,[]);
 assert.equal(privateResidentView({...state,homes:[]},2026).mode,'choose_home');
 assert.deepEqual(privateResidentView({...state,publication:null},2026).payments,[]);
});
test('rejects cross-home or invalid publication',()=>{
 assert.throws(()=>privateResidentView({...state,publication:{...state.publication,home_id:'B'}},2026),/INVALID_PRIVATE_VIEW/);
 assert.throws(()=>privateResidentView({...state,publication:{...state.publication,payments:[{amount_cents:-1}]}},2026),/INVALID_PRIVATE_VIEW/);
});

test('private selector refuses a third linked home',()=>{
 const homes=['A','B','C'].map(id=>({...home,id}));
 assert.throws(()=>privateResidentView({...state,homes},2026),/INVALID_PRIVATE_VIEW/);
});

const partial={home_id:'A',period:'2026-02-01',amount_cents:34000,applied_cents:8000,historical_coverage_cents:0,outstanding_cents:26000,coverage_status:'partial_payment'};
const display=rows=>privateResidentView({...state,publication:{...state.publication,monthly_details:rows}},2026);
test('monthly detail separates cash, historical coverage and remaining amount without deriving full debt',()=>{
 const v=display([{...partial,coverage_status:'partial_mixed',historical_coverage_cents:10000,outstanding_cents:16000}]);
 assert.deepEqual(v.months[1].detail,{charge:'$340.00',applied:'$80.00',historical:'$100.00',remaining:'$160.00'});
 assert.equal(v.months[2].status,'Sin dato');
 assert.equal(v.balance,null);
});
test('duplicates, conflicting portal data and incorrect arithmetic suppress affected monthly amounts',()=>{
 for(const rows of [[partial,partial],[{...partial,period:'2026-01-01'}],[{...partial,outstanding_cents:0}],[{...partial,period:'2026-03-01'}],[{...partial,period:null,coverage_status:'review'}]]){
  const v=display(rows);
  assert.equal(v.reviewRequired,true);
  assert.ok(v.months.every(m=>!m.detail));
  assert.equal(v.balance,null);
 }
});
test('monthly detail rejects foreign homes and ignores other years',()=>{
 assert.throws(()=>display([{...partial,home_id:'B'}]),/INVALID_PRIVATE_VIEW/);
 assert.ok(display([{...partial,period:'2025-02-01'}]).months.every(m=>!m.detail));
});
