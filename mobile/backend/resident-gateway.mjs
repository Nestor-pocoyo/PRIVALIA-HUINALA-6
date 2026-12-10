// Server-only adapter for an approved isolated Supabase project.
// No default URL, no service key, no connection until invoked with explicit configuration.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JWT=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const FIELDS=['charge_count','payment_count','charges_cents','confirmed_payments_cents','void_payments_cents','applied_cents','historical_coverage_cents','unapplied_cents','outstanding_cents'];
const error=(code)=>{throw new Error(code)};
const validId=v=>typeof v==='string'&&UUID.test(v);
function validatedToken(token){
 if(typeof token!=='string'||token.length>8192||!JWT.test(token))error('AUTH_REQUIRED');
 return token;
}
function balance(row,homeId){
 if(!row||row.home_id!==homeId||!['recorded','no_records','review'].includes(row.data_status))error('INVALID_BALANCE');
 const out={home_id:homeId,data_status:row.data_status};
 for(const k of FIELDS){
  const n=row[k];
  if(!Number.isSafeInteger(n))error('INVALID_BALANCE');
  if(k!=='outstanding_cents'&&k!=='unapplied_cents'&&n<0)error('INVALID_BALANCE');
  out[k]=n;
 }
 if(out.charges_cents-out.applied_cents-out.historical_coverage_cents!==out.outstanding_cents||
    out.confirmed_payments_cents-out.applied_cents!==out.unapplied_cents)error('INVALID_BALANCE');
 if(out.data_status!=='review'&&(out.unapplied_cents<0||out.outstanding_cents<0))error('INVALID_BALANCE');
 if(out.data_status==='no_records'&&FIELDS.some(k=>out[k]!==0))error('INVALID_BALANCE');
 return out;
}
const civilDate=v=>{
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith('0000'))return false;
 const d=new Date(v+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v;
};
const int=v=>Number.isSafeInteger(v)&&v>=0;
const monthlyStates=new Set(['review','historical','mixed','paid','partial_mixed','partial_payment','partial_historical','unpaid']);
function monthlyRow(r,id){
 if(!r||r.home_id!==id||!validId(r.charge_id)||!monthlyStates.has(r.coverage_status)||
  !(civilDate(r.period)&&r.period.endsWith('-01')||r.period===null&&r.coverage_status==='review')||
  ![r.amount_cents,r.applied_cents,r.historical_coverage_cents].every(int)||r.amount_cents===0||
  !Number.isSafeInteger(r.outstanding_cents)||r.amount_cents-r.applied_cents-r.historical_coverage_cents!==r.outstanding_cents)error('INVALID_MONTHLY_DETAIL');
 const {amount_cents:a,applied_cents:p,historical_coverage_cents:h,outstanding_cents:o}=r;
 const expected=o<0?'review':o===0?(p===0?'historical':h>0?'mixed':'paid'):p>0?(h>0?'partial_mixed':'partial_payment'):h>0?'partial_historical':'unpaid';
 if(r.coverage_status!=='review'&&r.coverage_status!==expected)error('INVALID_MONTHLY_DETAIL');
 return {home_id:id,charge_id:r.charge_id,period:r.period,amount_cents:a,applied_cents:p,historical_coverage_cents:h,outstanding_cents:o,coverage_status:r.coverage_status};
}
function paymentRow(r,id){
 if(!r||r.home_id!==id||!validId(r.payment_id)||!civilDate(r.paid_on)||!['confirmed','void'].includes(r.status)||
  !int(r.amount_cents)||r.amount_cents===0||!int(r.applied_cents)||!Number.isSafeInteger(r.unapplied_cents))error('INVALID_PAYMENT_DETAIL');
 const expected=r.applied_cents>r.amount_cents||r.status==='void'&&r.applied_cents>0?'review':r.status==='void'?'void':r.applied_cents===0?'unapplied':r.applied_cents<r.amount_cents?'partially_applied':'fully_applied';
 if(r.application_status!==expected||r.unapplied_cents!==(r.status==='confirmed'?r.amount_cents-r.applied_cents:0))error('INVALID_PAYMENT_DETAIL');
 return {home_id:id,payment_id:r.payment_id,paid_on:r.paid_on,amount_cents:r.amount_cents,status:r.status,applied_cents:r.applied_cents,unapplied_cents:r.unapplied_cents,application_status:r.application_status};
}
function receiptRow(r,id){
 if(!r||r.home_id!==id||!validId(r.receipt_id)||typeof r.folio!=='string'||!r.folio.trim()||r.folio.length>120||
  !(r.issued_on===null||civilDate(r.issued_on))||
  !(r.issued_at===null||typeof r.issued_at==='string'&&Number.isFinite(Date.parse(r.issued_at)))||
  r.issued_on===null&&r.issued_at===null)error('INVALID_RECEIPT');
 return {home_id:id,receipt_id:r.receipt_id,folio:r.folio,issued_on:r.issued_on,issued_at:r.issued_at};
}
export function createResidentGateway({projectUrl,publishableKey,fetchImpl=globalThis.fetch}={}){
 let origin;
 try{
  const u=new URL(projectUrl);
  if(u.protocol!=='https:'||!/^([a-z0-9]+)\.supabase\.co$/.test(u.hostname)||u.port||u.username||u.password||u.pathname!=='/'||u.search||u.hash)error('INVALID_CONFIG');
  origin=u.origin;
 }catch{error('INVALID_CONFIG')}
 // Deliberately refuse legacy JWT keys, service role and sb_secret keys.
 if(typeof publishableKey!=='string'||!/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(publishableKey)||typeof fetchImpl!=='function')error('INVALID_CONFIG');
 async function read(path,token,profile=false){
  const headers={apikey:publishableKey,Authorization:'Bearer '+validatedToken(token),Accept:'application/json'};
  if(profile)headers['Accept-Profile']='sector6';
  let response;
  try{response=await fetchImpl(origin+path,{method:'GET',headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)})}
  catch{error('UPSTREAM_UNAVAILABLE')}
  if(response.status===401||response.status===403)error('ACCESS_DENIED');
  if(!response.ok)error('UPSTREAM_UNAVAILABLE');
  try{return await response.json()}catch{error('INVALID_UPSTREAM_RESPONSE')}
 }
 async function authenticate(token){
  const u=await read('/auth/v1/user',token);
  if(!u||!validId(u.id)||u.role!=='authenticated'||u.is_anonymous===true)error('ACCESS_DENIED');
  return {id:u.id};
 }
 async function detailRows(token,homeId,view,columns,order,mapper,idKey,receiptId=null){
  if(!validId(homeId)||receiptId!==null&&!validId(receiptId))error('INVALID_HOME');
  await authenticate(token);
  // Reject inaccessible or nonexistent homes instead of presenting an empty financial history.
  const homes=await read('/rest/v1/homes?select=id&id=eq.'+homeId+'&limit=2',token,true);
  if(!Array.isArray(homes)||homes.length!==1||homes[0]?.id!==homeId)error('HOME_UNAVAILABLE');
  const rows=await read('/rest/v1/'+view+'?select='+columns+'&home_id=eq.'+homeId+(receiptId===null?'':'&receipt_id=eq.'+receiptId)+'&order='+order+'&limit=501',token,true);
  if(!Array.isArray(rows)||rows.length>500)error('DETAIL_LIMIT_OR_INVALID');
  const seen=new Set();
  return rows.map(r=>{
   const item=mapper(r,homeId);
   if(seen.has(item[idKey])||receiptId!==null&&item[idKey]!==receiptId)error('INVALID_DETAIL');
   seen.add(item[idKey]);return item;
  });
 }
 return Object.freeze({
  async verifyIdentity(token){return authenticate(token);},
  async listMonthlyDetails(token,homeId){
   return detailRows(token,homeId,'resident_monthly_detail','charge_id,home_id,period,amount_cents,applied_cents,historical_coverage_cents,outstanding_cents,coverage_status','period.asc,charge_id.asc',monthlyRow,'charge_id');
  },
  async listPaymentDetails(token,homeId){
   return detailRows(token,homeId,'resident_payment_detail','payment_id,home_id,paid_on,amount_cents,status,applied_cents,unapplied_cents,application_status','paid_on.desc,payment_id.asc',paymentRow,'payment_id');
  },
  async listEligibleReceipts(token,homeId){
   return detailRows(token,homeId,'resident_receipt_eligibility','receipt_id,home_id,folio,issued_at,issued_on','receipt_id.asc',receiptRow,'receipt_id');
  },
  async getEligibleReceipt(token,homeId,receiptId){
   if(!validId(receiptId))error('INVALID_RECEIPT');
   const rows=await detailRows(token,homeId,'resident_receipt_eligibility','receipt_id,home_id,folio,issued_at,issued_on','receipt_id.asc',receiptRow,'receipt_id',receiptId);
   if(rows.length!==1)error('RECEIPT_UNAVAILABLE');
   return rows[0];
  },
  async listHomes(token){
   await authenticate(token);
   const rows=await read('/rest/v1/homes?select=id,street,house_number&order=id&limit=101',token,true);
   if(!Array.isArray(rows)||rows.length>100)error('INVALID_HOMES');
   const seen=new Set();
   return rows.map(r=>{
    if(!r||!validId(r.id)||seen.has(r.id)||typeof r.street!=='string'||r.street.length>100||!r.street.trim()||typeof r.house_number!=='string'||r.house_number.length>20||!r.house_number.trim())error('INVALID_HOMES');
    seen.add(r.id);
    return {id:r.id,street:r.street,house_number:r.house_number};
   });
  },
  async getBalance(token,homeId){
   if(!validId(homeId))error('INVALID_HOME');
   await authenticate(token);
   const rows=await read('/rest/v1/resident_home_balances?select=home_id,data_status,'+FIELDS.join(',')+'&home_id=eq.'+homeId+'&limit=2',token,true);
   if(!Array.isArray(rows)||rows.length!==1)error('HOME_UNAVAILABLE');
   return balance(rows[0],homeId);
  }
 });
}
