// LOCAL synthetic PostgreSQL and ephemeral CA only. No hosted credentials.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createTlsPoolConfig} from '../backend/tls-pool-config.mjs';
import {createReadOnlyPool} from '../backend/readonly-pool.mjs';
import {createSqlSessionChecker} from '../backend/sql-session-checker.mjs';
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
 console.log('PASS TLS verified, hostname mismatch denied, restricted role, bounded real pool, session check');
}finally{await pool.end()}
