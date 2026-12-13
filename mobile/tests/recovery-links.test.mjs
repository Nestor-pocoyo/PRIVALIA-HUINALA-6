import test from 'node:test';
import assert from 'node:assert/strict';
import {createRecoveryLinkHandler,attachRecoveryLinks} from '../web/recovery-links.mjs';
const redirectUrl='https://recovery.example.invalid/return';
function fixture(result={data:{redirectType:'recovery'}}){
 let calls=0,signouts=0;
 const auth={async exchangeCodeForSession(code){calls++;assert.equal(code,'synthetic-code');return result},async signOut(){signouts++}};
 return {handler:createRecoveryLinkHandler({auth,recovery:{state:()=>({status:'recovery_ready'})},redirectUrl}),counts:()=>({calls,signouts})};
}
test('only the exact configured HTTPS callback is exchanged once',async()=>{
 const f=fixture();
 for(const url of ['https://evil.invalid/return?code=synthetic-code','https://recovery.example.invalid/other?code=synthetic-code','https://recovery.example.invalid/return?code=synthetic-code&code=other','https://recovery.example.invalid/return?code=synthetic-code#token','https://recovery.example.invalid/return?code=synthetic-code&next=other','https://user@recovery.example.invalid/return?code=synthetic-code'])
  await assert.rejects(f.handler.handle(url),/INVALID_RECOVERY_LINK/);
 assert.equal(f.counts().calls,0);
 assert.deepEqual(await f.handler.handle(redirectUrl+'?code=synthetic-code'),{accepted:true});
 await assert.rejects(f.handler.handle(redirectUrl+'?code=synthetic-code'),/RECOVERY_UNAVAILABLE/);
 assert.equal(f.counts().calls,1);
});
test('a non-recovery exchange is signed out and denied',async()=>{
 const f=fixture({data:{redirectType:null}});
 await assert.rejects(f.handler.handle(redirectUrl+'?code=synthetic-code'),/RECOVERY_UNAVAILABLE/);
 assert.deepEqual(f.counts(),{calls:1,signouts:1});
});
test('a concurrent callback cannot race the first exchange',async()=>{
 let finish;const pending=new Promise(resolve=>{finish=resolve});
 const auth={exchangeCodeForSession:()=>pending,async signOut(){}};
 const h=createRecoveryLinkHandler({auth,recovery:{state:()=>({status:'recovery_ready'})},redirectUrl});
 const first=h.handle(redirectUrl+'?code=synthetic-code');
 await assert.rejects(h.handle(redirectUrl+'?code=synthetic-code'),/RECOVERY_UNAVAILABLE/);
 finish({data:{redirectType:'recovery'}});assert.deepEqual(await first,{accepted:true});
});
test('native warm and cold callbacks do not exchange the same code twice',async()=>{
 let callback,finish,calls=0,completed=0,removed=0;
 const pending=new Promise(resolve=>{finish=resolve});
 const app={async addListener(name,fn){assert.equal(name,'appUrlOpen');callback=fn;return {async remove(){removed++}}},async getLaunchUrl(){callback({url:redirectUrl+'?code=synthetic-code'});return {url:redirectUrl+'?code=synthetic-code'}}};
 const subscription=await attachRecoveryLinks({app,handler:{async handle(){calls++;await pending}},onComplete(){completed++}});
 assert.equal(calls,1);finish();await new Promise(resolve=>setImmediate(resolve));
 callback({url:redirectUrl+'?code=synthetic-code'});await new Promise(resolve=>setImmediate(resolve));
 assert.equal(calls,1);assert.equal(completed,1);await subscription.close();assert.equal(removed,1);
});
test('listener registration fails closed when launch URL cannot be read',async()=>{
 let removed=0;
 const app={async addListener(){return {async remove(){removed++}}},async getLaunchUrl(){throw Error('private OS detail')}};
 await assert.rejects(attachRecoveryLinks({app,handler:{async handle(){}}}),{message:'RECOVERY_UNAVAILABLE'});
 assert.equal(removed,1);
});
test('closing waits for an in-flight exchange and suppresses callbacks',async()=>{
 let callback,finish,completed=0;
 const pending=new Promise(resolve=>{finish=resolve});
 const app={async addListener(name,fn){callback=fn;return {async remove(){}}},async getLaunchUrl(){return null}};
 const subscription=await attachRecoveryLinks({app,handler:{async handle(){await pending}},onComplete(){completed++}});
 callback({url:redirectUrl+'?code=synthetic-code'});
 let closed=false;const closing=subscription.close().then(()=>{closed=true});
 await new Promise(resolve=>setImmediate(resolve));assert.equal(closed,false);
 finish();await closing;assert.equal(closed,true);assert.equal(completed,0);
});
