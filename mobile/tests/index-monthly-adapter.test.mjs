import test from 'node:test';
import assert from 'node:assert/strict';
import {buildMonthlySubset} from '../backend/index-monthly-adapter.mjs';
function fixture(){
 const base={home:'SYNTHETIC HOME',concept:'Mensualidad',status:'Aplicado',date:'2026-02-04',coverYear:'2026',coversMonthly:'No'};
 return {batchId:'TEST-BATCH',homeRef:'DEMO-A',sourceHome:'SYNTHETIC HOME',
 fees:[{period:'2026-01-01',amount_cents:34000},{period:'2026-02-01',amount_cents:35000}],
 expectedCoverage:[{period:'2026-01-01',covered:true},{period:'2026-02-01',covered:false}],
 rows:[{...base,source_ref:'H1',coverMonth:'Enero',amount:0,originalAmount:340,legacyPreviousBoard:true,responsible:'Mesa anterior'},
 {...base,source_ref:'P1',coverMonth:'Febrero',amount:80},
 {...base,source_ref:'P2',coverMonth:'Febrero',amount:20,status:'Cancelado'}]};
}
test('source subset reconciles historical and current payments with variable fees',()=>{
 const input=fixture(),before=JSON.stringify(input);
 const {snapshot,report}=buildMonthlySubset(input);
 assert.equal(report.confirmed_payments_cents,8000);
 assert.equal(report.void_payments_cents,2000);
 assert.equal(report.historical_coverage_cents,34000);
 assert.equal(report.outstanding_cents,27000);
 assert.equal(snapshot.receipts.length,0);
 assert.equal(JSON.stringify(input),before);
 input.rows.reverse();assert.equal(buildMonthlySubset(input).report.digest,report.digest);
});
const cases=[
 ['manual flag without monetary coverage',s=>s.rows[1].coversMonthly='Sí','COVERAGE_OVERRIDE_REQUIRES_REVIEW'],
 ['advance',s=>s.rows[1].concept='Pago adelantado','CONCEPT_REQUIRES_REVIEW'],
 ['annuality',s=>s.rows[1].concept='Anualidad','CONCEPT_REQUIRES_REVIEW'],
 ['missing year',s=>s.rows[1].coverYear='','PERIOD_REQUIRES_REVIEW'],
 ['range',s=>s.rows[1].coverMonth='Febrero a marzo','PERIOD_REQUIRES_REVIEW'],
 ['unknown status',s=>s.rows[1].status='Otro','STATUS_REQUIRES_REVIEW'],
 ['unconfirmed',s=>s.rows[1].status='Pendiente','STATUS_REQUIRES_REVIEW'],
 ['legacy cash',s=>s.rows[0].amount=340,'LEGACY_CASH_REQUIRES_REVIEW'],
 ['excess',s=>s.rows[1].amount=400,'OVERPAYMENT_REQUIRES_REVIEW'],
 ['source disagrees',s=>s.expectedCoverage[1].covered=true,'INDEX_COVERAGE_MISMATCH'],
 ['other home',s=>s.rows[1].home='OTHER','INVALID_SOURCE_ROW'],
 ['duplicate ref',s=>s.rows[1].source_ref='H1','INVALID_SOURCE_ROW'],
 ['no source coverage',s=>s.expectedCoverage.pop(),'INCOMPLETE_COVERAGE_REFERENCE'],
 ['fractional cent',s=>s.rows[1].amount=80.001,'INVALID_AMOUNT']
];
for(const [name,change,msg] of cases)test(name,()=>{const s=fixture();change(s);assert.throws(()=>buildMonthlySubset(s),{message:msg})});

const link={home:'SYNTHETIC HOME',source_ref:'R1',payment_ref:'P1',folio:'001',issued_on:'2026-02-04',status:'issued',amount_cents:8000};
test('explicit links preserve totals and stable digest across reorder and reissue',()=>{
 const receiptLinks=[link,{...link,source_ref:'R0',folio:'F0',status:'void'}];
 const {snapshot,report}=buildMonthlySubset({...fixture(),receiptLinks});
 assert.equal(report.confirmed_payments_cents,8000);
 assert.deepEqual(snapshot.receipts[1],{home_ref:'DEMO-A',source_ref:'R1',payment_ref:'P1',folio:'001',issued_on:'2026-02-04',status:'issued'});
 assert.equal(buildMonthlySubset({...fixture(),receiptLinks:receiptLinks.reverse()}).report.digest,report.digest);
});
for(const [label,change,error] of [
 ['other home',{home:'B'},/INVALID_RECEIPT_LINK/],
 ['extra data',{path:'private'},/INVALID_RECEIPT_LINK/],
 ['different amount',{amount_cents:8001},/RECEIPT_PAYMENT_MISMATCH/],
 ['historical coverage',{payment_ref:'H1',amount_cents:34000},/RECEIPT_PAYMENT_MISMATCH/],
 ['void payment',{payment_ref:'P2',amount_cents:2000},/UNCONFIRMED_RECEIPT/],
 ['early issue',{issued_on:'2026-02-03'},/RECEIPT_BEFORE_PAYMENT/]
])test('reject receipt with '+label,()=>assert.throws(()=>buildMonthlySubset({...fixture(),receiptLinks:[{...link,...change}]}),error));
test('reject duplicate folios or two active receipts per payment',()=>{
 for(const change of [{folio:' 1 ',status:'void'},{folio:'002'}]){
  assert.throws(()=>buildMonthlySubset({...fixture(),receiptLinks:[link,{...link,...change,source_ref:'R2'}]}),/AMBIGUOUS_RECEIPT/);
 }
});

test('a monthly base cannot conceal annual or ambiguous payment concepts',()=>{
 for(const concept of ['Anualidad','Regularización','Pago adelantado','Mensualidad y anualidad']){
  const input=fixture();
  Object.assign(input.rows[1],{conceptBase:'Mensualidad',concept});
  assert.throws(()=>buildMonthlySubset(input),/CONCEPT_REQUIRES_REVIEW/);
 }
 const valid=fixture();
 Object.assign(valid.rows[1],{conceptBase:'Mensualidad',concept:' mensualidad atrasada '});
 assert.equal(buildMonthlySubset(valid).report.confirmed_payments_cents,8000);
});
