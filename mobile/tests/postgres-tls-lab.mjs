// LOCAL synthetic PostgreSQL and ephemeral CA only. No hosted credentials.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createTlsPoolConfig} from '../backend/tls-pool-config.mjs';
import {createReadOnlyPool} from '../backend/readonly-pool.mjs';
import {createSqlSessionChecker} from '../backend/sql-session-checker.mjs';
import {createPilotRuntime} from '../backend/pilot-runtime.mjs';
import {createServer} from 'node:http';
if(process.env.PGHOST!=='localhost'||!process.env.PG_MODULE||!process.env.PGSSLROOTCERT||!process.env.PGPORT||process.env.PGUSER!=='s6_tls_lab'||process.env.PGDATABASE!=='sector6_synthetic_test'||process.env.S6_SYNTHETIC_LAB!=='I_CONFIRM_DISPOSABLE_DATABASE')throw Error('LOCAL_SYNTHETIC_POSTGRES_REQUIRED');
const {default:pg}=await import(pathToFileURL(process.env.PG_MODULE));
const ca=await readFile(process.env.PGSSLROOTCERT,'utf8');
const config=createTlsPoolConfig({host:'localhost',port:Number(process.env.PGPORT),user:'s6_tls_lab',password:'synthetic-only',database:process.env.PGDATABASE,ca,max:2});
const pool=new pg.Pool(config);
try{
 const connection=await pool.query("select ssl, current_setting('default_transaction_read_only') as ro from pg_stat_ssl where pid=pg_backend_pid()");
 assert.deepEqual(connection.rows,[{ssl:true,ro:'on'}]);
 const db=createReadOnlyPool({pool}),check=createSqlSessionChecker({db,policy:'confirmed-no-extra-session-policies'});
 assert.equal(await check({userId:'00000000-0000-4000-8000-000000000991',sessionId:'10000000-0000-4000-8000-000000000991'}),true);
 await assert.rejects(pool.query('select * from auth.sessions'),e=>e.code==='42501');
 const jobs=Array.from({length:6},()=>pool.query('select pg_sleep(0.2)'));
 await new Promise(resolve=>setTimeout(resolve,100));assert.ok(pool.totalCount<=2);assert.ok(pool.waitingCount>0);
 await Promise.all(jobs);
 // pg overrides servername for DNS hosts; use a loopback IP only in this
 // negative test so that the deliberately incorrect SNI reaches TLS.
 const wrong=new pg.Pool({...config,host:'127.0.0.1',ssl:{...config.ssl,servername:'wrong.invalid'}});
 try{await assert.rejects(wrong.query('select 1'),e=>e.code==='ERR_TLS_CERT_ALTNAME_INVALID')}finally{await wrong.end()}
 const dbConfig={host:'localhost',port:Number(process.env.PGPORT),user:'s6_tls_lab',password:'synthetic-only',database:process.env.PGDATABASE,ca,max:2};
 const serviceConfig={Pool:pg.Pool,dbConfig,policy:'confirmed-no-extra-session-policies',projectUrl:'https://localci.supabase.co',publishableKey:'sb_publishable_synthetic123',fetchImpl:async()=>Response.json({id:'00000000-0000-4000-8000-000000000991',role:'authenticated',is_anonymous:false})};
 await assert.rejects(createPilotRuntime({...serviceConfig,dbConfig:{...dbConfig,user:'s6lab'}}),/PILOT_STARTUP_DENIED/);
 // A NOINHERIT grant can still permit SET ROLE; reject it even when ordinary
 // queries under the login cannot directly read the protected tables.
 const admin=new pg.Pool({...config,user:'s6lab',options:'-c default_transaction_read_only=off',max:1});let roleCreated=false;
 try{
  await admin.query('create role s6_hidden_lab login inherit; grant sector6_pilot_server to s6_hidden_lab; grant sector6_pilot_owner to s6_hidden_lab with inherit false');roleCreated=true;
  await assert.rejects(createPilotRuntime({...serviceConfig,dbConfig:{...dbConfig,user:'s6_hidden_lab'}}),/PILOT_STARTUP_DENIED/);
 }finally{
  if(roleCreated)await admin.query('revoke sector6_pilot_owner from s6_hidden_lab; revoke sector6_pilot_server from s6_hidden_lab; drop role s6_hidden_lab');
  await admin.end();
 }
 const runtime=await createPilotRuntime(serviceConfig),server=createServer(runtime.handle);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
  const token=enc({alg:'HS256'})+'.'+enc({sub:'00000000-0000-4000-8000-000000000991',session_id:'10000000-0000-4000-8000-000000000991',role:'authenticated',exp:Math.floor(Date.now()/1000)+600})+'.synthetic';
  const response=await fetch('http://127.0.0.1:'+server.address().port+'/v1/resident/homes',{headers:{Authorization:'Bearer '+token}});
  assert.equal(response.status,200);assert.deepEqual(await response.json(),{homes:[]});
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await runtime.close()}
 console.log('PASS TLS verified, hostname mismatch denied, restricted role, bounded real pool, session check');
}finally{await pool.end()}
