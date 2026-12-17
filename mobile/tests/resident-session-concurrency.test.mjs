import test from 'node:test';
import assert from 'node:assert/strict';
import {createResidentSession} from '../web/resident-session.mjs';

const credentials=['resident@example.invalid','synthetic-only'];
const providerSession={access_token:'test.header.signature',expires_at:9999999999};
test('sign-out waits for a pending provider login and revokes its late session',async()=>{
 const login=Promise.withResolvers();let active=false,signouts=0,queries=0;
 const auth={async signInWithPassword(){const result=await login.promise;active=true;return result},async signOut(){signouts++;active=false;return {error:null}}};
 const session=createResidentSession({auth,request:async()=>{queries++;return Response.json({homes:[]})}});
 const pending=session.signIn(...credentials),failure=assert.rejects(pending,{message:'SESSION_CHANGED'});
 const closing=session.signOut();
 await new Promise(resolve=>setImmediate(resolve));assert.equal(signouts,0);
 login.resolve({data:{session:providerSession},error:null});
 await failure;await closing;
 assert.equal(signouts,1);assert.equal(active,false);assert.equal(queries,0);assert.equal(session.state().status,'signed_out');
});
test('concurrent sign-ins are rejected without canceling the first login',async()=>{
 const login=Promise.withResolvers();let calls=0;
 const session=createResidentSession({auth:{signInWithPassword(){calls++;return login.promise},async signOut(){return {error:null}}},request:async()=>Response.json({homes:[]})});
 const pending=session.signIn(...credentials);
 await assert.rejects(session.signIn(...credentials),{message:'AUTH_IN_PROGRESS'});
 login.resolve({data:{session:providerSession}});
 assert.equal((await pending).status,'authenticated');assert.equal(calls,1);
 await assert.rejects(session.signIn(...credentials),{message:'ALREADY_AUTHENTICATED'});
 await session.signOut();
});
test('failed home lookup revokes a session that Auth already created',async()=>{
 for(const status of [401,503]){
  let active=false,signouts=0;
  const session=createResidentSession({auth:{async signInWithPassword(){active=true;return {data:{session:providerSession}}},async signOut(){active=false;signouts++;return {error:null}}},request:async()=>new Response('{}',{status})});
  await assert.rejects(session.signIn(...credentials),{message:status===401?'AUTH_REQUIRED':'TEMPORARILY_UNAVAILABLE'});
  assert.equal(active,false);assert.equal(signouts,1);assert.equal(session.state().status,'signed_out');
 }
});
test('failed cleanup reports that remote sign-out is unconfirmed',async()=>{
 const session=createResidentSession({auth:{async signInWithPassword(){return {data:{session:providerSession}}},async signOut(){return {error:'synthetic'}}},request:async()=>new Response('{}',{status:503})});
 await assert.rejects(session.signIn(...credentials),{message:'SIGNOUT_REMOTE_FAILED'});
 assert.equal(session.state().status,'signed_out');
});

test('a resident may receive at most two authorized homes; a third fails closed',async()=>{
 const home=n=>({id:'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),street:'Synthetic',house_number:String(n)});
 for(const count of [0,1,2,3]){
  let revoked=0;
  const session=createResidentSession({
   auth:{async signInWithPassword(){return {data:{session:providerSession}}},async signOut(){revoked++;return {error:null}}},
   request:async()=>Response.json({homes:Array.from({length:count},(_,i)=>home(i+1))})
  });
  if(count<=2){
   const state=await session.signIn(...credentials);
   assert.equal(state.homes.length,count);
   assert.equal(state.status,'authenticated');
   await assert.rejects(session.selectHome(home(99).id),{message:'HOME_UNAVAILABLE'});
   await session.signOut();
  }else{
   await assert.rejects(session.signIn(...credentials),{message:'INVALID_RESPONSE'});
   assert.equal(session.state().status,'signed_out');
   assert.deepEqual(session.state().homes,[]);
   assert.equal(revoked,1);
  }
 }
});

const A={id:'10000000-0000-4000-8000-000000000001',street:'Synthetic',house_number:'A'};
const B={...A,id:'10000000-0000-4000-8000-000000000002',house_number:'B'};
async function linked(){
 let reply=()=>Response.json({homes:[A]});
 const session=createResidentSession({auth:{async signInWithPassword(){return {data:{session:providerSession}}},async signOut(){}},
  request:async path=>path.endsWith('/homes')?reply():Response.json({home_id:A.id,source_status:'published_not_reconciled',payments:[]})});
 await session.signIn(...credentials);await session.selectHome(A.id);
 return {session,set:fn=>{reply=fn}};
}
test('refresh discards cached publication and old permissions before awaiting the server',async()=>{
 const {session,set}=await linked(),next=Promise.withResolvers();
 set(()=>next.promise);
 const pending=session.refreshHomes();
 assert.deepEqual(session.state(),{status:'authenticated',homes:[],selected:null,publication:null});
 next.resolve(Response.json({homes:[B]}));
 assert.deepEqual((await pending).homes,[B]);
 await assert.rejects(session.selectHome(A.id),/HOME_UNAVAILABLE/);
});
test('late refresh cannot restore grants after sign-out or a newer refresh',async()=>{
 const {session,set}=await linked();
 for(const logout of [false,true]){
  const next=Promise.withResolvers();set(()=>next.promise);
  const pending=assert.rejects(session.refreshHomes(),/SESSION_CHANGED/);
  if(logout)await session.signOut();
  else {set(()=>Response.json({homes:[B]}));await session.refreshHomes()}
  next.resolve(Response.json({homes:[A]}));await pending;
  assert.deepEqual(session.state().homes,logout?[]:[B]);
 }
});
test('refresh rejects invalid grants and remains retryable without cached financial data',async()=>{
 const {session,set}=await linked();
 for(const homes of [[A,A],[A,B,A],[{...A,street:' '}]]){
  set(()=>Response.json({homes}));await assert.rejects(session.refreshHomes(),/INVALID_RESPONSE/);
  assert.deepEqual(session.state().homes,[]);assert.equal(session.state().publication,null);
 }
 set(()=>Response.json({homes:[A,B]}));assert.equal((await session.refreshHomes()).homes.length,2);
 set(()=>new Response('{}',{status:401}));await assert.rejects(session.refreshHomes(),/AUTH_REQUIRED/);
 assert.equal(session.state().status,'signed_out');
});
