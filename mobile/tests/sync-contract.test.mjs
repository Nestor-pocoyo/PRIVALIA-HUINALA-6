// Executable draft contract v1: synthetic complete financial snapshots only.
// Not a production importer, not an API, not a replacement for SQL authorization.
// A payment may remain partially unapplied; void allocations are rejected in v1.
// Home references are provisional identifiers, not authentication or address claims.
// Batch identity and repeated source references are checked within one snapshot only.
// Persisted idempotency, atomic staging, concurrent locking, dates, concepts, receipts,
// and real INDEX mapping remain pending. Never run with resident data in public CI.
import test from 'node:test';
import assert from 'node:assert/strict';

function validateSnapshot(snapshot) {
  const fail = code => { throw new Error(code); };
  const shape = (obj, keys) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj) ||
        Object.keys(obj).length !== keys.length ||
        !keys.every(k => Object.hasOwn(obj, k))) fail('INVALID_FIELDS');
  };
  const ref = v => {
    if (typeof v !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(v)) fail('INVALID_REF');
  };
  const amount = v => {
    if (!Number.isSafeInteger(v) || v < 1 || v > 1000000000) fail('INVALID_CENTS');
  };
  const key = (...parts) => JSON.stringify(parts);
  shape(snapshot, ['version','batch_id','charges','payments','allocations']);
  if (snapshot.version !== 1) fail('INVALID_VERSION');
  ref(snapshot.batch_id);
  const charges = new Map(), payments = new Map(), seen = new Set();
  for (const name of ['charges','payments','allocations']) {
    if (!Array.isArray(snapshot[name]) || snapshot[name].length > 100000) fail('INVALID_COLLECTION');
  }
  for (const c of snapshot.charges) {
    shape(c, ['home_ref','source_ref','amount_cents']);
    ref(c.home_ref); ref(c.source_ref); amount(c.amount_cents);
    const k = key(c.home_ref,c.source_ref);
    if (charges.has(k)) fail('DUPLICATE_CHARGE');
    charges.set(k,{remaining:c.amount_cents});
  }
  for (const p of snapshot.payments) {
    shape(p,['home_ref','source_ref','amount_cents','status']);
    ref(p.home_ref); ref(p.source_ref); amount(p.amount_cents);
    if (!['confirmed','void'].includes(p.status)) fail('INVALID_STATUS');
    const k = key(p.home_ref,p.source_ref);
    if (payments.has(k)) fail('DUPLICATE_PAYMENT');
    payments.set(k,{remaining:p.amount_cents,status:p.status});
  }
  for (const a of snapshot.allocations) {
    shape(a,['home_ref','payment_ref','charge_ref','amount_cents']);
    ref(a.home_ref); ref(a.payment_ref); ref(a.charge_ref); amount(a.amount_cents);
    const k = key(a.home_ref,a.payment_ref,a.charge_ref);
    if (seen.has(k)) fail('DUPLICATE_ALLOCATION');
    seen.add(k);
    const p = payments.get(key(a.home_ref,a.payment_ref));
    const c = charges.get(key(a.home_ref,a.charge_ref));
    if (!p || !c) fail('UNKNOWN_OR_CROSS_HOME_REF');
    if (p.status !== 'confirmed') fail('VOID_PAYMENT_ALLOCATION');
    if (a.amount_cents > p.remaining) fail('PAYMENT_OVERALLOCATED');
    if (a.amount_cents > c.remaining) fail('CHARGE_OVERALLOCATED');
    p.remaining -= a.amount_cents;
    c.remaining -= a.amount_cents;
  }
  return true;
}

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
