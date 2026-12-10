// Server-side dry-run contract v1. No network, database writes, or resident data.
// Synthetic inputs only until INDEX mapping and authorization are validated.
import {createHash} from 'node:crypto';
export function validateSnapshot(snapshot) {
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

// Deterministic digest independent of record or field order; batch ID is tracked separately.
// A digest alone does not authorize an import or persist idempotency.
export function inspectSnapshot(snapshot) {
  validateSnapshot(snapshot);
  const canonical = {};
  const fields = {
    charges:['home_ref','source_ref','amount_cents'],
    payments:['home_ref','source_ref','amount_cents','status'],
    allocations:['home_ref','payment_ref','charge_ref','amount_cents']
  };
  for(const [name,keys] of Object.entries(fields)){
    canonical[name] = snapshot[name].map(row => JSON.stringify(keys.map(k=>row[k]))).sort();
  }
  const digest = createHash('sha256').update(JSON.stringify({version:snapshot.version,...canonical})).digest('hex');
  const totals = {charges_cents:0,confirmed_payments_cents:0,void_payments_cents:0,allocated_cents:0};
  for(const c of snapshot.charges) totals.charges_cents+=c.amount_cents;
  for(const p of snapshot.payments) totals[p.status==='confirmed'?'confirmed_payments_cents':'void_payments_cents']+=p.amount_cents;
  for(const a of snapshot.allocations) totals.allocated_cents+=a.amount_cents;
  return {
    version:snapshot.version,batch_id:snapshot.batch_id,digest,
    counts:{charges:snapshot.charges.length,payments:snapshot.payments.length,allocations:snapshot.allocations.length},
    ...totals,
    unapplied_cents:totals.confirmed_payments_cents-totals.allocated_cents,
    outstanding_cents:totals.charges_cents-totals.allocated_cents
  };
}
export function inspectJson(text) {
  if(typeof text!=='string'||Buffer.byteLength(text,'utf8')>20*1024*1024) throw new Error('INVALID_PAYLOAD_SIZE');
  let snapshot;
  try{snapshot=JSON.parse(text);}catch{throw new Error('INVALID_JSON');}
  return inspectSnapshot(snapshot);
}
