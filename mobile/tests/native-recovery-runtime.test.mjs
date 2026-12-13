import test from 'node:test';
import assert from 'node:assert/strict';
import {createNativeRecoveryRuntime} from '../web/native-recovery-runtime.mjs';
const options={projectUrl:'https://localci.supabase.co',publishableKey:'sb_publishable_synthetic123',redirectUrl:'https://recovery.example.invalid/return',storageKey:'sector6-recovery-test',whenUnlockedThisDeviceOnly:1};
function fixture(){
 const values=new Map(),events=[];let callback,removed=0,disposed=0,unsubscribed=0,signouts=0,clientOptions;
 const capacitor={isNativePlatform:()=>true,getPlatform:()=> 'ios',isPluginAvailable:n=>n==='SecureStorage'};
 const secureStorage={async set(k,v,convert,sync,access){assert.equal(sync,false);assert.equal(access,1);values.set(k,v)},async get(k,convert,sync){assert.equal(sync,false);return values.get(k)??null},async remove(k,sync){assert.equal(sync,false);values.delete(k)},async keys(sync){assert.equal(sync,false);return [...values.keys()]}};
 const auth={resetPasswordForEmail:async()=>({error:null}),onAuthStateChange(fn){events.push(fn);return {data:{subscription:{unsubscribe(){unsubscribed++}}}}},async signOut(){signouts++;return {error:null}},exchangeCodeForSession:async()=>({data:{redirectType:'recovery'}}),async dispose(){disposed++}};
 const app={async addListener(name,fn){callback=fn;return {async remove(){removed++}}},async getLaunchUrl(){return null}};
 const createClient=(url,key,settings)=>{clientOptions=settings;return {auth}};
 return {args:{...options,capacitor,secureStorage,app,createClient,fetchImpl:async()=>{throw Error('not used')}},auth,callback:()=>callback,emit:(event,session)=>events.forEach(fn=>fn(event,session)),counts:()=>({removed,disposed,unsubscribed,signouts}),settings:()=>clientOptions};
}
test('composes a dedicated PKCE client with native-only verifier storage',async()=>{
 const f=fixture(),runtime=await createNativeRecoveryRuntime(f.args),settings=f.settings();
 assert.equal(settings.auth.flowType,'pkce');assert.equal(settings.auth.persistSession,true);assert.equal(settings.auth.autoRefreshToken,false);assert.equal(settings.auth.detectSessionInUrl,false);
 await settings.auth.storage.setItem(options.storageKey+'-code-verifier','synthetic');
 assert.equal(await settings.auth.storage.getItem(options.storageKey+'-code-verifier'),'synthetic');
 await settings.auth.storage.setItem(options.storageKey,'private session');
 assert.equal(runtime.recovery.state().status,'idle');assert.equal(typeof f.callback(),'function');
 await runtime.close();assert.deepEqual(f.counts(),{removed:1,disposed:1,unsubscribed:2,signouts:0});await runtime.close();
});
test('rejects web storage before creating any client',async()=>{
 const f=fixture();let created=false;f.args.capacitor.isNativePlatform=()=>false;f.args.createClient=()=>{created=true};
 await assert.rejects(createNativeRecoveryRuntime(f.args),/NATIVE_SECURE_STORAGE_REQUIRED/);assert.equal(created,false);
});
test('cleans up the recovery client if listener setup fails',async()=>{
 const f=fixture();f.args.app.getLaunchUrl=async()=>{throw Error('private OS detail')};
 await assert.rejects(createNativeRecoveryRuntime(f.args),{message:'RECOVERY_UNAVAILABLE'});
 assert.deepEqual(f.counts(),{removed:1,disposed:1,unsubscribed:2,signouts:0});
});
test('closing an active recovery revokes the dedicated session before disposal',async()=>{
 const f=fixture(),runtime=await createNativeRecoveryRuntime(f.args);
 f.emit('PASSWORD_RECOVERY',{access_token:'header.payload.signature',expires_at:Math.floor(Date.now()/1000)+600});
 assert.equal(runtime.recovery.state().status,'recovery_ready');
 await runtime.close();assert.deepEqual(f.counts(),{removed:1,disposed:1,unsubscribed:2,signouts:1});
});
test('failed remote recovery signout is reported while the client is disposed',async()=>{
 const f=fixture(),runtime=await createNativeRecoveryRuntime(f.args);
 f.emit('PASSWORD_RECOVERY',{access_token:'header.payload.signature',expires_at:Math.floor(Date.now()/1000)+600});
 f.auth.signOut=async()=>({error:Error('private provider detail')});
 await assert.rejects(runtime.close(),{message:'RECOVERY_SIGNOUT_UNCONFIRMED'});
 assert.equal(f.counts().disposed,1);assert.equal(f.counts().unsubscribed,2);
});
test('closing during link exchange waits and revokes a newly created recovery session',async()=>{
 const f=fixture();let release;const pending=new Promise(resolve=>{release=resolve});
 f.auth.exchangeCodeForSession=async()=>{await pending;f.emit('PASSWORD_RECOVERY',{access_token:'header.payload.signature',expires_at:Math.floor(Date.now()/1000)+600});return {data:{redirectType:'recovery'}}};
 const runtime=await createNativeRecoveryRuntime(f.args);
 f.callback()({url:options.redirectUrl+'?code=synthetic-code'});
 const closing=runtime.close();release();await closing;
 assert.deepEqual(f.counts(),{removed:1,disposed:1,unsubscribed:2,signouts:1});
});
test('an expired recovery token still triggers server session signout',async()=>{
 const f=fixture(),runtime=await createNativeRecoveryRuntime(f.args);
 f.emit('PASSWORD_RECOVERY',{access_token:'header.payload.signature',expires_at:1});
 assert.equal(runtime.recovery.state().status,'idle');
 await runtime.close();assert.equal(f.counts().signouts,1);
});
