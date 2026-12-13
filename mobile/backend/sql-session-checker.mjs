// Server-side only. db must use a least-privilege, TLS-verified, bounded pool.
// The boolean query detects sign-out and not_after, not all Supabase session policies.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SQL='select sector6_session_private.session_exists($1::uuid,$2::uuid) as active';
export function createSqlSessionChecker({db,policy,maxWaitMs=2000}={}){
 // The operator must separately verify the deployed Auth configuration. A row in
 // auth.sessions alone does not enforce inactivity, timebox or single-session policies.
 if(typeof db?.query!=='function'||policy!=='confirmed-no-extra-session-policies'||!Number.isSafeInteger(maxWaitMs)||maxWaitMs<100||maxWaitMs>5000)throw Error('INVALID_CONFIG');
 return async function checkSession({userId,sessionId}={}){
  if(typeof userId!=='string'||!UUID.test(userId)||typeof sessionId!=='string'||!UUID.test(sessionId))throw Error('INVALID_SESSION');
  let timer;
  try{
   const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('SESSION_CHECK_UNAVAILABLE')),maxWaitMs);timer.unref?.()});
   const result=await Promise.race([db.query(SQL,[userId,sessionId]),timeout]);
   if(!Array.isArray(result?.rows)||result.rows.length!==1||typeof result.rows[0]?.active!=='boolean')throw Error('SESSION_CHECK_UNAVAILABLE');
   return result.rows[0].active;
  }catch{throw Error('SESSION_CHECK_UNAVAILABLE')}
  finally{clearTimeout(timer)}
 };
}
