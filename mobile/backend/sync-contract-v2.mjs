// Draft v2, synthetic dry-run only. Never writes or connects to a database.
// Coverage from a previous administration is not a new cash receipt.
import {createHash} from 'node:crypto';
import {inspectSnapshot} from './sync-contract.mjs';
const fail=code=>{throw new Error(code)};
const fields={
 charges:['home_ref','source_ref','amount_cents','concept','period'],
 payments:['home_ref','source_ref','amount_cents','status','paid_on'],
 allocations:['home_ref','payment_ref','charge_ref','amount_cents'],
 historical_coverage:['home_ref','source_ref','charge_ref','amount_cents'],
 receipts:['home_ref','source_ref','payment_ref','folio','issued_on','status']
};
const concepts=new Set(['mensualidad','regularizacion','convenio','extraordinario','tarjeta','anualidad','otro']);
const paymentStates=new Set(['confirmed','void','pending','unrecognized']);
const shape=(obj,keys)=>{
 if(!obj||typeof obj!=='object'||Array.isArray(obj)||Object.keys(obj).length!==keys.length||!keys.every(k=>Object.hasOwn(obj,k)))fail('INVALID_FIELDS');
};
const ref=v=>{if(typeof v!=='string'||!/^[A-Za-z0-9_-]{1,120}$/.test(v))fail('INVALID_REF')};
const amount=v=>{if(!Number.isSafeInteger(v)||v<1||v>1000000000)fail('INVALID_CENTS')};
const date=v=>{
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.slice(0,4)==='0000')fail('INVALID_DATE');
 const d=new Date(v+'T00:00:00Z');
 if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==v)fail('INVALID_DATE');
};
const key=(...xs)=>JSON.stringify(xs);
const select=(row,keys)=>Object.fromEntries(keys.map(k=>[k,row[k]]));
export function inspectSnapshotV2(snapshot){
 shape(snapshot,['version','batch_id',...Object.keys(fields)]);
 if(snapshot.version!==2)fail('INVALID_VERSION');
 ref(snapshot.batch_id);
 for(const [name,keys] of Object.entries(fields)){
  const rows=snapshot[name];
  if(!Array.isArray(rows)||rows.length>100000)fail('INVALID_COLLECTION');
  for(const row of rows){
   shape(row,keys);
   for(const k of keys.filter(k=>k.endsWith('_ref')))ref(row[k]);
   if(Object.hasOwn(row,'amount_cents'))amount(row.amount_cents);
  }
 }
 const charges=new Map(),payments=new Map(),coverageIds=new Set(),receiptIds=new Set(),folios=new Set();
 const pending={pending:0,unrecognized:0};
 for(const c of snapshot.charges){
  if(!concepts.has(c.concept))fail('INVALID_CONCEPT');
  if(c.period!==null){date(c.period);if(!c.period.endsWith('-01'))fail('INVALID_PERIOD')}
  if(c.concept==='mensualidad'&&c.period===null)fail('MISSING_PERIOD');
  const k=key(c.home_ref,c.source_ref);
  if(charges.has(k))fail('DUPLICATE_CHARGE');
  charges.set(k,{remaining:c.amount_cents,concept:c.concept});
 }
 for(const p of snapshot.payments){
  date(p.paid_on);
  if(!paymentStates.has(p.status))fail('INVALID_STATUS');
  const k=key(p.home_ref,p.source_ref);
  if(payments.has(k))fail('DUPLICATE_PAYMENT');
  payments.set(k,p);
  if(p.status==='pending'||p.status==='unrecognized')pending[p.status]+=p.amount_cents;
 }
 for(const a of snapshot.allocations){
  const p=payments.get(key(a.home_ref,a.payment_ref));
  if(!p)fail('UNKNOWN_OR_CROSS_HOME_REF');
  if(p.status!=='confirmed')fail('UNCONFIRMED_ALLOCATION');
 }
 // Reuse the tested v1 financial constraints, rather than duplicate allocation logic.
 const v1=inspectSnapshot({
  version:1,batch_id:snapshot.batch_id,
  charges:snapshot.charges.map(c=>select(c,['home_ref','source_ref','amount_cents'])),
  payments:snapshot.payments.filter(p=>p.status==='confirmed'||p.status==='void').map(p=>select(p,['home_ref','source_ref','amount_cents','status'])),
  allocations:snapshot.allocations
 });
 for(const a of snapshot.allocations)charges.get(key(a.home_ref,a.charge_ref)).remaining-=a.amount_cents;
 let historical=0;
 for(const h of snapshot.historical_coverage){
  const k=key(h.home_ref,h.source_ref,h.charge_ref);
  if(coverageIds.has(k))fail('DUPLICATE_HISTORICAL_COVERAGE');
  coverageIds.add(k);
  const c=charges.get(key(h.home_ref,h.charge_ref));
  if(!c)fail('UNKNOWN_OR_CROSS_HOME_REF');
  // This initial proposal only covers historical monthly obligations; other
  // concepts require verified INDEX mapping. No receipt or cash is invented.
  if(c.concept!=='mensualidad')fail('UNSUPPORTED_HISTORICAL_CONCEPT');
  if(h.amount_cents>c.remaining)fail('CHARGE_OVERALLOCATED');
  c.remaining-=h.amount_cents;
  historical+=h.amount_cents;
 }
 for(const r of snapshot.receipts){
  date(r.issued_on);
  if(typeof r.folio!=='string'||!r.folio.trim()||r.folio.length>120)fail('INVALID_FOLIO');
  if(!['issued','void'].includes(r.status))fail('INVALID_RECEIPT_STATUS');
  const k=key(r.home_ref,r.source_ref);
  if(receiptIds.has(k)||folios.has(r.folio))fail('DUPLICATE_RECEIPT');
  receiptIds.add(k);folios.add(r.folio);
  const p=payments.get(key(r.home_ref,r.payment_ref));
  if(!p)fail('UNKNOWN_OR_CROSS_HOME_REF');
  if(r.status==='issued'&&p.status!=='confirmed')fail('UNCONFIRMED_RECEIPT');
  if(r.issued_on<p.paid_on)fail('RECEIPT_BEFORE_PAYMENT');
 }
 const canonical=Object.fromEntries(Object.entries(fields).map(([name,keys])=>[name,snapshot[name].map(row=>JSON.stringify(keys.map(k=>row[k]))).sort()]));
 const digest=createHash('sha256').update(JSON.stringify({version:2,...canonical})).digest('hex');
 return {
  version:2,batch_id:snapshot.batch_id,digest,
  counts:Object.fromEntries(Object.keys(fields).map(name=>[name,snapshot[name].length])),
  charges_cents:v1.charges_cents,
  confirmed_payments_cents:v1.confirmed_payments_cents,
  void_payments_cents:v1.void_payments_cents,
  pending_payments_cents:pending.pending,
  unrecognized_payments_cents:pending.unrecognized,
  allocated_cents:v1.allocated_cents,
  historical_coverage_cents:historical,
  unapplied_cents:v1.unapplied_cents,
  outstanding_cents:v1.outstanding_cents-historical
 };
}
