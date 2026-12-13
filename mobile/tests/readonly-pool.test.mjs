import test from 'node:test';
import assert from 'node:assert/strict';
import {createReadOnlyPool} from '../backend/readonly-pool.mjs';
const U='00000000-0000-4000-8000-000000000801',S='10000000-0000-4000-8000-000000000801';
const sql='select sector6_session_private.session_exists($1::uuid,$2::uuid) as active';
function fixture({failAt,rollbackFails=false}={}){
 const calls=[],released=[];
 const pool={async connect(){return {async query(statement,args){calls.push([statement,args]);
  if(statement===failAt||rollbackFails&&statement==='rollback')throw Error('private database detail');
  if(statement===sql)return {rows:[{active:true}]};return {rows:[]}},release(discard){released.push(discard)}}}};
 return {pool,calls,released};
}
test('only fixed queries and UUID parameters enter a read-only, bounded transaction',async()=>{
 const f=fixture(),db=createReadOnlyPool({pool:f.pool});
 assert.deepEqual(await db.query(sql,[U,S]),{rows:[{active:true}]});
 assert.deepEqual(f.calls.map(x=>x[0]),['begin read only',"select pg_catalog.set_config('statement_timeout',$1,true)",sql,'commit']);
 assert.deepEqual(f.calls[1][1],['2000ms']);assert.deepEqual(f.released,[false]);
});
test('unapproved statements and malformed identities never acquire a connection',async()=>{
 let connections=0;const db=createReadOnlyPool({pool:{async connect(){connections++;throw Error('must not connect')}}});
 await assert.rejects(db.query('select 1',[]),/INVALID_QUERY/);
 await assert.rejects(db.query(sql,[U,'bad']),/INVALID_QUERY/);assert.equal(connections,0);
});
test('errors roll back and broken connections are discarded without exposing details',async()=>{
 const f=fixture({failAt:sql});await assert.rejects(createReadOnlyPool({pool:f.pool}).query(sql,[U,S]),{message:'DB_UNAVAILABLE'});
 assert.equal(f.calls.at(-1)[0],'rollback');assert.deepEqual(f.released,[false]);
 const broken=fixture({failAt:sql,rollbackFails:true});await assert.rejects(createReadOnlyPool({pool:broken.pool}).query(sql,[U,S]),/DB_UNAVAILABLE/);
 assert.deepEqual(broken.released,[true]);
});
test('late connections are discarded after acquisition timeout',async()=>{
 let release,discarded;const pending=new Promise(resolve=>{release=resolve});
 const db=createReadOnlyPool({pool:{connect(){return pending}},acquireTimeoutMs:50});
 const keepAlive=setTimeout(()=>{},200);
 try{await assert.rejects(db.query(sql,[U,S]),/DB_UNAVAILABLE/)}finally{clearTimeout(keepAlive)}
 release({release(value){discarded=value},query(){}});await new Promise(resolve=>setImmediate(resolve));assert.equal(discarded,true);
});
test('a stalled operation or rollback is bounded and the connection is destroyed',async()=>{
 for(const stalled of ['begin read only',sql,'rollback']){
  const calls=[],released=[];
  const pool={async connect(){return {query(statement){calls.push(statement);
   if(statement===stalled)return new Promise(()=>{});
   if(stalled==='rollback'&&statement===sql)throw Error('private');
   return Promise.resolve({rows:[]})},release(discard){released.push(discard)}}}};
  const db=createReadOnlyPool({pool,statementTimeoutMs:50,operationTimeoutMs:50});
  const keepAlive=setTimeout(()=>{},300);
  try{await assert.rejects(db.query(sql,[U,S]),{message:'DB_UNAVAILABLE'})}finally{clearTimeout(keepAlive)}
  assert.deepEqual(released,[true]);
  if(stalled!=='rollback')assert.equal(calls.includes('rollback'),false);
 }
});
test('operation timeout cannot be shorter than PostgreSQL statement timeout',()=>{
 assert.throws(()=>createReadOnlyPool({pool:{connect(){}},statementTimeoutMs:100,operationTimeoutMs:50}),/INVALID_CONFIG/);
});
