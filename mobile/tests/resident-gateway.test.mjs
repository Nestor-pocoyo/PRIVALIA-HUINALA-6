import test from 'node:test';
import assert from 'node:assert/strict';
import {createResidentGateway} from '../backend/resident-gateway.mjs';
const A='10000000-0000-4000-8000-000000000001',B='10000000-0000-4000-8000-000000000002',U='20000000-0000-4000-8000-000000000001';
const token='synthetic.header.signature';
const config={projectUrl:'https://synthetic.supabase.co',publishableKey:'sb_publishable_synthetic12345'};
const user={id:U,role:'authenticated',is_anonymous:false,email:'synthetic@example.invalid'};
const row={home_id:A,data_status:'recorded',charge_count:1,payment_count:1,charges_cents:34000,confirmed_payments_cents:10000,void_payments_cents:0,applied_cents:8000,historical_coverage_cents:20000,unapplied_cents:2000,outstanding_cents:6000};
function mock(responses){
 const calls=[];
 const gateway=createResidentGateway({...config,fetchImpl:async(url,opts)=>{
  calls.push({url,opts});
  assert.ok(responses.length,'unexpected request');
  const r=responses.shift();
  return {status:r.status??200,ok:(r.status??200)===200,json:async()=>r.body};
 }});
 return {gateway,calls};
}
test('verified user token forwarded to RLS read, no administrative key',async()=>{
 const {gateway,calls}=mock([{body:user},{body:[{...row,private_note:'not returned'}]}]);
 assert.deepEqual(await gateway.getBalance(token,A),row);
 assert.equal(calls.length,2);
 assert.equal(calls[0].url,config.projectUrl+'/auth/v1/user');
 assert.ok(calls[1].url.includes('home_id=eq.'+A));
 for(const {opts} of calls){assert.equal(opts.headers.Authorization,'Bearer '+token);assert.equal(opts.headers.apikey,config.publishableKey);assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');assert.equal(opts.cache,'no-store')}
 assert.equal(calls[1].opts.headers['Accept-Profile'],'sector6');
});
test('expired or invalid session stops before financial request',async()=>{
 const {gateway,calls}=mock([{status:401,body:{}}]);
 await assert.rejects(gateway.getBalance(token,A),{message:'ACCESS_DENIED'});
 assert.equal(calls.length,1);
});
test('anonymous users not treated as residents',async()=>{
 const {gateway,calls}=mock([{body:{...user,is_anonymous:true}}]);
 await assert.rejects(gateway.listHomes(token),{message:'ACCESS_DENIED'});
 assert.equal(calls.length,1);
});
test('no membership, missing home or mismatched response fails closed',async()=>{
 for(const rows of [[],[{...row,home_id:B}],[row,row]]){
  const {gateway}=mock([{body:user},{body:rows}]);
  await assert.rejects(gateway.getBalance(token,A));
 }
});
test('unavailable backend and malformed balances do not fall back to demo',async()=>{
 for(const r of [{status:503,body:{}},{body:[{...row,outstanding_cents:0}]},{body:[{...row,charges_cents:'34000'}]}]){
  const {gateway}=mock([{body:user},r]);
  await assert.rejects(gateway.getBalance(token,A));
 }
});
test('empty homes returns empty list, not a fabricated property',async()=>{
 const {gateway}=mock([{body:user},{body:[]}]);
 assert.deepEqual(await gateway.listHomes(token),[]);
});
test('home list projects only permitted metadata',async()=>{
 const {gateway}=mock([{body:user},{body:[{id:A,street:'Synthetic',house_number:'DEMO',private_note:'ignore'}]}]);
 assert.deepEqual(await gateway.listHomes(token),[{id:A,street:'Synthetic',house_number:'DEMO'}]);
});
test('reject malformed bearer, home injection, secret key and arbitrary origin',async()=>{
 const {gateway,calls}=mock([]);
 await assert.rejects(gateway.getBalance('not-a-token',A),{message:'AUTH_REQUIRED'});
 await assert.rejects(gateway.getBalance(token,A+'?select=*'),{message:'INVALID_HOME'});
 assert.equal(calls.length,0);
 for(const change of [{projectUrl:'https://synthetic.supabase.co.evil.invalid'},{projectUrl:'http://synthetic.supabase.co'},{publishableKey:'sb_secret_synthetic12345'},{publishableKey:token}]){
  assert.throws(()=>createResidentGateway({...config,...change}),{message:'INVALID_CONFIG'});
 }
});
