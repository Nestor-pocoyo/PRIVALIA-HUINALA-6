import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createPilotReadService} from '../backend/pilot-read-service.mjs';
const U='00000000-0000-4000-8000-000000000091',H='10000000-0000-4000-8000-000000000091',B='10000000-0000-4000-8000-000000000092';
const S='20000000-0000-4000-8000-000000000091';
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const token=encode({alg:'HS256'})+'.'+encode({sub:U,session_id:S,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})+'.synthetic';
async function fixture(t,{monthlyLedger,secondPublication=false,anonymous=false,session=true,sessionAfterQuery,authAfterQuery,homesAfterPublication,maxHomes=1,testToken=token,allowedOrigins,homes=[{id:H,street:'Synthetic',house_number:'A'}]}={}){
 const queries=[],requests=[],sessionChecks=[];
 const handler=createPilotReadService({monthlyLedger,projectUrl:'https://localci.supabase.co',publishableKey:'sb_publishable_synthetic123',...(allowedOrigins?{allowedOrigins}:{allowedOrigin:'https://pilot.example.invalid'}),maxHomes,async checkSession({userId,sessionId}){
  sessionChecks.push([userId,sessionId]);assert.equal(userId,U);assert.equal(sessionId,S);if(session==='failure')throw Error('synthetic failure');return session;
 },async fetchImpl(url,opts){
  requests.push(url);assert.equal(url,'https://localci.supabase.co/auth/v1/user');assert.equal(opts.headers.Authorization,'Bearer '+testToken);
  if(queries.length&&authAfterQuery==='changed')return Response.json({id:B,role:'authenticated'});
  if(queries.length&&authAfterQuery==='unauthorized')return Response.json({secret:'synthetic upstream detail'},{status:401});
  if(queries.length&&authAfterQuery==='failure')throw Error('synthetic upstream detail');
  return Response.json({id:U,role:'authenticated',is_anonymous:anonymous});
 },db:{async query(sql,args){
  queries.push([sql,args]);assert.equal(args[0],U);
  if(sessionAfterQuery!==undefined)session=sessionAfterQuery;
  if(sql.includes('list_homes')){
   const rechecking=queries.some(([previous])=>previous.includes('read_publication'));
   if(rechecking&&homesAfterPublication==='failure')throw Error('synthetic database failure');
   return {rows:[{homes:rechecking&&homesAfterPublication!==undefined?homesAfterPublication:homes}]};
  }
  return {rows:[{publication:secondPublication&&args[1]===B?{home_id:B,published_at:'2026-12-10T00:00:00Z',monthly_status:null,payment_count:0,payments:[]}:args[1]===H?{home_id:H,published_at:'2026-12-10T00:00:00Z',monthly_status:{'2026-12':'Pagado'},payment_count:1,payments:[{source_key:'INTERNAL-REF',folio:'LAB',payment_date:'2026-12-02',cover_year:2026,cover_month:12,concept:'Mensualidad',amount:'340.00',status:'Aplicado',receipt_linked:true}]}:null}]};
 }}});
 const server=createServer(handler);await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>{server.closeAllConnections();return new Promise(r=>server.close(r))});
 const request=(path,headers={Authorization:'Bearer '+testToken},method='GET')=>fetch('http://127.0.0.1:'+server.address().port+path,{headers,method});
 return {request,queries,requests,sessionChecks};
}
test('pilot uses Auth and fixed SQL only; no REST schema exposure or internal provenance',async t=>{
 const {request,queries,requests}=await fixture(t);
 assert.deepEqual(await (await request('/v1/resident/homes')).json(),{homes:[{id:H,street:'Synthetic',house_number:'A'}]});
 const p=await (await request('/v1/resident/homes/'+H+'/publication')).json();
 assert.equal(p.payments[0].amount_cents,34000);assert.equal(p.payments[0].source_key,undefined);assert.equal(p.source_status,'published_not_reconciled');
 assert.equal((await request('/v1/resident/homes/'+B+'/publication')).status,404);
 assert.equal((await request('/v1/resident/homes/'+H+'/receipts')).status,404);
 assert.equal(queries.length,4);assert.equal(requests.length,6);
});

test('explicit native origins work without bypassing session or dwelling isolation',async t=>{
 const f=await fixture(t,{allowedOrigins:['capacitor://localhost','https://localhost']});
 for(const origin of ['capacitor://localhost','https://localhost']){
  const preflight=await f.request('/v1/resident/homes',{Origin:origin,'Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'authorization'},'OPTIONS');
  assert.equal(preflight.status,204);assert.equal(preflight.headers.get('access-control-allow-origin'),origin);
  assert.equal(preflight.headers.get('access-control-allow-credentials'),null);
  assert.equal((await f.request('/v1/resident/homes',{Origin:origin})).status,401);
  const ok=await f.request('/v1/resident/homes',{Origin:origin,Authorization:'Bearer '+token});
  assert.equal(ok.status,200);assert.equal(ok.headers.get('access-control-allow-origin'),origin);
  assert.equal((await f.request('/v1/resident/homes/'+B+'/publication',{Origin:origin,Authorization:'Bearer '+token})).status,404);
 }
 const before=f.queries.length;
 for(const origin of ['null','capacitor://localhost.evil','https://localhost.evil','http://localhost']){
  const denied=await f.request('/v1/resident/homes',{Origin:origin,Authorization:'Bearer '+token});
  assert.equal(denied.status,403);assert.equal(denied.headers.get('access-control-allow-origin'),null);
 }
 assert.equal(f.queries.length,before);
 const revoked=await fixture(t,{allowedOrigins:['capacitor://localhost'],session:false});
 assert.equal((await revoked.request('/v1/resident/homes',{Origin:'capacitor://localhost',Authorization:'Bearer '+token})).status,401);
 assert.equal(revoked.queries.length,0);
});

test('second Auth verification fails closed without disclosing provider details',async t=>{
 for(const path of ['/v1/resident/homes','/v1/resident/homes/'+H+'/publication']){
  for(const [authAfterQuery,status] of [['changed',401],['unauthorized',401],['failure',503]]){
   const f=await fixture(t,{authAfterQuery});
   const response=await f.request(path);
   assert.equal(response.status,status);
   assert.deepEqual(await response.json(),{error:status===401?'AUTH_REQUIRED':'TEMPORARILY_UNAVAILABLE'});
   assert.equal(f.queries.length,1);assert.equal(f.requests.length,2);
  }
 }
});

test('successful private reads recheck Auth, session and scoped membership',async t=>{
 for(const path of ['/v1/resident/homes','/v1/resident/homes/'+H+'/publication']){
  const f=await fixture(t);
  assert.equal((await f.request(path)).status,200);
  const publication=path.endsWith('/publication');
  assert.equal(f.queries.length,publication?2:1);assert.equal(f.requests.length,publication?3:2);assert.equal(f.sessionChecks.length,publication?3:2);
 }
});

test('publication is withheld if membership is revoked or the scope recheck fails',async t=>{
 for(const [homesAfterPublication,status] of [[[],404],['failure',503]]){
  const f=await fixture(t,{homesAfterPublication});
  const response=await f.request('/v1/resident/homes/'+H+'/publication');
  assert.equal(response.status,status);
  assert.deepEqual(await response.json(),{error:status===404?'HOME_UNAVAILABLE':'TEMPORARILY_UNAVAILABLE'});
  assert.equal(f.queries.length,2);
 }
});

test('a session revoked or unavailable during a database read never receives private data',async t=>{
 for(const path of ['/v1/resident/homes','/v1/resident/homes/'+H+'/publication']){
  for(const [after,status] of [[false,401],['failure',503]]){
   const f=await fixture(t,{sessionAfterQuery:after});
   const response=await f.request(path);
   assert.equal(response.status,status);
   const body=await response.json();
   assert.equal(body.homes,undefined);assert.equal(body.payments,undefined);
   assert.equal(f.queries.length,1);
  }
 }
});
test('refuse anonymous identity and invalid origin before querying',async t=>{
 const {request,queries}=await fixture(t,{anonymous:true});
 assert.equal((await request('/v1/resident/homes')).status,401);
 assert.equal((await request('/v1/resident/homes',{Authorization:'Bearer '+token,Origin:'https://wrong.example.invalid'})).status,403);
 assert.equal(queries.length,0);
});
test('fail closed if database returns more than one pilot dwelling',async t=>{
 const {request}=await fixture(t,{homes:[{id:H,street:'Synthetic',house_number:'A'},{id:B,street:'Synthetic',house_number:'B'}]});
 assert.equal((await request('/v1/resident/homes')).status,503);
});
const pair=[{id:H,street:'Synthetic',house_number:'A'},{id:B,street:'Synthetic',house_number:'B'}];
const third='10000000-0000-4000-8000-000000000093';
const publicationPath=id=>'/v1/resident/homes/'+id+'/publication';

test('only numeric limits of one or two are supported',async t=>{
 for(const maxHomes of [0,3,101,'2',null,1.5]){
  await assert.rejects(fixture(t,{maxHomes}),/INVALID_CONFIG/);
 }
});

test('two linked homes return separate publications and reject a third',async t=>{
 const {request,queries}=await fixture(t,{homes:pair,maxHomes:2,secondPublication:true});
 assert.deepEqual(await (await request('/v1/resident/homes')).json(),{homes:pair});
 for(const id of [H,B,H]){
  const response=await request(publicationPath(id));
  assert.equal(response.status,200);
  const data=await response.json();
  assert.equal(data.home_id,id);
  assert.equal(data.payments.length,id===H?1:0);
 }
 assert.equal((await request(publicationPath(third))).status,404);
 assert.equal(queries.some(([sql,args])=>sql.includes('read_publication')&&args[1]===third),false);
});

test('two-home mode rejects duplicate or excessive memberships before financial reads',async t=>{
 for(const homes of [[pair[0],pair[0]],[...pair,{...pair[0],id:third}]]){
  const {request,queries}=await fixture(t,{homes,maxHomes:2});
  assert.equal((await request('/v1/resident/homes')).status,503);
  assert.equal((await request(publicationPath(H))).status,503);
  assert.ok(queries.every(([sql])=>sql.includes('list_homes')));
 }
});

test('keeping one membership cannot authorize a revoked second home',async t=>{
 const {request}=await fixture(t,{homes:pair,maxHomes:2,secondPublication:true,homesAfterPublication:[pair[0]]});
 const response=await request(publicationPath(B));
 assert.equal(response.status,404);
 assert.deepEqual(await response.json(),{error:'HOME_UNAVAILABLE'});
 assert.equal((await request(publicationPath(H))).status,200);
});

test('reject revoked session before any financial query, fail closed if session checker is unavailable',async t=>{
 const f=await fixture(t,{session:false});
 assert.equal((await f.request('/v1/resident/homes')).status,401);
 assert.equal((await f.request('/v1/resident/homes/'+H+'/publication')).status,401);
 assert.equal(f.queries.length,0);
 const unavailable=await fixture(t,{session:'failure'});
 assert.equal((await unavailable.request('/v1/resident/homes')).status,503);
 assert.equal(unavailable.queries.length,0);
 assert.throws(()=>createPilotReadService({db:{query(){}}}),/INVALID_CONFIG/);
});
test('expired token is denied even if the upstream Auth stub incorrectly accepts it',async t=>{
 const expired=encode({alg:'HS256'})+'.'+encode({sub:U,session_id:S,role:'authenticated',exp:Math.floor(Date.now()/1000)-1})+'.synthetic';
 const f=await fixture(t,{testToken:expired});
 assert.equal((await f.request('/v1/resident/homes')).status,401);
 assert.equal(f.queries.length,0);assert.equal(f.sessionChecks.length,0);
});

function monthlyFixture({offset=0,home=H,afterBalance}={}){
 const calls=[];
 return {calls,async listMonthlyDetails(bearer,id){
  assert.equal(bearer,token);assert.equal(id,H);calls.push('details');
  return [{home_id:home,charge_id:'internal',period:'2026-12-01',amount_cents:34000,applied_cents:34000,
   historical_coverage_cents:0,outstanding_cents:0,coverage_status:'paid'}];
 },async getBalance(bearer,id){
  assert.equal(bearer,token);assert.equal(id,H);calls.push('balance');afterBalance?.();
  return {home_id:H,data_status:'recorded',payment_count:1,charge_count:1,charges_cents:34000+offset,
   applied_cents:34000,confirmed_payments_cents:34000,historical_coverage_cents:0,
   outstanding_cents:offset,unapplied_cents:0,void_payments_cents:0};
 }};
}
const monthlyPath='/v1/resident/homes/'+H+'/publication';
test('pilot requires exact ledger agreement before returning charge details or a total',async t=>{
 for(const offset of [0,1]){
  const monthlyLedger=monthlyFixture({offset});
  const {request}=await fixture(t,{monthlyLedger});
  const result=await request(monthlyPath);assert.equal(result.status,200);
  const body=await result.json();
  assert.deepEqual(monthlyLedger.calls,['details','balance']);
  assert.equal(body.monthly_details.length,offset?0:1);
  assert.equal(JSON.stringify(body).includes('charge_id'),false);
  assert.deepEqual(body.monthly_total,offset?null:{home_id:H,count:1,covered:1,outstanding_cents:0});
 }
});
test('pilot rechecks access before and after ledger reads and refuses cross-home rows',async t=>{
 for(const mode of ['before','wrong','revoked']){
  const homes=mode==='before'?[]:[{id:H,street:'Synthetic',house_number:'A'}];
  const monthlyLedger=monthlyFixture({home:mode==='wrong'?B:H,afterBalance:()=>homes.splice(0)});
  const {request}=await fixture(t,{monthlyLedger,homes});
  const r=await request(monthlyPath);
  assert.equal(r.status,404);assert.deepEqual(await r.json(),{error:'HOME_UNAVAILABLE'});
  assert.equal(monthlyLedger.calls.length,mode==='before'?0:mode==='wrong'?1:2);
 }
 await assert.rejects(fixture(t,{monthlyLedger:{}}),/INVALID_CONFIG/);
});
