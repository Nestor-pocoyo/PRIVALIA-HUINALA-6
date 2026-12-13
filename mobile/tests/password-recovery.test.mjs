import test from 'node:test';
import assert from 'node:assert/strict';
import {createPasswordRecovery} from '../web/password-recovery.mjs';
const U='00000000-0000-4000-8000-000000000701',token='header.payload.signature';
function fixture({fetchImpl,signOutError=false}={}){
 let callback,unsubscribed=false,signouts=0;const sent=[],calls=[];
 const auth={onAuthStateChange(fn){callback=fn;return {data:{subscription:{unsubscribe(){unsubscribed=true}}}}},
  async resetPasswordForEmail(email,options){sent.push({email,options});return {error:null}},
  async signOut(options){assert.deepEqual(options,{scope:'local'});signouts++;return {error:signOutError?'synthetic':null}}};
 const recovery=createPasswordRecovery({auth,projectUrl:'https://localci.supabase.co',publishableKey:'sb_publishable_synthetic123',redirectUrl:'https://recovery.example.invalid/return',
  fetchImpl:fetchImpl??(async(url,opts)=>{calls.push({url,opts});return Response.json({id:U,role:'authenticated',is_anonymous:false})})});
 const event=(name,session={access_token:token,expires_at:Math.floor(Date.now()/1000)+600})=>callback(name,session);
 return {recovery,event,sent,calls,unsubscribed:()=>unsubscribed,signouts:()=>signouts};
}
test('recovery request uses a fixed redirect and generic acceptance',async()=>{
 const f=fixture();assert.deepEqual(await f.recovery.request('synthetic@example.invalid'),{accepted:true});
 assert.deepEqual(f.sent[0].options,{redirectTo:'https://recovery.example.invalid/return'});
 await assert.rejects(f.recovery.request('bad address'),/INVALID_INPUT/);
});
test('password update requires a fresh recovery event and binds both calls to its token',async()=>{
 const f=fixture();await assert.rejects(f.recovery.complete('synthetic-password'),/RECOVERY_REQUIRED/);
 f.event('PASSWORD_RECOVERY');assert.equal(f.recovery.state().status,'recovery_ready');
 assert.deepEqual(await f.recovery.complete('synthetic-password'),{updated:true});
 assert.deepEqual(f.calls.map(x=>x.opts.method),['GET','PUT']);
 assert.ok(f.calls.every(x=>x.opts.headers.Authorization==='Bearer '+token&&x.opts.redirect==='error'&&x.opts.cache==='no-store'));
 assert.deepEqual(JSON.parse(f.calls[1].opts.body),{password:'synthetic-password'});
 assert.equal(f.signouts(),1);
 assert.equal(f.recovery.state().status,'idle');
 await assert.rejects(f.recovery.complete('synthetic-password'),/RECOVERY_REQUIRED/);
});
test('failed recovery logout reports an uncertain result without reusing the token',async()=>{
 const f=fixture({signOutError:true});f.event('PASSWORD_RECOVERY');
 await assert.rejects(f.recovery.complete('synthetic-password'),{message:'RECOVERY_SIGNOUT_UNCONFIRMED'});
 assert.equal(f.recovery.state().status,'idle');assert.equal(f.signouts(),1);
 await assert.rejects(f.recovery.complete('synthetic-password'),/RECOVERY_REQUIRED/);
});
test('account change, sign-out and expired recovery deny updating',async()=>{
 const f=fixture();f.event('PASSWORD_RECOVERY');f.event('SIGNED_IN');
 await assert.rejects(f.recovery.complete('synthetic-password'),/RECOVERY_REQUIRED/);
 f.event('PASSWORD_RECOVERY',{access_token:token,expires_at:1});
 await assert.rejects(f.recovery.complete('synthetic-password'),/RECOVERY_REQUIRED/);
 f.event('PASSWORD_RECOVERY');f.event('SIGNED_OUT');
 await assert.rejects(f.recovery.complete('synthetic-password'),/RECOVERY_REQUIRED/);
 assert.equal(f.calls.length,0);
});
test('session change during verification stops the password update',async()=>{
 let release;const waiting=new Promise(resolve=>{release=resolve});let started;
 const entered=new Promise(resolve=>{started=resolve});let count=0;
 const f=fixture({async fetchImpl(){count++;started();await waiting;return Response.json({id:U,role:'authenticated'})}});
 f.event('PASSWORD_RECOVERY');const pending=f.recovery.complete('synthetic-password');await entered;
 f.event('SIGNED_OUT');release();await assert.rejects(pending,/RECOVERY_REQUIRED/);assert.equal(count,1);
});
test('provider failures and unexpected identities remain generic and clear recovery',async()=>{
 const f=fixture({async fetchImpl(){return Response.json({message:'private detail'},{status:503})}});
 f.event('PASSWORD_RECOVERY');await assert.rejects(f.recovery.complete('synthetic-password'),{message:'RECOVERY_UNAVAILABLE'});
 assert.equal(f.recovery.state().status,'idle');
 const g=fixture({async fetchImpl(){return Response.json({id:U,role:'authenticated',is_anonymous:true})}});
 g.event('PASSWORD_RECOVERY');await assert.rejects(g.recovery.complete('synthetic-password'),/RECOVERY_UNAVAILABLE/);
});
test('new reset request clears prior recovery and close unsubscribes',async()=>{
 const f=fixture();f.event('PASSWORD_RECOVERY');await f.recovery.request('synthetic@example.invalid');
 assert.equal(f.recovery.state().status,'idle');f.recovery.close();assert.equal(f.unsubscribed(),true);
 assert.equal(f.recovery.state().status,'closed');
});
