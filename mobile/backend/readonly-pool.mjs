// Private server only. A configured pool must verify TLS and enforce socket limits.
// No connection string, credential, host, or listener is provided here.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED=new Map([
 ['select sector6_pilot_private.list_homes($1::uuid) as homes',1],
 ['select sector6_pilot_private.read_publication($1::uuid,$2::uuid) as publication',2],
 ['select sector6_session_private.session_exists($1::uuid,$2::uuid) as active',2]
]);
export function createReadOnlyPool({pool,acquireTimeoutMs=2000,statementTimeoutMs=2000,operationTimeoutMs=5000}={}){
 if(typeof pool?.connect!=='function'||![acquireTimeoutMs,statementTimeoutMs,operationTimeoutMs].every(n=>Number.isSafeInteger(n)&&n>=50&&n<=10000)||statementTimeoutMs>operationTimeoutMs)throw Error('INVALID_CONFIG');
 return Object.freeze({async query(sql,args){
  const count=ALLOWED.get(sql);
  if(!count||!Array.isArray(args)||args.length!==count||args.some(x=>typeof x!=='string'||!UUID.test(x)))throw Error('INVALID_QUERY');
  let client,timer,expired=false,began=false,discard=false,timedOut=false;
  async function boundedQuery(statement,parameters){
   let deadline;
   try{
    const timeout=new Promise((_,reject)=>{deadline=setTimeout(()=>{timedOut=true;reject(Error('DB_UNAVAILABLE'))},operationTimeoutMs);deadline.unref?.()});
    return await Promise.race([Promise.resolve().then(()=>client.query(statement,parameters)),timeout]);
   }finally{clearTimeout(deadline)}
  }
  try{
   const acquiring=Promise.resolve().then(()=>pool.connect());
   acquiring.then(late=>{if(expired)try{late.release(true)}catch{}},()=>{});
   const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{expired=true;reject(Error('DB_UNAVAILABLE'))},acquireTimeoutMs);timer.unref?.()});
   client=await Promise.race([acquiring,timeout]);clearTimeout(timer);timer=null;
   if(typeof client?.query!=='function'||typeof client?.release!=='function')throw Error('DB_UNAVAILABLE');
   await boundedQuery('begin read only');began=true;
   await boundedQuery("select pg_catalog.set_config('statement_timeout',$1,true)",[String(statementTimeoutMs)+'ms']);
   const result=await boundedQuery(sql,args);
   await boundedQuery('commit');began=false;
   if(!Array.isArray(result?.rows))throw Error('DB_UNAVAILABLE');
   return result;
  }catch{
   if(timedOut)discard=true;
   else if(began){try{await boundedQuery('rollback')}catch{discard=true}}
   else if(client)discard=true;
   throw Error('DB_UNAVAILABLE');
  }finally{clearTimeout(timer);if(client&&typeof client.release==='function')try{client.release(discard)}catch{}}
 }});
}
