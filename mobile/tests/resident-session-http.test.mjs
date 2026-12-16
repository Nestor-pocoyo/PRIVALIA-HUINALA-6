import {privateResidentView} from '../web/resident-private-view.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createResidentGateway} from '../backend/resident-gateway.mjs';
import {createPortalPublicationReader} from '../backend/portal-publication-reader.mjs';
import {createResidentHttpHandler} from '../backend/resident-http.mjs';
import {createResidentSession} from '../web/resident-session.mjs';
const U='00000000-0000-4000-8000-000000000001',A='10000000-0000-4000-8000-000000000001',B='10000000-0000-4000-8000-000000000002';
const token='test.header.signature',home={id:A,street:'Synthetic',house_number:'DEMO A'};
const publication={home_id:A,published_at:'2026-12-01T00:00:00Z',monthly_status:{'2026-01':'Pagado','2026-02':'Pendiente'},payment_count:1,payments:[{source_key:'TEST-P1',folio:'DEMO',payment_date:'2026-02-02',cover_year:2026,cover_month:2,concept:'Mensualidad',amount:'80.00',status:'Aplicado',receipt_linked:true}]};
test('HTTP integration: sign in, one linked home, authorized publication, denial and revocation',async()=>{
 let active=true,signedIn=false;
 const gateway=createResidentGateway({projectUrl:'https://synthetic.supabase.co',publishableKey:'sb_publishable_synthetic12345',fetchImpl:async(url,opts)=>{
  const valid=signedIn&&opts.headers.Authorization==='Bearer '+token;
  if(!valid)return new Response('{}',{status:401});
  if(url.includes('/auth/v1/user'))return Response.json({id:U,role:'authenticated',is_anonymous:false});
  if(url.includes('/rest/v1/homes?'))return Response.json(active?[home]:[]);
  if(url.includes('/rest/v1/resident_home_balances?'))return Response.json([{
   home_id:A,data_status:'recorded',charge_count:2,payment_count:1,charges_cents:68000,confirmed_payments_cents:8000,
   applied_cents:8000,historical_coverage_cents:34000,unapplied_cents:0,outstanding_cents:26000,void_payments_cents:0
  }]);
  if(url.includes('/rest/v1/resident_monthly_detail?'))return Response.json([
   {home_id:A,charge_id:U,period:'2026-01-01',amount_cents:34000,applied_cents:0,historical_coverage_cents:34000,outstanding_cents:0,coverage_status:'historical'},
   {home_id:A,charge_id:B,period:'2026-02-01',amount_cents:34000,applied_cents:8000,historical_coverage_cents:0,outstanding_cents:26000,coverage_status:'partial_payment'}
  ]);
  throw Error('unexpected provider call');
 }});
 const readPublication=createPortalPublicationReader({gateway,db:{async query(sql,args){
  assert.deepEqual(args[0],U);return {rows:[{publication:active&&args[1]===A?publication:null}]};
 }}});
 const server=createServer(createResidentHttpHandler({gateway,readPublication}));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 const request=(path,opts)=>fetch(origin+path,opts);
 const auth={async signInWithPassword({email,password}){
  assert.equal(email,'synthetic@example.invalid');assert.equal(password,'synthetic-only');
  signedIn=true;return {data:{session:{access_token:token,expires_at:Math.floor(Date.now()/1000)+300}},error:null};
 },async signOut(){signedIn=false;return {error:null}}};
 const session=createResidentSession({auth,request});
 try{
  assert.equal((await request('/v1/resident/homes')).status,401);
  const s=await session.signIn('synthetic@example.invalid','synthetic-only');
  assert.deepEqual(s.homes,[home]);assert.ok(!JSON.stringify(s).includes(token));
  const view=await session.selectHome(A);
  assert.equal(view.publication.payments[0].amount_cents,8000);
  assert.equal(view.publication.payments[0].receipt_availability,'unchecked');
  const screen=privateResidentView(view,2026);
  assert.equal(screen.months[0].detail.applied,'$0.00');
  assert.equal(screen.months[0].detail.historical,'$340.00');
  assert.equal(screen.months[1].detail.remaining,'$260.00');
  assert.equal(screen.months[2].detail,undefined);
  assert.equal(screen.balance,null);
  assert.deepEqual(screen.monthlyTotal,{count:2,covered:1,amount:'$260.00'});
  assert.ok(!JSON.stringify(view.publication.monthly_details).includes('charge_id'));
  await assert.rejects(session.selectHome(B),{message:'HOME_UNAVAILABLE'});
  const other=await request('/v1/resident/homes/'+B+'/publication',{headers:{Authorization:'Bearer '+token}});
  assert.equal(other.status,404);
  assert.match(other.headers.get('cache-control'),/no-store/);
  const cors=await request('/v1/resident/homes',{headers:{Origin:'https://untrusted.invalid',Authorization:'Bearer '+token}});
  assert.equal(cors.status,403);
  active=false;
  await assert.rejects(session.selectHome(A),{message:'HOME_UNAVAILABLE'});
  assert.equal(session.state().publication,null);
  assert.deepEqual(session.state().homes,[]);
  await session.signOut();assert.deepEqual(session.state(),{status:'signed_out',homes:[],selected:null,publication:null});
  assert.equal((await request('/v1/resident/homes',{headers:{Authorization:'Bearer '+token}})).status,401);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
});
test('different casing cannot introduce the same home twice',async()=>{
 const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 const auth={async signInWithPassword(){return {data:{session:{access_token:token,expires_at:Math.floor(Date.now()/1000)+300}}}},async signOut(){return {error:null}}};
 const session=createResidentSession({auth,request:async()=>Response.json({homes:[{...home,id},{...home,id:id.toUpperCase()}]})});
 await assert.rejects(session.signIn('synthetic@example.invalid','synthetic-only'),/INVALID_RESPONSE/);
});
test('session expiry clears resident data without using demo fallback',async()=>{
 let now=1000;
 const session=createResidentSession({auth:{async signInWithPassword(){return {data:{session:{access_token:token,expires_at:2}}}},async signOut(){return {error:null}}},request:async()=>Response.json({homes:[home]}),now:()=>now});
 await session.signIn('synthetic@example.invalid','synthetic-only');now=2000;
 await assert.rejects(session.selectHome(A),{message:'AUTH_REQUIRED'});
 assert.deepEqual(session.state(),{status:'signed_out',homes:[],selected:null,publication:null});
});
test('in-flight read cannot restore private data after logout',async()=>{
 let release;
 const auth={async signInWithPassword(){return {data:{session:{access_token:token,expires_at:Math.floor(Date.now()/1000)+300}}}},async signOut(){return {error:null}}};
 const session=createResidentSession({auth,request:async(path)=>path==='/v1/resident/homes'?Response.json({homes:[home]}):new Promise(r=>{release=r})});
 await session.signIn('synthetic@example.invalid','synthetic-only');
 const pending=session.selectHome(A);
 await session.signOut();release(Response.json({...publication,source_status:'published_not_reconciled'}));
 await assert.rejects(pending,{message:'SESSION_CHANGED'});assert.equal(session.state().publication,null);
});

test('monthly response withholds amounts on late membership withdrawal or a foreign home',async()=>{
 let allowed=true,foreign=false;
 const gateway={
  async listHomes(){return allowed?[home]:[]},
  async listMonthlyDetails(){
   if(!foreign)allowed=false;
   return [{home_id:foreign?B:A,amount_cents:34000}];
  }
 };
 const server=createServer(createResidentHttpHandler({gateway,readPublication:async()=>({home_id:A})}));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  for(const other of [false,true]){
   allowed=true;foreign=other;
   const response=await fetch('http://127.0.0.1:'+server.address().port+'/v1/resident/homes/'+A+'/publication',{headers:{Authorization:'Bearer '+token}});
   assert.equal(response.status,404);
   assert.deepEqual(await response.json(),{error:'HOME_UNAVAILABLE'});
  }
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
});
