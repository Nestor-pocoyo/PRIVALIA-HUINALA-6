import test from 'node:test';
import assert from 'node:assert/strict';
import {createMembershipAdminService} from '../backend/membership-admin-service.mjs';
const actor='00000000-0000-4000-8000-000000000001',session='00000000-0000-4000-8000-000000000002';
const input={operationId:'00000000-0000-4000-8000-000000000003',homeId:'00000000-0000-4000-8000-000000000004',userId:'00000000-0000-4000-8000-000000000005',active:true};
const token='e30.'+Buffer.from(JSON.stringify({sub:actor,session_id:session,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.sig';
function fixture({checkSession=async()=>true,query,identity=actor}={}){
 const calls=[];
 const service=createMembershipAdminService({projectUrl:'https://synthetic.supabase.co',publishableKey:'sb_publishable_synthetic1234',fetchImpl:async()=>({ok:true,json:async()=>({id:identity,role:'authenticated'})}),checkSession,db:{query:query??(async(sql,args)=>{calls.push({sql,args});return {rows:[{outcome:'activated'}]}})}});
 return {service,calls};
}
test('verified actor reaches fixed transactional SQL',async()=>{const {service,calls}=fixture();assert.deepEqual(await service.manage(token,input),{operationId:input.operationId,outcome:'activated'});assert.equal(calls.length,1);assert.deepEqual(calls[0].args,[actor,input.operationId,input.homeId,input.userId,true]);assert.equal(calls[0].sql,'select sector6.manage_membership_lab($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::boolean) as outcome')});
test('rejects actor injection and malformed input',async()=>{const {service,calls}=fixture();await assert.rejects(service.manage(token,{...input,actor}),/INVALID_MEMBERSHIP_OPERATION/);await assert.rejects(service.manage(token,{...input,active:'true'}),/INVALID_MEMBERSHIP_OPERATION/);assert.equal(calls.length,0)});
test('revoked or mismatched session does not execute SQL',async()=>{for(const opts of [{checkSession:async()=>false},{identity:input.userId}]){const {service,calls}=fixture(opts);await assert.rejects(service.manage(token,input),/ACCESS_DENIED/);assert.equal(calls.length,0)}});
test('database denies unauthorized administrator',async()=>{const {service}=fixture({query:async()=>{throw Error('MEMBERSHIP_ADMIN_DENIED')}});await assert.rejects(service.manage(token,input),/MEMBERSHIP_ADMIN_DENIED/)});
test('revocation after commit suppresses response',async()=>{let n=0;const {service,calls}=fixture({checkSession:async()=>++n===1});await assert.rejects(service.manage(token,input),/ACCESS_DENIED/);assert.equal(calls.length,1)});

for (const phase of [1, 2]) {
 test('expiry during session check '+phase+' denies membership result', async t => {
  const {exp} = JSON.parse(Buffer.from(token.split('.')[1], 'base64url'));
  t.mock.timers.enable({apis:['Date'], now:exp*1000-1});
  let checks = 0;
  const {service,calls} = fixture({checkSession:async () => {
   if (++checks === phase) t.mock.timers.tick(1);
   return true;
  }});
  await assert.rejects(service.manage(token,input), /ACCESS_DENIED/);
  assert.equal(checks,phase);
  assert.equal(calls.length,phase-1);
 });
}
