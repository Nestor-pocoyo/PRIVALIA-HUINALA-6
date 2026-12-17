// Read-only reconciliation of explicit, privately projected source and publication data.
// No persistence, no financial writes, no assumptions about historical coverage.
const fail=code=>{throw Error(code)};
const normalized=v=>typeof v==='string'?v.trim().normalize('NFC'):'';
const validYear=v=>Number.isInteger(v)&&v>=2000&&v<=2099;
const validMonth=v=>Number.isInteger(v)&&v>=1&&v<=12;
const iso=v=>typeof v==='string'&&/^20\d\d-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const fields=['home','date','concept','amount_cents','status','cover_year','cover_month'];
const known=new Set(['Pagado','Anualidad','Pendiente','En revisión','En conflicto','Sin dato']);
// Normalize before both matching and summing so equal labels cannot hide applied cash.
const paymentStates=new Map(['Aplicado','Cancelado','Pendiente','No reconocido'].map(s=>[s.toUpperCase(),s]));
function index(rows,home){
 if(!Array.isArray(rows)||rows.length>100000)fail('INVALID_ROWS');
 const result=new Map();
 for(const r of rows){
  const status=paymentStates.get(normalized(r?.status).toUpperCase());
  if(!r||r.home!==home||!iso(r.date)||!validYear(r.movement_year)||Number(r.date.slice(0,4))!==r.movement_year||
   typeof r.folio!=='string'||!r.folio.trim()||r.folio.length>120||
   !normalized(r.concept)||!status||!Number.isSafeInteger(r.amount_cents)||r.amount_cents<0||r.amount_cents>1000000000||
   !(r.cover_year===null||validYear(r.cover_year))||!(r.cover_month===null||validMonth(r.cover_month))||
   (r.cover_month!==null&&r.cover_year===null))fail('INVALID_ROW');
  const folio=normalized(r.folio),canonical=/^\d+$/.test(folio)?folio.replace(/^0+(?=\d)/,''):folio;
  const key=JSON.stringify([r.movement_year,canonical]);
  if(result.has(key))fail('AMBIGUOUS_FOLIO');
  result.set(key,{...r,folio:canonical,concept:normalized(r.concept),status});
 }
 return result;
}
export function reconcileHomePublication({home,sourceRows,publishedRows}={}){
 if(typeof home!=='string'||!home.trim()||home.length>120)fail('INVALID_HOME');
 const source=index(sourceRows,home),published=index(publishedRows,home);
 let matched=0,sourceAppliedCents=0,publishedAppliedCents=0;
 const missing=[],extra=[],changed=[];
 for(const [k,r] of source){
  if(r.status==='Aplicado')sourceAppliedCents+=r.amount_cents;
  const p=published.get(k);
  if(!p){missing.push({year:r.movement_year,folio:r.folio,classification:r.amount_cents===0?'zero_amount_requires_coverage_review':'missing_publication'});continue}
  const different=fields.filter(f=>r[f]!==p[f]);
  if(different.length)changed.push({year:r.movement_year,folio:r.folio,fields:different});else matched++;
 }
 for(const [k,p] of published){
  if(p.status==='Aplicado')publishedAppliedCents+=p.amount_cents;
  if(!source.has(k))extra.push({year:p.movement_year,folio:p.folio,classification:'not_in_source_requires_review'});
 }
 return {matched,source_count:source.size,published_count:published.size,missing,extra,changed,source_applied_cents:sourceAppliedCents,published_applied_cents:publishedAppliedCents,difference_cents:sourceAppliedCents-publishedAppliedCents,record_status:missing.length||extra.length||changed.length?'requires_review':'matched'};
}
// Cached Control Anual and the cloud publication are independent evidence.
// An explicit confirmed full-month payment is evidence, not a synthetic override
// of an unresolved source status. No missing month becomes a charge automatically.
export function reviewMonthlyEvidence({year,control,published,confirmedFullMonths=[]}={}){
 if(!validYear(year)||!Array.isArray(control)||control.length!==12||!Array.isArray(published)||published.length!==12||!Array.isArray(confirmedFullMonths)||confirmedFullMonths.some(m=>!validMonth(m)))fail('INVALID_MONTHS');
 // Array.map skips holes. Require explicit evidence on both sides for every month.
 for(let i=0;i<12;i++){
  if(!Object.hasOwn(control,i)||!Object.hasOwn(published,i))fail('INVALID_MONTHS');
 }
 const full=new Set(confirmedFullMonths);
 return control.map((raw,i)=>{
  const s=normalized(raw).toUpperCase(),p=published[i];
  if(typeof raw!=='string'||typeof p!=='string'||!known.has(p))fail('INVALID_MONTH_STATE');
  const evidence=full.has(i+1);
  let status='requires_review';
  if(s==='PAGADO'&&p==='Pagado'||s==='ANUALIDAD'&&p==='Anualidad')status='matched_covered';
  else if(s==='PENDIENTE'&&p==='Pendiente'&&!evidence)status='matched_pending';
  else if(s==='EN PROCESO'||s==='SIN DATO'||s==='')status=evidence?'payment_evidence_source_unresolved':'source_unresolved';
  return {period:year+'-'+String(i+1).padStart(2,'0'),control:raw,published:p,confirmed_full_month_evidence:evidence,status};
 });
}
