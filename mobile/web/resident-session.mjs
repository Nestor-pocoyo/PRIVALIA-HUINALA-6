// Browser/native-webview session controller for the future private transport.
// Inject the configured Auth SDK and the API transport. Do not use demo records as fallback.
// Token stays in memory; SDK MUST be configured with persistSession:false, autoRefreshToken:false.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JWT=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const fail=code=>{throw Error(code)};
export function createResidentSession({auth,request,now=()=>Date.now()}={}){
 if(typeof auth?.signInWithPassword!=='function'||typeof auth?.signOut!=='function'||typeof request!=='function')fail('INVALID_CONFIG');
 let token=null,expiresAt=0,homes=[],selected=null,publication=null,epoch=0,signingIn=false,pendingLogin=null,signingOut=null;
 function clear(){epoch++;token=null;expiresAt=0;homes=[];selected=null;publication=null}
 function state(){if(token&&now()>=expiresAt)clear();return {status:token?'authenticated':'signed_out',homes:homes.map(h=>({...h})),selected,publication:publication?structuredClone(publication):null}}
 function requireSession(){
  if(!token||now()>=expiresAt){clear();fail('AUTH_REQUIRED')}
 }
 function checkEpoch(expected){if(expected!==epoch)fail('SESSION_CHANGED');requireSession()}
 function requireSelected(){requireSession();if(!selected||publication?.home_id!==selected)fail('HOME_UNAVAILABLE');return selected}
 async function receiptNotFound(response,expected,homeId){
  // A missing document or disabled receipt endpoint is not a revoked membership.
  let body;
  try{body=await response.json()}catch{ /* Only a confirmed home denial removes a grant. */ }
  checkEpoch(expected);
  if(body?.error!=='HOME_UNAVAILABLE')fail('RECEIPT_UNAVAILABLE');
  epoch++;publication=null;selected=null;
  homes=homes.filter(h=>h.id!==homeId);
  fail('HOME_UNAVAILABLE');
 }
 async function get(path,expected,receiptHome){
  requireSession();
  let response;
  try{response=await request(path,{method:'GET',headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error'})}
  catch{checkEpoch(expected);publication=null;fail('TEMPORARILY_UNAVAILABLE')}
  checkEpoch(expected);
  if(response.status===401){clear();fail('AUTH_REQUIRED')}
  if(response.status===404&&receiptHome)return receiptNotFound(response,expected,receiptHome);
  if(!response.ok){publication=null;fail(response.status===404?'HOME_UNAVAILABLE':'TEMPORARILY_UNAVAILABLE')}
  let data;try{data=await response.json()}catch{checkEpoch(expected);publication=null;fail('INVALID_RESPONSE')}
  checkEpoch(expected);return data;
 }
 async function loadHomes(current){
    const payload=await get('/v1/resident/homes',current);
    checkEpoch(current);
    if(!Array.isArray(payload?.homes)||payload.homes.length>2)fail('INVALID_RESPONSE');
    const seen=new Set();
    homes=payload.homes.map(h=>{
     if(!h||typeof h.id!=='string'||!UUID.test(h.id)||seen.has(h.id.toLowerCase())||typeof h.street!=='string'||!h.street.trim()||h.street.length>100||typeof h.house_number!=='string'||!h.house_number.trim()||h.house_number.length>20)fail('INVALID_RESPONSE');
     seen.add(h.id.toLowerCase());return {id:h.id,street:h.street,house_number:h.house_number};
    });
 }
 return Object.freeze({
  state,
  async refreshHomes(){
   requireSession();
   // Discard prior household data before the network request, including on failure.
   const current=++epoch;
   selected=null;publication=null;homes=[];
   await loadHomes(current);
   checkEpoch(current);
   return state();
  },
  async signIn(email,password){
   if(typeof email!=='string'||email.length>254||!email.includes('@')||typeof password!=='string'||!password||password.length>1024)fail('INVALID_CREDENTIALS');
   if(signingIn||signingOut)fail('AUTH_IN_PROGRESS');
   if(state().status==='authenticated')fail('ALREADY_AUTHENTICATED');
   signingIn=true;clear();const current=epoch;let providerSession=false;
   try{
    pendingLogin=Promise.resolve().then(()=>auth.signInWithPassword({email,password}));
    const {data,error}=await pendingLogin;
    providerSession=!!data?.session;
    if(current!==epoch)fail('SESSION_CHANGED');
    const s=data?.session;
    if(error||typeof s?.access_token!=='string'||s.access_token.length>8192||!JWT.test(s.access_token)||!Number.isSafeInteger(s.expires_at)||s.expires_at*1000<=now())fail('AUTH_REQUIRED');
    token=s.access_token;expiresAt=s.expires_at*1000;
    await loadHomes(current);
    checkEpoch(current);
    return state();
   }catch(e){
    if(epoch===current)clear();
    // A successful Auth login followed by a failed home lookup must not leave
    // a live provider session behind. A concurrent sign-out owns cleanup.
    if(providerSession&&!signingOut)try{const result=await auth.signOut({scope:'local'});if(result?.error)fail('SIGNOUT_REMOTE_FAILED')}catch{fail('SIGNOUT_REMOTE_FAILED')}
    throw e;
   }finally{pendingLogin=null;signingIn=false}
  },
  async selectHome(homeId){
   requireSession();
   if(!homes.some(h=>h.id===homeId)){epoch++;publication=null;selected=null;fail('HOME_UNAVAILABLE')}
   // Invalidate older in-flight selections without changing the session.
   const current=++epoch;publication=null;selected=homeId;
   try{
    const result=await get('/v1/resident/homes/'+homeId+'/publication',current);
    if(result?.home_id!==homeId||result.source_status!=='published_not_reconciled'||!Array.isArray(result.payments))fail('INVALID_RESPONSE');
    publication=structuredClone(result);return state();
   }catch(e){if(epoch===current){publication=null;selected=null;if(e?.message==='HOME_UNAVAILABLE')homes=homes.filter(h=>h.id!==homeId)}throw e}
  },
  async listReceipts(){
   const id=requireSelected(),current=epoch;
   const data=await get('/v1/resident/homes/'+id+'/receipts',current,id);
   checkEpoch(current);
   if(data?.home_id!==id||!Array.isArray(data.receipts)||data.receipts.length>500)fail('INVALID_RESPONSE');
   const seen=new Set();
   return data.receipts.map(r=>{
    if(r?.home_id!==id||typeof r.receipt_id!=='string'||!UUID.test(r.receipt_id)||seen.has(r.receipt_id.toLowerCase())||typeof r.folio!=='string'||!r.folio.trim()||r.folio.length>120||r.availability!=='unchecked')fail('INVALID_RESPONSE');
    seen.add(r.receipt_id.toLowerCase());
    const receipt={id:r.receipt_id,folio:r.folio};
    if(r.issued_on!=null){
     if(typeof r.issued_on!=='string'||!/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(r.issued_on)||
        !Number.isFinite(Date.parse(r.issued_on))||new Date(r.issued_on).toISOString().slice(0,10)!==r.issued_on)fail('INVALID_RESPONSE');
     receipt.date=r.issued_on;
    }else if(r.issued_at!=null){
     if(typeof r.issued_at!=='string'||!/(?:Z|[+-][0-9]{2}:[0-9]{2})$/.test(r.issued_at)||!Number.isFinite(Date.parse(r.issued_at)))fail('INVALID_RESPONSE');
     const fields=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Monterrey',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(r.issued_at));
     receipt.date=['year','month','day'].map(k=>fields.find(f=>f.type===k).value).join('-');
    }
    return receipt;
   }).sort((a,b)=>(b.date||'').localeCompare(a.date||'')||a.folio.localeCompare(b.folio,'es-MX',{numeric:true}));
  },
  async downloadReceipt(receiptId){
   const id=requireSelected(),current=epoch;
   if(typeof receiptId!=='string'||!UUID.test(receiptId))fail('RECEIPT_UNAVAILABLE');
   const limit=20*1024*1024;
   let response;
   try{response=await request('/v1/resident/homes/'+id+'/receipts/'+receiptId+'/pdf',{method:'GET',headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(30000)})}
   catch{checkEpoch(current);fail('TEMPORARILY_UNAVAILABLE')}
   checkEpoch(current);
   if(response.status===401){clear();fail('AUTH_REQUIRED')}
   if(response.status===404)return receiptNotFound(response,current,id);
   if(response.status!==200)fail('RECEIPT_UNAVAILABLE');
   const length=response.headers.get('content-length'),type=response.headers.get('content-type');
   if(type?.split(';')[0].trim().toLowerCase()!=='application/pdf'||length===null||!/^\d+$/.test(length)||Number(length)<5||Number(length)>limit||!response.body?.getReader){await response.body?.cancel().catch(()=>{});fail('INVALID_PDF')}
   const size=Number(length),out=new Uint8Array(size),reader=response.body.getReader();let offset=0,complete=false;
   try{
    for(;;){const {done,value}=await reader.read();checkEpoch(current);if(done){complete=true;break}
     if(!(value instanceof Uint8Array)||value.length>size-offset)fail('INVALID_PDF');out.set(value,offset);offset+=value.length;
    }
    if(offset!==size||new TextDecoder().decode(out.subarray(0,5))!=='%PDF-')fail('INVALID_PDF');
    checkEpoch(current);return out;
   }finally{if(!complete)try{await reader.cancel()}catch{}reader.releaseLock()}
  },
  async signOut(){
   clear();
   if(!signingOut){
    // Wait for the provider to finish creating any in-flight session before
    // revoking it; otherwise a late login can survive an earlier sign-out.
    signingOut=(async()=>{
     if(pendingLogin)try{await pendingLogin}catch{}
     try{const r=await auth.signOut({scope:'local'});if(r?.error)fail('SIGNOUT_REMOTE_FAILED')}
     catch{fail('SIGNOUT_REMOTE_FAILED')}
    })();
   }
   try{await signingOut;return state()}finally{signingOut=null}
  }
 });
}
