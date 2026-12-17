import test from 'node:test';
import assert from 'node:assert/strict';
import {createPilotRuntime} from '../backend/pilot-runtime.mjs';
const dbConfig={host:'db.example.invalid',user:'pilot',password:'synthetic',database:'synthetic',ca:'-----BEGIN CERTIFICATE-----\nsynthetic\n-----END CERTIFICATE-----'};
const auth={policy:'confirmed-no-extra-session-policies',projectUrl:'https://localci.supabase.co',publishableKey:'sb_publishable_synthetic123'};
const safe={readonly:true,limited:true,pilot_role:true,sessions_private:true,dwellings_private:true,payments_private:true,no_escalation:true,private_schemas:true,functions_allowed:true};
function fixture(row=safe){
 const calls=[],released=[];let ended=0,config;
 class Pool{constructor(c){config=c}async connect(){return {async query(sql){calls.push(sql);return {rows:[row]}},release(discard){released.push(discard)}}}async end(){ended++}}
 return {Pool,calls,released,get config(){return config},get ended(){return ended}};
}
test('starts only with verified TLS, read-only login and narrow database privileges',async()=>{
 const f=fixture(),runtime=await createPilotRuntime({Pool:f.Pool,dbConfig,...auth});
 assert.equal(f.config.ssl.rejectUnauthorized,true);assert.equal(f.config.ssl.minVersion,'TLSv1.2');assert.equal(f.config.options,'-c default_transaction_read_only=on');
 assert.equal(f.calls.length,1);assert.deepEqual(f.released,[undefined]);assert.equal(f.ended,0);
 await runtime.close();assert.equal(f.ended,1);
 let status,body;runtime.handle({}, {writeHead(s){status=s},end(v){body=v}});
 assert.equal(status,503);assert.deepEqual(JSON.parse(body),{error:'TEMPORARILY_UNAVAILABLE'});
});
test('denies every excessive or missing privilege and hides database details',async()=>{
 for(const field of Object.keys(safe)){
  const f=fixture({...safe,[field]:false});
  await assert.rejects(createPilotRuntime({Pool:f.Pool,dbConfig,...auth}),{message:'PILOT_STARTUP_DENIED'});
  assert.deepEqual(f.released,[true]);assert.equal(f.ended,1);
 }
 const f=fixture({...safe,limited:'true'});await assert.rejects(createPilotRuntime({Pool:f.Pool,dbConfig,...auth}),/PILOT_STARTUP_DENIED/);
});
test('unknown Auth policy is rejected before a pool is created',async()=>{
 let made=0;class Pool{constructor(){made++}}
 await assert.rejects(createPilotRuntime({Pool,dbConfig,...auth,policy:'unknown'}),/INVALID_CONFIG/);assert.equal(made,0);
});
test('runtime passes only explicitly configured native origins to its HTTP handler',async()=>{
 const f=fixture(),runtime=await createPilotRuntime({Pool:f.Pool,dbConfig,...auth,allowedOrigins:['capacitor://localhost','https://localhost']});
 try{
  for(const [origin,expected] of [['capacitor://localhost',204],['https://localhost',204],['https://other.invalid',403]]){
   let status,headers;await runtime.handle({method:'OPTIONS',url:'/v1/resident/homes',headers:{origin}},{writeHead(s,h){status=s;headers=h},end(){}});
   assert.equal(status,expected);assert.equal(headers['Access-Control-Allow-Origin'],expected===204?origin:undefined);
  }
 }finally{await runtime.close()}
});
test('a stalled audit destroys its connection and fails closed',async()=>{
 let released,ended=0;class Pool{async connect(){return {query:()=>new Promise(()=>{}),release(v){released=v}}}async end(){ended++}}
 const keepAlive=setTimeout(()=>{},500);
 try{await assert.rejects(createPilotRuntime({Pool,dbConfig,...auth,startupTimeoutMs:100}),{message:'PILOT_STARTUP_DENIED'})}finally{clearTimeout(keepAlive)}
 assert.equal(released,true);assert.equal(ended,1);
});
test('a connection arriving after the startup deadline is destroyed',async()=>{
 const gate=Promise.withResolvers();let released,ended=0;
 class Pool{connect(){return gate.promise}async end(){ended++}}
 const keepAlive=setTimeout(()=>{},500);
 try{await assert.rejects(createPilotRuntime({Pool,dbConfig,...auth,startupTimeoutMs:100}),{message:'PILOT_STARTUP_DENIED'})}finally{clearTimeout(keepAlive)}
 gate.resolve({release(discard){released=discard}});await new Promise(resolve=>setImmediate(resolve));
 assert.equal(released,true);assert.equal(ended,1);
});
test('concurrent closes all wait for the same pool shutdown',async()=>{
 const gate=Promise.withResolvers();let ends=0,finished=false;
 class Pool{async connect(){return {async query(){return {rows:[safe]}},release(){}}}end(){ends++;return gate.promise}}
 const runtime=await createPilotRuntime({Pool,dbConfig,...auth});
 const first=runtime.close(),second=runtime.close().then(()=>{finished=true});
 await new Promise(resolve=>setImmediate(resolve));assert.equal(ends,1);assert.equal(finished,false);
 gate.resolve();await Promise.all([first,second]);assert.equal(finished,true);
});

test('runtime accepts explicit dual scope only within the two-home cap',async()=>{
 for(const maxHomes of [0,3,'2',null]){
  const f=fixture();
  await assert.rejects(createPilotRuntime({Pool:f.Pool,dbConfig,...auth,maxHomes}),/INVALID_CONFIG/);
  assert.equal(f.config,undefined);
 }
 const f=fixture();
 const runtime=await createPilotRuntime({Pool:f.Pool,dbConfig,...auth,maxHomes:2});
 await runtime.close();assert.equal(f.ended,1);
});
