import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createPilotReadService} from '../backend/pilot-read-service.mjs';
const U='00000000-0000-4000-8000-000000000091',H='10000000-0000-4000-8000-000000000091',B='10000000-0000-4000-8000-000000000092';
const S='20000000-0000-4000-8000-000000000091';
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const token=encode({alg:'HS256'})+'.'+encode({sub:U,session_id:S,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})+'.synthetic';
async function fixture(t,{anonymous=false,session=true,homes=[{id:H,street:'Synthetic',house_number:'A'}]}={}){
 const queries=[],requests=[];
 const handler=createPilotReadService({projectUrl:'https://localci.supabase.co',publishableKey:'sb_publishable_synthetic123',allowedOrigin:'https://pilot.example.invalid',async checkSession({userId,sessionId}){
  assert.equal(userId,U);assert.equal(sessionId,S);if(session==='failure')throw Error('synthetic failure');return session;
 },async fetchImpl(url,opts){
  requests.push(url);assert.equal(url,'https://localci.supabase.co/auth/v1/user');assert.equal(opts.headers.Authorization,'Bearer '+token);
  return Response.json({id:U,role:'authenticated',is_anonymous:anonymous});
 },db:{async query(sql,args){
  queries.push([sql,args]);assert.equal(args[0],U);
  if(sql.includes('list_homes'))return {rows:[{homes}]};
  return {rows:[{publication:args[1]===H?{home_id:H,published_at:'2026-12-10T00:00:00Z',monthly_status:{'2026-12':'Pagado'},payment_count:1,payments:[{source_key:'INTERNAL-REF',folio:'LAB',payment_date:'2026-12-02',cover_year:2026,cover_month:12,concept:'Mensualidad',amount:'340.00',status:'Aplicado',receipt_linked:true}]}:null}]};
 }}});
 const server=createServer(handler);await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>{server.closeAllConnections();return new Promise(r=>server.close(r))});
 const request=(path,headers={Authorization:'Bearer '+token})=>fetch('http://127.0.0.1:'+server.address().port+path,{headers});
 return {request,queries,requests};
}
test('pilot uses Auth and fixed SQL only; no REST schema exposure or internal provenance',async t=>{
 const {request,queries,requests}=await fixture(t);
 assert.deepEqual(await (await request('/v1/resident/homes')).json(),{homes:[{id:H,street:'Synthetic',house_number:'A'}]});
 const p=await (await request('/v1/resident/homes/'+H+'/publication')).json();
 assert.equal(p.payments[0].amount_cents,34000);assert.equal(p.payments[0].source_key,undefined);assert.equal(p.source_status,'published_not_reconciled');
 assert.equal((await request('/v1/resident/homes/'+B+'/publication')).status,404);
 assert.equal((await request('/v1/resident/homes/'+H+'/receipts')).status,404);
 assert.equal(queries.length,3);assert.equal(requests.length,3);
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
