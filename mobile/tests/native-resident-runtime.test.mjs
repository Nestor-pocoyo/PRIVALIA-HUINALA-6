import test from 'node:test';
import assert from 'node:assert/strict';
import {createNativeResidentRuntime} from '../web/native-resident-runtime.mjs';

const config={projectUrl:'https://localci.supabase.co',publishableKey:'sb_publishable_synthetic123',apiOrigin:'https://pilot.example.invalid'};
function fixture(){
 let settings,signouts=0,disposed=0,calls=[];
 const auth={async signInWithPassword(){return {data:{session:{access_token:'test.header.signature',expires_at:9999999999}}}},async signOut(){signouts++;return {error:null}},async dispose(){disposed++}};
 const args={...config,capacitor:{isNativePlatform:()=>true,getPlatform:()=> 'ios'},createClient(url,key,opts){settings=opts;return {auth}},async fetchImpl(url,opts){calls.push({url,opts});return Response.json({homes:[]})}};
 return {args,auth,settings:()=>settings,counts:()=>({signouts,disposed}),calls};
}
test('native session uses a separate in-memory SDK and the fixed pilot transport',async()=>{
 const f=fixture(),runtime=createNativeResidentRuntime(f.args),settings=f.settings();
 assert.equal(settings.auth.persistSession,false);assert.equal(settings.auth.autoRefreshToken,false);assert.equal(settings.auth.detectSessionInUrl,false);
 assert.equal(settings.auth.storage,undefined);assert.equal(settings.auth.storageKey,'sector6-resident-memory');
 assert.equal((await runtime.session.signIn('synthetic@example.invalid','synthetic-only')).status,'authenticated');
 assert.equal(f.calls[0].url,'https://pilot.example.invalid/v1/resident/homes');
 assert.equal(f.calls[0].opts.credentials,'omit');assert.equal(f.calls[0].opts.headers.Authorization,'Bearer test.header.signature');
 await runtime.close();assert.deepEqual(f.counts(),{signouts:1,disposed:1});
 assert.throws(()=>runtime.session.state(),/RESIDENT_CLOSED/);assert.throws(()=>runtime.session.signIn('x@y','password'),/RESIDENT_CLOSED/);
 await runtime.close();assert.deepEqual(f.counts(),{signouts:1,disposed:1});
});
test('rejects web, privileged keys and unsafe endpoint configuration before creating a client',()=>{
 for(const change of [
  {capacitor:{isNativePlatform:()=>false,getPlatform:()=> 'web'}},
  {capacitor:{isNativePlatform:()=>true,getPlatform:()=> 'web'}},
  {publishableKey:'service-role-secret'}, {projectUrl:'http://localci.supabase.co'},
  {projectUrl:'https://localci.supabase.co.evil.invalid'}, {apiOrigin:'http://localhost'}
 ]){
  const f=fixture();let created=false;f.args.createClient=()=>{created=true};
  assert.throws(()=>createNativeResidentRuntime({...f.args,...change}),/NATIVE_PLATFORM_REQUIRED|INVALID_CONFIG/);assert.equal(created,false);
 }
});
test('close waits for an in-flight login and refuses use after closing',async()=>{
 const f=fixture(),gate=Promise.withResolvers();let active=false;
 f.auth.signInWithPassword=async()=>{await gate.promise;active=true;return {data:{session:{access_token:'test.header.signature',expires_at:9999999999}}}};
 f.auth.signOut=async()=>{active=false;return {error:null}};
 const runtime=createNativeResidentRuntime(f.args),login=runtime.session.signIn('synthetic@example.invalid','synthetic-only'),failed=assert.rejects(login,/SESSION_CHANGED/);
 const close=runtime.close();assert.throws(()=>runtime.session.state(),/RESIDENT_CLOSED/);
 gate.resolve();await failed;await close;assert.equal(active,false);
});
test('remote sign-out failure is reported and the SDK is still disposed',async()=>{
 const f=fixture();f.auth.signOut=async()=>({error:'private detail'});
 const runtime=createNativeResidentRuntime(f.args);
 await assert.rejects(runtime.close(),{message:'RESIDENT_SIGNOUT_UNCONFIRMED'});assert.equal(f.counts().disposed,1);
});
