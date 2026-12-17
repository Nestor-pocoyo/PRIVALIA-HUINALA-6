// Read-only adapter for the unambiguous monthly subset of the INDEX.
 // Never use original row index or a guessed period/fee as a stable identity.
import {inspectSnapshotV2} from './sync-contract-v2.mjs';
const fail=code=>{throw Error(code)};
const ref=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(v);
const cents=v=>Number.isSafeInteger(v)&&v>0&&v<=1000000000;
const iso=v=>{
 if(typeof v!=='string'||!/^20\d\d-\d\d-\d\d$/.test(v))return false;
 const d=new Date(v+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v;
};
const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
const months=['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE'];
const statusMap=new Map([['APLICADO','confirmed'],['CANCELADO','void'],['PENDIENTE','pending'],['NO RECONOCIDO','unrecognized']]);
function period(row){
 const y=String(row.coverYear??'').trim(),m=norm(row.coverMonth);
 const n=/^(?:0?[1-9]|1[0-2])$/.test(m)?Number(m):months.indexOf(m)+1;
 if(!/^20\d\d$/.test(y)||n<1||n>12)fail('PERIOD_REQUIRES_REVIEW');
 return y+'-'+String(n).padStart(2,'0')+'-01';
}
function mxn(v){
 // INDEX parsed numeric amount, or explicit decimal string. No rounding of ambiguous fractions.
 if(typeof v==='number'){
  if(!Number.isFinite(v)||v<0||v>10000000||Math.abs(v*100-Math.round(v*100))>1e-6)fail('INVALID_AMOUNT');
  return Math.round(v*100);
 }
 if(typeof v!=='string'||!/^\d{1,8}(?:\.\d{1,2})?$/.test(v))fail('INVALID_AMOUNT');
 const [a,b='']=v.split('.');const n=Number(a)*100+Number(b.padEnd(2,'0'));
 if(n>1000000000)fail('INVALID_AMOUNT');return n;
}
// All rows must be for one explicitly selected, approved home. Input is a private
// projection of source records, with stable source_ref assigned by a trusted mapper.
// fees and expectedCoverage must come from an approved source, not app defaults.
// expectedCoverage is the authoritative monthly covered/uncovered flag from INDEX.
// No writes or network. Whole subset fails closed if any row cannot be reconciled.
export function buildMonthlySubset({batchId,homeRef,sourceHome,fees,expectedCoverage,rows,receiptLinks=[]}={}){
 if(!ref(batchId)||!ref(homeRef)||typeof sourceHome!=='string'||!sourceHome.trim()||
 !Array.isArray(fees)||!fees.length||fees.length>240||!Array.isArray(expectedCoverage)||!Array.isArray(rows)||rows.length>100000)fail('INVALID_INPUT');
 const charges=[],payments=[],allocations=[],historical_coverage=[],receipts=[],byPeriod=new Map(),seen=new Set(),expected=new Map();
 for(const f of fees){
  if(!iso(f?.period)||!f.period.endsWith('-01')||!cents(f.amount_cents)||byPeriod.has(f.period))fail('INVALID_FEE');
  const c={home_ref:homeRef,source_ref:'MONTH-'+f.period,concept:'mensualidad',period:f.period,amount_cents:f.amount_cents};
  charges.push(c);byPeriod.set(f.period,{c,remaining:f.amount_cents});
 }
 for(const r of expectedCoverage){
  if(!byPeriod.has(r?.period)||typeof r.covered!=='boolean'||expected.has(r.period))fail('INVALID_EXPECTED_COVERAGE');
  expected.set(r.period,r.covered);
 }
 if(expected.size!==byPeriod.size)fail('INCOMPLETE_COVERAGE_REFERENCE');
 // Stable deterministic ordering; source identity must not be derived from array position.
 const ordered=[...rows];
 for(const r of ordered){
  if(!r||r.home!==sourceHome||!ref(r.source_ref)||seen.has(r.source_ref)||!iso(r.date))fail('INVALID_SOURCE_ROW');
  seen.add(r.source_ref);
 }
 ordered.sort((a,b)=>a.date.localeCompare(b.date)||a.source_ref.localeCompare(b.source_ref));
 for(const r of ordered){
  const concepts=[r.conceptBase,r.concept].filter(v=>v!=null&&v!=='');
  const status=statusMap.get(norm(r.status));
  if(!status)fail('STATUS_REQUIRES_REVIEW');
  // Explicit simple monthly concepts only. Annuality, ranges, advances, regularization,
  // manual/bitácora overrides, cards and other income require separate mapping.
  if(!concepts.length||concepts.some(v=>typeof v!=='string'||!['MENSUALIDAD','MENSUALIDAD RETRASADA','MENSUALIDAD ATRASADA'].includes(norm(v))))fail('CONCEPT_REQUIRES_REVIEW');
  if(status==='pending'||status==='unrecognized')fail('STATUS_REQUIRES_REVIEW');
  const legacy=r.legacyPreviousBoard===true||norm(r.responsible).includes('MESA ANTERIOR');
  if(legacy){
   if(mxn(r.amount)!==0)fail('LEGACY_CASH_REQUIRES_REVIEW');
   if(status==='void')continue;
  }
  const amount=legacy?mxn(r.originalAmount??r.suggested):mxn(r.amount);
  if(!cents(amount))fail('INVALID_AMOUNT');
  const target=byPeriod.get(period(r));
  if(!target)fail('PERIOD_NOT_IN_APPROVED_SCOPE');
  if(!legacy)payments.push({home_ref:homeRef,source_ref:r.source_ref,paid_on:r.date,amount_cents:amount,status});
  if(status==='void')continue;
  // Reject excess or conflicting coverage instead of guessing the recipient period.
  if(amount>target.remaining)fail('OVERPAYMENT_REQUIRES_REVIEW');
  if(norm(r.coversMonthly)==='SI'&&amount<target.remaining)fail('COVERAGE_OVERRIDE_REQUIRES_REVIEW');
  const applied={home_ref:homeRef,charge_ref:target.c.source_ref,amount_cents:amount};
  if(legacy)historical_coverage.push({...applied,source_ref:r.source_ref});
  else allocations.push({...applied,payment_ref:r.source_ref});
  target.remaining-=amount;
 }
 for(const [p,t] of byPeriod)if((t.remaining===0)!==expected.get(p))fail('INDEX_COVERAGE_MISMATCH');
 // Only explicit, previously projected links. Never infer from dates or amounts.
 if(!Array.isArray(receiptLinks)||receiptLinks.length>100000)fail('INVALID_RECEIPT_LINKS');
 const byPayment=new Map(payments.map(p=>[p.source_ref,p])),active=new Set(),folios=new Set();
 const fields=['home','source_ref','payment_ref','folio','issued_on','status','amount_cents'];
 for(const link of receiptLinks){
  if(!link||Object.keys(link).length!==fields.length||!fields.every(k=>Object.hasOwn(link,k))||
     link.home!==sourceHome||!ref(link.source_ref)||!ref(link.payment_ref)||
     typeof link.folio!=='string'||link.folio.length>120||!iso(link.issued_on))fail('INVALID_RECEIPT_LINK');
  const {source_ref,payment_ref,folio,issued_on,status,amount_cents}=link;
  const payment=byPayment.get(payment_ref);
  if(!payment||payment.amount_cents!==amount_cents)fail('RECEIPT_PAYMENT_MISMATCH');
  const key=folio.trim().normalize('NFC').toUpperCase().replace(/^0+(?=\d+$)/,'');
  if(folios.has(key)||(status==='issued'&&active.has(payment_ref)))fail('AMBIGUOUS_RECEIPT');
  folios.add(key);
  if(status==='issued')active.add(payment_ref);
  receipts.push({home_ref:homeRef,source_ref,payment_ref,folio,issued_on,status});
 }
 receipts.sort((a,b)=>a.source_ref<b.source_ref?-1:a.source_ref>b.source_ref?1:0);
 const snapshot={version:2,batch_id:batchId,charges,payments,allocations,historical_coverage,receipts};
 return {snapshot,report:inspectSnapshotV2(snapshot)};
}
