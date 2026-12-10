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
 return Object.freeze({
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
