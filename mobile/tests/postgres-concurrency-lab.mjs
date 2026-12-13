// Disposable local PostgreSQL ONLY. PG* variables must target a synthetic cluster.
// Requires the pilot and session laboratory SQL already loaded by the SQL suite.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';
const run=promisify(execFile),psql=process.env.PSQL_BIN;
if(!psql||!['127.0.0.1','localhost','::1'].includes(process.env.PGHOST)||!process.env.PGPORT||process.env.PGDATABASE!=='sector6_synthetic_test'||process.env.S6_SYNTHETIC_LAB!=='I_CONFIRM_DISPOSABLE_DATABASE')throw Error('LOCAL_SYNTHETIC_POSTGRES_REQUIRED');
async function query(sql,app='s6-test'){
 const {stdout}=await run(psql,['-X','-q','-A','-t','-v','ON_ERROR_STOP=1','-c',sql],{env:{...process.env,PGAPPNAME:app},timeout:10000,maxBuffer:1024*1024});return stdout.trim();
}
const u='00000000-0000-4000-8000-000000000881',h='10000000-0000-4000-8000-000000000881';
await query(`insert into auth.users(id) values ('${u}'); insert into sector6.homes(id,street,house_number) values ('${h}','Synthetic','1'); insert into sector6.memberships values ('${h}','${u}',true); insert into sector6_pilot_private.pilot_home(home_id) values ('${h}'); insert into sector6_pilot_private.scope(home_id,user_id) values ('${h}','${u}');`);
try{
 const concurrent=Array.from({length:12},()=>query(`set role sector6_pilot_server; select pg_sleep(3); select jsonb_array_length(sector6_pilot_private.list_homes('${u}'));`,'s6-concurrency-test'));
 let peak=0;
 for(let i=0;i<25;i++){
  peak=Math.max(peak,Number(await query("select count(*) from pg_stat_activity where application_name='s6-concurrency-test' and wait_event='PgSleep';")));
  if(peak===12)break;
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 const results=await Promise.all(concurrent);
 assert.equal(peak,12,'all 12 independent connections must overlap');
 assert.deepEqual(results,Array(12).fill('1'));
 const pending=query(`set role sector6_pilot_server; begin; select jsonb_array_length(sector6_pilot_private.list_homes('${u}')); select pg_sleep(2); select jsonb_array_length(sector6_pilot_private.list_homes('${u}')); commit;`,'s6-revocation-test');
 let active=false;
 for(let i=0;i<30;i++){
  if(await query("select count(*) from pg_stat_activity where application_name='s6-revocation-test' and wait_event='PgSleep';")==='1'){active=true;break}
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 assert.equal(active,true,'reader did not enter its active transaction');
 await query(`update sector6.memberships set active=false where home_id='${h}' and user_id='${u}';`);
 const parts=(await pending).split(/\s+/).filter(Boolean);
 assert.deepEqual(parts,['1','0']);
 let canceled=false;
 try{await query("set statement_timeout='100ms'; select pg_sleep(2);")}catch(e){canceled=/statement timeout/i.test(e.stderr??'')}
 assert.equal(canceled,true,'PostgreSQL must cancel an overlong statement');
 console.log('PASS 12 real concurrent PostgreSQL clients, committed membership revocation, statement timeout');
}finally{
 await query(`delete from sector6_pilot_private.scope where home_id='${h}'; delete from sector6_pilot_private.pilot_home where home_id='${h}'; delete from sector6.memberships where home_id='${h}'; delete from sector6.homes where id='${h}'; delete from auth.users where id='${u}';`);
}
