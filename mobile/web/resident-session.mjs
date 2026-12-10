// Browser/native-webview session controller for the future private transport.
// Inject the configured Auth SDK and the API transport. Do not use demo records as fallback.
// Token stays in memory; SDK MUST be configured with persistSession:false, autoRefreshToken:false.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JWT=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const fail=code=>{throw Error(code)};
export function createResidentSession({auth,request,now=()=>Date.now()}={}){
 if(typeof auth?.signInWithPassword!=='function'||typeof auth?.signOut!=='function'||typeof request!=='function')fail('INVALID_CONFIG');
 let token=null,expiresAt=0,homes=[],selected=null,publication=null,epoch=0;
 function clear(){epoch++;token=null;expiresAt=0;homes=[];selected=null;publication=null}
 function state(){if(token&&now()>=expiresAt)clear();return {status:token?'authenticated':'signed_out',homes:homes.map(h=>({...h})),selected,publication:publication?structuredClone(publication):null}}
 function requireSession(){
  if(!token||now()>=expiresAt){clear();fail('AUTH_REQUIRED')}
 }
 function checkEpoch(expected){if(expected!==epoch)fail('SESSION_CHANGED');requireSession()}
 async function get(path,expected){
  requireSession();
  let response;
  try{response=await request(path,{method:'GET',headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error'})}
  catch{checkEpoch(expected);publication=null;fail('TEMPORARILY_UNAVAILABLE')}
  checkEpoch(expected);
  if(response.status===401){clear();fail('AUTH_REQUIRED')}
  if(!response.ok){publication=null;fail(response.status===404?'HOME_UNAVAILABLE':'TEMPORARILY_UNAVAILABLE')}
  let data;try{data=await response.json()}catch{checkEpoch(expected);publication=null;fail('INVALID_RESPONSE')}
  checkEpoch(expected);return data;
 }
 return Object.freeze({
  state,
  async signIn(email,password){
   clear();const current=epoch;
   if(typeof email!=='string'||email.length>254||!email.includes('@')||typeof password!=='string'||!password||password.length>1024)fail('INVALID_CREDENTIALS');
   try{
    const {data,error}=await auth.signInWithPassword({email,password});
    if(current!==epoch)fail('SESSION_CHANGED');
    const s=data?.session;
    if(error||typeof s?.access_token!=='string'||s.access_token.length>8192||!JWT.test(s.access_token)||!Number.isSafeInteger(s.expires_at)||s.expires_at*1000<=now())fail('AUTH_REQUIRED');
    token=s.access_token;expiresAt=s.expires_at*1000;
    const payload=await get('/v1/resident/homes',current);
    if(!Array.isArray(payload?.homes)||payload.homes.length>100)fail('INVALID_RESPONSE');
    const seen=new Set();
    homes=payload.homes.map(h=>{
     if(!h||typeof h.id!=='string'||!UUID.test(h.id)||seen.has(h.id)||typeof h.street!=='string'||typeof h.house_number!=='string')fail('INVALID_RESPONSE');
     seen.add(h.id);return {id:h.id,street:h.street,house_number:h.house_number};
    });
    return state();
   }catch(e){if(epoch===current)clear();throw e}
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
   }catch(e){if(epoch===current){publication=null;selected=null}throw e}
  },
  async signOut(){
   clear();
   // Always clear local data, even if provider sign-out fails.
   try{const r=await auth.signOut({scope:'local'});if(r?.error)fail('SIGNOUT_REMOTE_FAILED')}
   catch{fail('SIGNOUT_REMOTE_FAILED')}
   return state();
  }
 });
}
