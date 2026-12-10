import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectSnapshotV2} from '../backend/sync-contract-v2.mjs';
function fixture(){return {
 version:2,batch_id:'SYNTHETIC-V2',
 charges:[
 {home_ref:'DEMO-A',source_ref:'C1',amount_cents:34000,concept:'mensualidad',period:'2026-01-01'},
 {home_ref:'DEMO-A',source_ref:'C2',amount_cents:34000,concept:'mensualidad',period:'2026-02-01'},
 {home_ref:'DEMO-B',source_ref:'C3',amount_cents:34000,concept:'mensualidad',period:'2026-02-01'}],
 payments:[
 {home_ref:'DEMO-A',source_ref:'P1',amount_cents:8000,status:'confirmed',paid_on:'2026-02-02'},
 {home_ref:'DEMO-A',source_ref:'P2',amount_cents:5000,status:'pending',paid_on:'2026-02-03'},
 {home_ref:'DEMO-B',source_ref:'P3',amount_cents:9000,status:'unrecognized',paid_on:'2026-02-03'}],
 allocations:[{home_ref:'DEMO-A',payment_ref:'P1',charge_ref:'C2',amount_cents:8000}],
 historical_coverage:[{home_ref:'DEMO-A',source_ref:'H1',charge_ref:'C1',amount_cents:34000}],
 receipts:[{home_ref:'DEMO-A',source_ref:'R1',payment_ref:'P1',folio:'DEMO-FOLIO-001',issued_on:'2026-02-02',status:'issued'}]
};}
test('historical coverage reduces debt without increasing cash',()=>{
 const x=fixture(),before=JSON.stringify(x),r=inspectSnapshotV2(x);
 assert.equal(r.charges_cents,102000);
 assert.equal(r.confirmed_payments_cents,8000);
 assert.equal(r.pending_payments_cents,5000);
 assert.equal(r.unrecognized_payments_cents,9000);
 assert.equal(r.historical_coverage_cents,34000);
 assert.equal(r.outstanding_cents,60000);
 assert.equal(r.unapplied_cents,0);
 assert.equal(JSON.stringify(x),before);
});
const cases=[
 ['invalid date',s=>s.payments[0].paid_on='2026-02-30','INVALID_DATE'],
 ['invalid period',s=>s.charges[0].period='2026-01-02','INVALID_PERIOD'],
 ['unknown status',s=>s.payments[0].status='other','INVALID_STATUS'],
 ['pending allocation',s=>s.allocations[0].payment_ref='P2','UNCONFIRMED_ALLOCATION'],
 ['cross-home coverage',s=>s.historical_coverage[0].charge_ref='C3','UNKNOWN_OR_CROSS_HOME_REF'],
 ['duplicate coverage',s=>s.historical_coverage.push({...s.historical_coverage[0]}),'DUPLICATE_HISTORICAL_COVERAGE'],
 ['cash plus historical overcoverage',s=>s.historical_coverage[0].charge_ref='C2','CHARGE_OVERALLOCATED'],
 ['receipt for pending payment',s=>s.receipts[0].payment_ref='P2','UNCONFIRMED_RECEIPT'],
 ['cross-home receipt',s=>s.receipts[0].home_ref='DEMO-B','UNKNOWN_OR_CROSS_HOME_REF'],
 ['duplicate folio',s=>s.receipts.push({...s.receipts[0],source_ref:'R2'}),'DUPLICATE_RECEIPT'],
 ['receipt before payment',s=>s.receipts[0].issued_on='2026-02-01','RECEIPT_BEFORE_PAYMENT'],
 ['unexpected private field',s=>s.receipts[0].private_path='not-allowed','INVALID_FIELDS']
];
for(const [name,modify,error] of cases)test(name,()=>{const s=fixture();modify(s);assert.throws(()=>inspectSnapshotV2(s),{message:error})});
test('digest includes coverage, receipt metadata and states; stable under reordering',()=>{
 const s=fixture(),a=inspectSnapshotV2(s);
 s.batch_id='SYNTHETIC-V2-REPLAY';
 for(const k of ['charges','payments','allocations','historical_coverage','receipts'])s[k].reverse();
 assert.equal(inspectSnapshotV2(s).digest,a.digest);
 s.historical_coverage[0].amount_cents--;
 assert.notEqual(inspectSnapshotV2(s).digest,a.digest);
});
