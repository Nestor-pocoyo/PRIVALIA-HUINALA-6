import test from 'node:test';
import assert from 'node:assert/strict';
import {createNativeRecoveryRuntime} from '../web/native-recovery-runtime.mjs';
const options={projectUrl:'https://localci.supabase.co',publishableKey:'sb_publishable_synthetic123',redirectUrl:'https://recovery.example.invalid/return',storageKey:'sector6-recovery-test',whenUnlockedThisDeviceOnly:1};
function fixture(){
 const values=new Map(),events=[];let callback,removed=0,disposed=0,unsubscribed=0,clientOptions;
 const capacitor={isNativePlatform:()=>true,getPlatform:()=> 'ios',isPluginAvailable:n=>n==='SecureStorage'};
 const secureStorage={async set(k,v,convert,sync,access){assert.equal(sync,false);assert.equal(access,1);values.set(k,v)},async get(k,convert,sync){assert.equal(sync,false);return values.get(k)??null},async remove(k,sync){assert.equal(sync,false);values.delete(k)}};
 const auth={resetPasswordForEmail:async()=>({error:null}),onAuthStateChange(fn){events.push(fn);return {data:{subscription:{unsubscribe(){unsubscribed++}}}}},signOut:async()=>({error:null}),exchangeCodeForSession:async()=>({data:{redirectType:'recovery'}}),async dispose(){disposed++}};
 const app={async addListener(name,fn){callback=fn;return {async remove(){removed++}}},async getLaunchUrl(){return null}};
 const createClient=(url,key,settings)=>{clientOptions=settings;return {auth}};
 return {args:{...options,capacitor,secureStorage,app,createClient,fetchImpl:async()=>{throw Error('not used')}},callback:()=>callback,counts:()=>({removed,disposed,unsubscribed}),settings:()=>clientOptions};
}
test('composes a dedicated PKCE client with native-only verifier storage',async()=>{
 const f=fixture(),runtime=await createNativeRecoveryRuntime(f.args),settings=f.settings();
 assert.equal(settings.auth.flowType,'pkce');assert.equal(settings.auth.persistSession,true);assert.equal(settings.auth.autoRefreshToken,false);assert.equal(settings.auth.detectSessionInUrl,false);
 await settings.auth.storage.setItem(options.storageKey+'-code-verifier','synthetic');
 assert.equal(await settings.auth.storage.getItem(options.storageKey+'-code-verifier'),'synthetic');
 await settings.auth.storage.setItem(options.storageKey,'private session');
 assert.equal(runtime.recovery.state().status,'idle');assert.equal(typeof f.callback(),'function');
 await runtime.close();assert.deepEqual(f.counts(),{removed:1,disposed:1,unsubscribed:1});await runtime.close();
});
test('rejects web storage before creating any client',async()=>{
 const f=fixture();let created=false;f.args.capacitor.isNativePlatform=()=>false;f.args.createClient=()=>{created=true};
 await assert.rejects(createNativeRecoveryRuntime(f.args),/NATIVE_SECURE_STORAGE_REQUIRED/);assert.equal(created,false);
});
test('cleans up the recovery client if listener setup fails',async()=>{
 const f=fixture();f.args.app.getLaunchUrl=async()=>{throw Error('private OS detail')};
 await assert.rejects(createNativeRecoveryRuntime(f.args),{message:'RECOVERY_UNAVAILABLE'});
 assert.deepEqual(f.counts(),{removed:1,disposed:1,unsubscribed:1});
});
