// Explicit server composition. No listener, credentials, or hosted defaults.
// The operator must separately verify the real Auth session policy and deployment.
import {createTlsPoolConfig} from './tls-pool-config.mjs';
import {createReadOnlyPool} from './readonly-pool.mjs';
import {createSqlSessionChecker} from './sql-session-checker.mjs';
import {createPilotReadService} from './pilot-read-service.mjs';

const AUDIT=`with objects as (select
 (select c.oid from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='auth' and c.relname='sessions') as sessions,
 (select c.oid from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='dwellings') as dwellings,
 (select c.oid from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='payment_records') as payments
) select
 current_setting('transaction_read_only')='on' as readonly,
 not (r.rolsuper or r.rolbypassrls or r.rolcreaterole or r.rolcreatedb or r.rolreplication) as limited,
 pg_catalog.pg_has_role(current_user,'sector6_pilot_server','USAGE') as pilot_role,
 not pg_catalog.has_any_column_privilege(current_user,o.sessions,'SELECT') as sessions_private,
 not pg_catalog.has_any_column_privilege(current_user,o.dwellings,'SELECT,INSERT,UPDATE,REFERENCES')
  and not pg_catalog.has_table_privilege(current_user,o.dwellings,'DELETE,TRUNCATE,TRIGGER') as dwellings_private,
 not pg_catalog.has_any_column_privilege(current_user,o.payments,'SELECT,INSERT,UPDATE,REFERENCES')
  and not pg_catalog.has_table_privilege(current_user,o.payments,'DELETE,TRUNCATE,TRIGGER') as payments_private,
 not exists(select 1 from pg_catalog.pg_roles m
  where pg_catalog.pg_has_role(current_user,m.oid,'MEMBER') and (
   m.rolsuper or m.rolbypassrls or m.rolcreaterole or m.rolcreatedb or m.rolreplication
   or pg_catalog.has_any_column_privilege(m.oid,o.sessions,'SELECT')
   or pg_catalog.has_any_column_privilege(m.oid,o.dwellings,'SELECT,INSERT,UPDATE,REFERENCES')
   or pg_catalog.has_table_privilege(m.oid,o.dwellings,'DELETE,TRUNCATE,TRIGGER')
   or pg_catalog.has_any_column_privilege(m.oid,o.payments,'SELECT,INSERT,UPDATE,REFERENCES')
   or pg_catalog.has_table_privilege(m.oid,o.payments,'DELETE,TRUNCATE,TRIGGER')
  )) as no_escalation,
 pg_catalog.has_schema_privilege(current_user,'sector6_pilot_private','USAGE')
  and pg_catalog.has_schema_privilege(current_user,'sector6_session_private','USAGE') as private_schemas,
 pg_catalog.has_function_privilege(current_user,'sector6_pilot_private.list_homes(uuid)','EXECUTE')
  and pg_catalog.has_function_privilege(current_user,'sector6_pilot_private.read_publication(uuid,uuid)','EXECUTE')
  and pg_catalog.has_function_privilege(current_user,'sector6_session_private.session_exists(uuid,uuid)','EXECUTE') as functions_allowed
 from pg_catalog.pg_roles r cross join objects o where r.rolname=current_user`;
const FIELDS=['readonly','limited','pilot_role','sessions_private','dwellings_private','payments_private','no_escalation','private_schemas','functions_allowed'];

export async function createPilotRuntime({Pool,dbConfig,policy,projectUrl,publishableKey,allowedOrigin,allowedOrigins,fetchImpl=globalThis.fetch,startupTimeoutMs=5000,maxHomes=1,monthlyLedger,readPrograms,receiptStorage}={}){
 if(![1,2].includes(maxHomes)||typeof Pool!=='function'||policy!=='confirmed-no-extra-session-policies'||!Number.isSafeInteger(startupTimeoutMs)||startupTimeoutMs<100||startupTimeoutMs>10000)throw Error('INVALID_CONFIG');
 const config=createTlsPoolConfig(dbConfig);let pool,client,timer,expired=false,discard=false;
 try{
  pool=new Pool(config);
  if(typeof pool?.connect!=='function'||typeof pool?.end!=='function')throw Error();
  const db=createReadOnlyPool({pool});
  const checkSession=createSqlSessionChecker({db,policy});
  const handler=createPilotReadService({projectUrl,publishableKey,db,checkSession,allowedOrigin,allowedOrigins,fetchImpl,maxHomes,monthlyLedger,readPrograms,receiptStorage});
  const acquiring=Promise.resolve().then(()=>pool.connect());
  acquiring.then(late=>{if(expired)try{late.release(true)}catch{}},()=>{});
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{expired=true;reject(Error())},startupTimeoutMs);timer.unref?.()});
  client=await Promise.race([acquiring,deadline]);
  if(typeof client?.query!=='function'||typeof client?.release!=='function')throw Error();
  const result=await Promise.race([client.query(AUDIT),deadline]);
  if(!Array.isArray(result?.rows)||result.rows.length!==1||FIELDS.some(k=>result.rows[0]?.[k]!==true))throw Error();
  clearTimeout(timer);client.release();client=null;
  let closed=false,closing;
  return Object.freeze({
   handle(req,res){if(closed){res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end('{"error":"TEMPORARILY_UNAVAILABLE"}');return}return handler(req,res)},
   close(){
    if(!closing){closed=true;closing=Promise.resolve().then(()=>pool.end())}
    return closing;
   }
  });
 }catch{
  discard=true;clearTimeout(timer);
  if(client&&typeof client.release==='function')try{client.release(discard)}catch{}
  if(pool&&typeof pool.end==='function'){
   let cleanupTimer;
   try{await Promise.race([Promise.resolve().then(()=>pool.end()),new Promise(resolve=>{cleanupTimer=setTimeout(resolve,1000)})])}catch{}finally{clearTimeout(cleanupTimer)}
  }
  throw Error('PILOT_STARTUP_DENIED');
 }
}
