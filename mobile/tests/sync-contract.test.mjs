// Executable draft contract v1: synthetic complete financial snapshots only.
// Not a production importer, not an API, not a replacement for SQL authorization.
// A payment may remain partially unapplied; void allocations are rejected in v1.
// Home references are provisional identifiers, not authentication or address claims.
// Batch identity and repeated source references are checked within one snapshot only.
// Persisted idempotency, atomic staging, concurrent locking, dates, concepts, receipts,
// and real INDEX mapping remain pending. Never run with resident data in public CI.
import test from 'node:test';
import assert from 'node:assert/strict';

import {validateSnapshot,inspectSnapshot,inspectJson} from '../backend/sync-contract.mjs';

function fixture() {
  return {
    version:1,batch_id:'SYNTHETIC-001',
    charges:[
      {home_ref:'DEMO-A',source_ref:'C1',amount_cents:10000},
      {home_ref:'DEMO-A',source_ref:'C2',amount_cents:10000},
      {home_ref:'DEMO-B',source_ref:'C3',amount_cents:10000}
    ],
    payments:[
      {home_ref:'DEMO-A',source_ref:'P1',amount_cents:15000,status:'confirmed'},
      {home_ref:'DEMO-A',source_ref:'P2',amount_cents:10000,status:'confirmed'},
      {home_ref:'DEMO-B',source_ref:'P1',amount_cents:10000,status:'confirmed'}
    ],
    allocations:[
      {home_ref:'DEMO-A',payment_ref:'P1',charge_ref:'C1',amount_cents:6000},
      {home_ref:'DEMO-A',payment_ref:'P1',charge_ref:'C2',amount_cents:4000}
    ]
  };
}

const cases = [
  ["valid split and unapplied balance", s=>{}, null],
  ["payment overallocated", s=>{s.payments[0].amount_cents=9000}, "PAYMENT_OVERALLOCATED"],
  ["charge overallocated across payments", s=>{s.allocations.push({home_ref:'DEMO-A',payment_ref:'P2',charge_ref:'C1',amount_cents:5000})}, "CHARGE_OVERALLOCATED"],
  ["cross-home charge reference", s=>{s.allocations[0].charge_ref='C3'}, "UNKNOWN_OR_CROSS_HOME_REF"],
  ["unknown payment reference", s=>{s.allocations[0].payment_ref='MISSING'}, "UNKNOWN_OR_CROSS_HOME_REF"],
  ["duplicate allocation", s=>{s.allocations.push({...s.allocations[0]})}, "DUPLICATE_ALLOCATION"],
  ["duplicate payment", s=>{s.payments.push({...s.payments[0]})}, "DUPLICATE_PAYMENT"],
  ["duplicate charge", s=>{s.charges.push({...s.charges[0]})}, "DUPLICATE_CHARGE"],
  ["void payment", s=>{s.payments[0].status='void'}, "VOID_PAYMENT_ALLOCATION"],
  ["fractional cent", s=>{s.allocations[0].amount_cents=0.5}, "INVALID_CENTS"],
  ["unsafe integer", s=>{s.payments[0].amount_cents=Number.MAX_SAFE_INTEGER+1}, "INVALID_CENTS"],
  ["negative charge", s=>{s.charges[0].amount_cents=-1}, "INVALID_CENTS"],
  ["unexpected private field", s=>{s.payments[0].private_note='synthetic'}, "INVALID_FIELDS"],
  ["unsupported version", s=>{s.version=2}, "INVALID_VERSION"],
  ["invalid identifier", s=>{s.batch_id=' bad '}, "INVALID_REF"],
  ["invalid collection", s=>{s.charges=null}, "INVALID_COLLECTION"]
];

for (const [name, modify, expected] of cases) {
  test(name, () => {
    const snapshot = fixture();
    modify(snapshot);
    const before = JSON.stringify(snapshot);
    if (expected === null) assert.equal(validateSnapshot(snapshot), true);
    else assert.throws(() => validateSnapshot(snapshot), { message: expected });
    assert.equal(JSON.stringify(snapshot), before, 'must not mutate input');
  });
}

test('dry-run totals reconcile in integer cents',()=>{
  const report=inspectSnapshot(fixture());
  assert.deepEqual(report.counts,{charges:3,payments:3,allocations:2});
  assert.equal(report.charges_cents,30000);
  assert.equal(report.confirmed_payments_cents,35000);
  assert.equal(report.allocated_cents,10000);
  assert.equal(report.unapplied_cents,25000);
  assert.equal(report.outstanding_cents,20000);
  assert.equal(report.void_payments_cents,0);
  assert.match(report.digest,/^[a-f0-9]{64}$/);
});
test('digest stable across record order, field order and batch ID',()=>{
  const s=fixture(),a=inspectSnapshot(s);
  for(const k of ['charges','payments','allocations'])s[k]=s[k].reverse().map(row=>Object.fromEntries(Object.entries(row).reverse()));
  s.batch_id='SYNTHETIC-002';
  const b=inspectSnapshot(s);
  assert.equal(a.digest,b.digest);
  assert.notEqual(a.batch_id,b.batch_id);
});
test('digest changes with payment amount and status',()=>{
  const s=fixture(),a=inspectSnapshot(s);
  s.payments[1].amount_cents+=1;
  assert.notEqual(inspectSnapshot(s).digest,a.digest);
  s.payments[1].amount_cents-=1;s.payments[1].status='void';
  const b=inspectSnapshot(s);
  assert.notEqual(b.digest,a.digest);
  assert.equal(b.void_payments_cents,10000);
  assert.equal(b.confirmed_payments_cents,25000);
});
test('JSON dry-run rejects malformed or oversized input',()=>{
  assert.deepEqual(inspectJson(JSON.stringify(fixture())),inspectSnapshot(fixture()));
  assert.throws(()=>inspectJson('{'),{message:'INVALID_JSON'});
  assert.throws(()=>inspectJson(' '.repeat(20*1024*1024+1)),{message:'INVALID_PAYLOAD_SIZE'});
});
