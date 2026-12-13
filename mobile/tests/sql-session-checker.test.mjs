import test from 'node:test';
import assert from 'node:assert/strict';
import {createSqlSessionChecker} from '../backend/sql-session-checker.mjs';
const U='00000000-0000-4000-8000-000000000401',S='10000000-0000-4000-8000-000000000401';
const policy='confirmed-no-extra-session-policies';
test('checker uses only a fixed parameterized query and returns a strict boolean',async()=>{
 const seen=[];const check=createSqlSessionChecker({policy,db:{async query(sql,args){seen.push([sql,args]);return {rows:[{active:true}]}}}});
 assert.equal(await check({userId:U,sessionId:S}),true);
 assert.deepEqual(seen,[["select sector6_session_private.session_exists($1::uuid,$2::uuid) as active",[U,S]]]);
});
test('unknown Auth policy and invalid identifiers fail closed',async()=>{
 assert.throws(()=>createSqlSessionChecker({db:{query(){}}}),/INVALID_CONFIG/);
 assert.throws(()=>createSqlSessionChecker({policy:'unknown',db:{query(){}}}),/INVALID_CONFIG/);
 const check=createSqlSessionChecker({policy,db:{query(){assert.fail('must not query')}}});
 await assert.rejects(check({userId:'bad',sessionId:S}),/INVALID_SESSION/);
});
test('revocation, unexpected response, query failure and timeout do not grant access',async()=>{
 const revoked=createSqlSessionChecker({policy,db:{async query(){return {rows:[{active:false}]}}}});
 assert.equal(await revoked({userId:U,sessionId:S}),false);
 for(const result of [{rows:[]},{rows:[{active:'true'}]},{rows:[{active:true},{active:true}]}]){
  const check=createSqlSessionChecker({policy,db:{async query(){return result}}});
  await assert.rejects(check({userId:U,sessionId:S}),/SESSION_CHECK_UNAVAILABLE/);
 }
 const failed=createSqlSessionChecker({policy,db:{async query(){throw Error('private provider detail')}}});
 await assert.rejects(failed({userId:U,sessionId:S}),{message:'SESSION_CHECK_UNAVAILABLE'});
 const slow=createSqlSessionChecker({policy,maxWaitMs:100,db:{query(){return new Promise(()=>{})}}});
 const keepAlive=setTimeout(()=>{},200);
 try{await assert.rejects(slow({userId:U,sessionId:S}),/SESSION_CHECK_UNAVAILABLE/)}finally{clearTimeout(keepAlive)}
});
