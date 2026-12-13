// Real Supabase SDK with a simulated provider and simulated native plugin.
// No real account, network, device, or platform-backed storage is used.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {createNativeRecoveryRuntime} from '../web/native-recovery-runtime.mjs';
if(!process.env.SUPABASE_ENTRY)throw Error('SUPABASE_ENTRY required');
const {createClient}=await import(pathToFileURL(process.env.SUPABASE_ENTRY));
const values=new Map(),id='00000000-0000-4000-8000-000000000701',expires=Math.floor(Date.now()/1000)+600;
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const token=enc({alg:'HS256'})+'.'+enc({sub:id,role:'authenticated',exp:expires,session_id:'10000000-0000-4000-8000-000000000701'})+'.synthetic';
let challenge,updates=0,signouts=0;
async function fetchImpl(input,options={}){
 const url=new URL(typeof input==='string'?input:input.url),method=options.method??'GET',body=options.body?JSON.parse(options.body):null;
 assert.equal(url.origin,'https://localci.supabase.co');
 if(url.pathname==='/auth/v1/recover'){assert.equal(body.email,'synthetic@example.invalid');challenge=body.code_challenge;return Response.json({})}
 if(url.pathname==='/auth/v1/token'&&url.searchParams.get('grant_type')==='pkce'){
  assert.equal(body.auth_code,'synthetic-code');assert.equal(createHash('sha256').update(body.code_verifier).digest('base64url'),challenge);
  return Response.json({access_token:token,refresh_token:'synthetic-refresh',expires_in:600,expires_at:expires,token_type:'bearer',user:{id,role:'authenticated',is_anonymous:false}});
 }
 if(url.pathname==='/auth/v1/user'&&method==='GET')return Response.json({id,role:'authenticated',is_anonymous:false});
 if(url.pathname==='/auth/v1/user'&&method==='PUT'){assert.deepEqual(body,{password:'synthetic-password'});updates++;return Response.json({id,role:'authenticated',is_anonymous:false})}
 if(url.pathname==='/auth/v1/logout'&&method==='POST'){signouts++;return new Response(null,{status:204})}
 throw Error('UNEXPECTED_REQUEST');
}
const capacitor={isNativePlatform:()=>true,getPlatform:()=> 'ios',isPluginAvailable:n=>n==='SecureStorage'};
const secureStorage={async set(k,v,convert,sync,access){assert.equal(sync,false);assert.equal(access,1);values.set(k,JSON.stringify(v))},async get(k,convert,sync){assert.equal(sync,false);return values.has(k)?JSON.parse(values.get(k)):null},async remove(k,sync){assert.equal(sync,false);return values.delete(k)},async keys(sync){assert.equal(sync,false);return [...values.keys()]}};
const app=url=>({async addListener(){return {async remove(){}}},async getLaunchUrl(){return url?{url}:null}});
const settings={capacitor,secureStorage,whenUnlockedThisDeviceOnly:1,createClient,projectUrl:'https://localci.supabase.co',publishableKey:'sb_publishable_synthetic123',redirectUrl:'https://recovery.example.invalid/return',storageKey:'sector6-recovery-native',fetchImpl};
const first=await createNativeRecoveryRuntime({...settings,app:app(null)});
await first.recovery.request('synthetic@example.invalid');
assert.ok([...values.keys()].some(k=>k.endsWith('-code-verifier')));assert.equal(values.has(settings.storageKey),false);
await first.close();
let finish,fail;const callback=new Promise((resolve,reject)=>{finish=resolve;fail=reject});
const resumed=await createNativeRecoveryRuntime({...settings,app:app(settings.redirectUrl+'?code=synthetic-code'),onComplete:finish,onError:()=>fail(Error('RECOVERY_FAILED'))});
try{
 await Promise.race([callback,new Promise((_,reject)=>setTimeout(()=>reject(Error('CALLBACK_TIMEOUT')),5000))]);
 assert.equal(resumed.recovery.state().status,'recovery_ready');
 assert.deepEqual(await resumed.recovery.complete('synthetic-password'),{updated:true});
 assert.equal(updates,1);assert.equal(signouts,1);assert.equal(values.has(settings.storageKey),false);
 console.log('PASS native recovery composition with real SDK, simulated native storage and synthetic Auth');
}finally{await resumed.close()}
