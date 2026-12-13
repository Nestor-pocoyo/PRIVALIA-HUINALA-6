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
