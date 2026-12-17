import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {createPilotReadService} from '../backend/pilot-read-service.mjs';
import {createResidentGateway} from '../backend/resident-gateway.mjs';
import {createResidentSession} from '../web/resident-session.mjs';

const user='00000000-0000-4000-8000-000000000031',sessionId='10000000-0000-4000-8000-000000000031';
const home='20000000-0000-4000-8000-000000000031',other='20000000-0000-4000-8000-000000000032';
const receipt='30000000-0000-4000-8000-000000000031';
const pdf=Buffer.from('%PDF-1.4\n% TEST ONLY\n%%EOF');
const metadata={receipt_id:receipt,home_id:home,issued_on:'2026-12-03',issued_at:null,folio:'LAB-31'};
const manifest={receipt_id:receipt,object_key:'receipts/'+receipt+'.pdf',byte_length:pdf.length,sha256:createHash('sha256').update(pdf).digest('hex')};
const credentials={projectUrl:'https://localci.supabase.co',publishableKey:'sb_publishable_synthetic123'};
const exp=Math.floor(Date.now()/1000)+600;
const token='lab.'+Buffer.from(JSON.stringify({sub:user,role:'authenticated',session_id:sessionId,exp})).toString('base64url')+'.synthetic';

async function fixture(t,mode){
 let active=true,allowed=true,eligible=true;
 const calls=[];
 const fetchImpl=async(url,options)=>{
  const target=new URL(url);
  assert.equal(target.origin,credentials.projectUrl);
  if(target.pathname.startsWith('/storage/')){
   calls.push('storage');
   assert.equal(target.pathname,'/storage/v1/object/authenticated/sector6-test/'+manifest.object_key);
   assert.equal(options.headers.Authorization,'Bearer isolated.storage.synthetic');
   assert.equal(options.redirect,'error');
   if(mode==='revoked')allowed=false;
   if(mode==='expired')active=false;
   if(mode==='cancelled')eligible=false;
   const data=Buffer.from(pdf);
   if(mode==='changed')data[9]^=1;
   return new Response(data,{headers:{'Content-Type':'application/pdf'}});
  }
  assert.equal(options.headers.Authorization,'Bearer '+token);
  if(target.pathname==='/auth/v1/user')return Response.json({id:user,role:'authenticated',is_anonymous:false});
  if(target.pathname==='/rest/v1/homes')return Response.json([{id:home}]);
  assert.equal(target.pathname,'/rest/v1/resident_receipt_eligibility');
  assert.equal(target.searchParams.get('home_id'),'eq.'+home);
  calls.push('eligibility');
  return Response.json(eligible?[metadata]:[]);
 };
 const config={...credentials,fetchImpl,checkSession:async()=>active,
  db:{async query(sql,args){
   assert.equal(args[0],user);
   if(sql.includes('list_homes'))return {rows:[{homes:allowed?[{id:home,street:'Synthetic',house_number:'A'}]:[]}]};
   assert.equal(args[1],home);
   return {rows:[{publication:{home_id:home,published_at:'2026-12-03T00:00:00Z',payment_count:0,payments:[],monthly_status:{}}}]};
  }}};
 const receiptStorage={bucket:'sector6-test',eligibility:createResidentGateway({...credentials,fetchImpl}),
  getStorageAccessToken:async()=>'isolated.storage.synthetic',
  manifestDb:{async query(sql,params){
   assert.deepEqual(params,[receipt]);calls.push('manifest');
   return {rows:mode==='missing'?[]:[manifest]};
  }}};
 if(mode?.startsWith('program'))config.readPrograms=async({homeId,userId,publishedAt})=>{
  assert.equal(homeId,home);assert.equal(userId,user);
  if(mode==='program-revoke')allowed=false;
  return {home_id:home,published_at:publishedAt,requests:[{home_id:home,user_id:user,kind:'regularization',folio:'LAB-31',status:'reviewing'}]};
 };
 const handler=createPilotReadService({...config,receiptStorage});
 const server=createServer(handler);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve))});
 const request=(path,opts={headers:{Authorization:'Bearer '+token}})=>fetch('http://127.0.0.1:'+server.address().port+path,opts);
 return {request,calls,config,receiptStorage};
}
test('authorized resident retrieves original bytes through the isolated pilot',async t=>{
 const {request,calls}=await fixture(t);
 const client=createResidentSession({request,auth:{
  async signInWithPassword(){return {data:{session:{access_token:token,expires_at:exp}}}},
  async signOut(){}
 }});
 await client.signIn('synthetic@example.invalid','synthetic-only');
 await client.selectHome(home);
 assert.deepEqual(await client.listReceipts(),[{id:receipt,folio:'LAB-31',date:'2026-12-03'}]);
 assert.deepEqual(Buffer.from(await client.downloadReceipt(receipt)),pdf);
 assert.deepEqual(calls,['eligibility','eligibility','manifest','storage','manifest','eligibility']);
 await client.signOut();
 await assert.rejects(client.listReceipts(),/AUTH_REQUIRED/);
});
test('no metadata or storage reads outside pilot scope',async t=>{
 const {request,calls}=await fixture(t);
 const path='/v1/resident/homes/'+other+'/receipts';
 for(const url of [path,path+'/'+receipt+'/pdf'])assert.equal((await request(url)).status,404);
 assert.deepEqual(calls,[]);
});
for(const mode of ['missing','changed','revoked','expired','cancelled']){
 test('private PDF is withheld when '+mode,async t=>{
  const {request,calls}=await fixture(t,mode);
  const response=await request('/v1/resident/homes/'+home+'/receipts/'+receipt+'/pdf');
  assert.equal(response.status,mode==='expired'?401:404);
  assert.match(response.headers.get('cache-control'),/no-store/);
  assert.doesNotMatch(await response.text(),/PDF-|LAB-31|receipts\/|synthetic/);
  assert.equal(calls.includes('storage'),mode!=='missing');
 });
}
test('incomplete storage configuration and reuse of the pilot database fail closed',async t=>{
 const {config,receiptStorage}=await fixture(t);
 for(const options of [null,{}, {...receiptStorage,manifestDb:config.db},{...receiptStorage,bucket:'public'}]){
  assert.throws(()=>createPilotReadService({...config,receiptStorage:options}),/INVALID_CONFIG/);
 }
});
test('pilot scopes request history and rechecks authorization after reading',async t=>{
 for(const mode of ['program','program-revoke']){
  const {request}=await fixture(t,mode);
  const response=await request('/v1/resident/homes/'+home+'/publication');
  assert.equal(response.status,mode==='program'?200:404);
  const body=await response.json();
  if(mode==='program')assert.deepEqual(body.programs.requests,[{kind:'regularization',folio:'LAB-31',status:'reviewing'}]);
  else assert.equal(body.programs,undefined);
 }
});
