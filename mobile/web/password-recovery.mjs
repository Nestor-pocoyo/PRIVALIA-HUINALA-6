// Recovery controller for an isolated Auth SDK instance. No UI or deployment.
// Subscribe immediately after constructing the SDK configured for PKCE.
// The captured recovery token is bound to both Auth requests and kept in memory.
const JWT=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail=code=>{throw Error(code)};
export function createPasswordRecovery({auth,projectUrl,publishableKey,redirectUrl,fetchImpl=globalThis.fetch,now=()=>Date.now()}={}){
 if(typeof auth?.resetPasswordForEmail!=='function'||typeof auth?.onAuthStateChange!=='function'||typeof auth?.signOut!=='function'||typeof fetchImpl!=='function')fail('INVALID_CONFIG');
 let project,redirect;
 try{
  const u=new URL(projectUrl),r=new URL(redirectUrl);
  if(u.protocol!=='https:'||!/^([a-z0-9]+)\.supabase\.co$/.test(u.hostname)||u.port||u.username||u.password||u.pathname!=='/'||u.search||u.hash)fail('INVALID_CONFIG');
  if(r.protocol!=='https:'||r.username||r.password||r.search||r.hash)fail('INVALID_CONFIG');
  project=u.origin;redirect=r.href;
 }catch{fail('INVALID_CONFIG')}
 if(typeof publishableKey!=='string'||!/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(publishableKey))fail('INVALID_CONFIG');
 let recovery=null,epoch=0,busy=false,closed=false;
 const listeners=new Set();
 function notify(){for(const fn of listeners)queueMicrotask(()=>{if(listeners.has(fn))try{fn()}catch{}})}
 function clear(){epoch++;recovery=null}
 const subscription=auth.onAuthStateChange((event,session)=>{
  if(closed)return;
  clear();
  if(event==='PASSWORD_RECOVERY'&&typeof session?.access_token==='string'&&session.access_token.length<=8192&&JWT.test(session.access_token)&&Number.isSafeInteger(session.expires_at)&&session.expires_at*1000>now())
   recovery={token:session.access_token,expiresAt:session.expires_at*1000};
  notify();
 });
 if(typeof subscription?.data?.subscription?.unsubscribe!=='function')fail('INVALID_CONFIG');
 function valid(expected){if(closed||expected!==epoch||!recovery||recovery.expiresAt<=now()){clear();fail('RECOVERY_REQUIRED')}}
 async function authRequest(method,token,payload){
  let result;
  try{result=await fetchImpl(project+'/auth/v1/user',{method,headers:{apikey:publishableKey,Authorization:'Bearer '+token,...(payload?{'Content-Type':'application/json'}:{})},...(payload?{body:JSON.stringify(payload)}:{}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)})}catch{fail('RECOVERY_UNAVAILABLE')}
  if(result.status===401||result.status===403)fail('RECOVERY_REQUIRED');
  if(!result.ok)fail('RECOVERY_UNAVAILABLE');
  let user;try{user=await result.json()}catch{fail('RECOVERY_UNAVAILABLE')}
  if(!user||typeof user.id!=='string'||!UUID.test(user.id)||user.role!=='authenticated'||user.is_anonymous===true)fail('RECOVERY_UNAVAILABLE');
  return user.id;
 }
 return Object.freeze({
  state(){if(recovery&&recovery.expiresAt<=now())clear();return {status:closed?'closed':recovery?'recovery_ready':'idle'}},
  async request(email){
   if(closed||busy)fail('RECOVERY_UNAVAILABLE');
   if(typeof email!=='string'||email.length>254||email!==email.trim()||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail('INVALID_INPUT');
   clear();notify();busy=true;
   try{const result=await auth.resetPasswordForEmail(email,{redirectTo:redirect});if(result?.error)fail('RECOVERY_UNAVAILABLE');return {accepted:true}}
   catch{fail('RECOVERY_UNAVAILABLE')}finally{busy=false}
  },
  async complete(password){
   if(closed||busy)fail('RECOVERY_UNAVAILABLE');
   if(typeof password!=='string'||password.length<8||password.length>1024)fail('INVALID_INPUT');
   const current=epoch;valid(current);const token=recovery.token;busy=true;
   try{
    const userId=await authRequest('GET',token);valid(current);
    // Bind the update to the captured token, even if another SDK account signs in.
    const updated=await authRequest('PUT',token,{password});
    if(updated!==userId)fail('RECOVERY_UNAVAILABLE');
    valid(current);
    // The recovery SDK must be a separate instance, never reused for normal login.
    // If logout fails, the update may already have succeeded: report uncertainty.
    try{const result=await auth.signOut({scope:'local'});if(result?.error)fail('RECOVERY_SIGNOUT_UNCONFIRMED')}
    catch{fail('RECOVERY_SIGNOUT_UNCONFIRMED')}
    clear();return {updated:true};
   }finally{clear();busy=false;notify()}
  },
  subscribe(fn){if(closed||typeof fn!=='function')fail('INVALID_CONFIG');listeners.add(fn);return ()=>listeners.delete(fn)},
  close(){if(!closed){clear();closed=true;subscription.data.subscription.unsubscribe();notify();listeners.clear()}}
 });
}
