// CI only: disposable GoTrue, PostgreSQL and Mailpit on loopback. Never hosted.
// All identities and passwords are generated for this test and never logged.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {createNativeRecoveryRuntime} from '../web/native-recovery-runtime.mjs';

assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.GITHUB_REF,'refs/heads/sector6-app-dev');
const config=JSON.parse(readFileSync(process.argv[2],'utf8'));
assert.equal(config.DIRECT_LOCAL_SERVICES,true);
assert.equal(new URL(config.AUTH_URL).origin,'http://127.0.0.1:54321');
assert.equal(new URL(config.DB_URL).hostname,'127.0.0.1');
assert.equal(new URL(config.DB_URL).port,'54322');
const base='http://127.0.0.1:54321',projectUrl='https://localci.supabase.co',redirectUrl='https://recovery.example.invalid/return';
const email='recovery-'+randomBytes(12).toString('hex')+'@example.invalid';
const password=randomBytes(24).toString('base64url')+'Aa1!';
const newPassword=randomBytes(24).toString('base64url')+'Bb2!';
async function post(path,body,admin=false){
 const response=await fetch(base+path,{method:'POST',headers:{apikey:admin?config.SERVICE_ROLE_KEY:config.PUBLISHABLE_KEY,...(admin?{Authorization:'Bearer '+config.SERVICE_ROLE_KEY}:{}),'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15000)});
 return response;
}
const created=await post('/admin/users',{email,password,email_confirm:true},true);
assert.ok(created.ok,'synthetic account creation failed');
const account=await created.json();assert.ok(/^[0-9a-f-]{36}$/i.test(account.id),'invalid synthetic account');

// Auth and network are real but isolated. The application sees its fixed HTTPS
// project origin; only this lab transport maps that exact origin to loopback.
async function localFetch(input,options={}){
 const url=new URL(typeof input==='string'?input:input.url);
 if(url.origin!==projectUrl||!url.pathname.startsWith('/auth/v1/'))throw Error('NONLOCAL_AUTH_FORBIDDEN');
 return fetch(base+url.pathname.slice('/auth/v1'.length)+url.search,{...options,redirect:'error'});
}
const values=new Map();
const capacitor={isNativePlatform:()=>true,getPlatform:()=> 'ios',isPluginAvailable:name=>name==='SecureStorage'};
const secureStorage={async set(k,v,convert,sync,access){assert.equal(sync,false);assert.equal(access,1);values.set(k,JSON.stringify(v))},async get(k,convert,sync){assert.equal(sync,false);return values.has(k)?JSON.parse(values.get(k)):null},async remove(k,sync){assert.equal(sync,false);return values.delete(k)},async keys(sync){assert.equal(sync,false);return [...values.keys()]}};
const app=url=>({async addListener(){return {async remove(){}}},async getLaunchUrl(){return url?{url}:null}});
const settings={capacitor,secureStorage,whenUnlockedThisDeviceOnly:1,createClient,projectUrl,publishableKey:config.PUBLISHABLE_KEY,redirectUrl,storageKey:'sector6-recovery-realauth',fetchImpl:localFetch};
const initial=await createNativeRecoveryRuntime({...settings,app:app(null)});
try{assert.deepEqual(await initial.recovery.request(email),{accepted:true})}finally{await initial.close()}
assert.ok([...values.keys()].some(k=>k.endsWith('-code-verifier')),'PKCE verifier was not retained');

let html='';
for(let i=0;i<30;i++){
 const result=await fetch('http://127.0.0.1:54325/view/latest.html',{redirect:'error',signal:AbortSignal.timeout(3000)});
 if(result.ok){html=await result.text();break}
 await new Promise(resolve=>setTimeout(resolve,1000));
}
assert.ok(html.length>0&&html.length<100000,'synthetic recovery email was not received');
const href=html.match(/href=["']([^"']+)["']/i)?.[1];assert.ok(href,'recovery link absent');
let verifyUrl;try{verifyUrl=new URL(href.replace(/&amp;/g,'&'))}catch{throw Error('INVALID_RECOVERY_LINK')}
assert.ok(verifyUrl.origin===base&&verifyUrl.pathname==='/verify','unexpected email verification endpoint');
const verification=await fetch(verifyUrl,{redirect:'manual',signal:AbortSignal.timeout(15000)});
assert.ok(verification.status>=300&&verification.status<400,'recovery verification failed');
const location=verification.headers.get('location');assert.ok(location,'recovery redirect missing');
let returnUrl;try{returnUrl=new URL(location)}catch{throw Error('INVALID_RECOVERY_REDIRECT')}
assert.ok(returnUrl.origin==='https://recovery.example.invalid'&&returnUrl.pathname==='/return','unexpected recovery redirect');
let resolveLink,rejectLink;const linked=new Promise((resolve,reject)=>{resolveLink=resolve;rejectLink=reject});
const resumed=await createNativeRecoveryRuntime({...settings,app:app(returnUrl.href),onComplete:resolveLink,onError:()=>rejectLink(Error('RECOVERY_LINK_FAILED'))});
try{
 let timer;
 try{await Promise.race([linked,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('RECOVERY_LINK_TIMEOUT')),15000)})])}finally{clearTimeout(timer)}
 assert.equal(resumed.recovery.state().status,'recovery_ready');
 assert.deepEqual(await resumed.recovery.complete(newPassword),{updated:true});
}finally{await resumed.close()}
const oldLogin=await post('/token?grant_type=password',{email,password});assert.ok(!oldLogin.ok,'old password still accepted');
const newLogin=await post('/token?grant_type=password',{email,password:newPassword});assert.ok(newLogin.ok,'new password rejected');
console.log('PASS: real isolated GoTrue, local mailbox, PKCE recovery, password change and old-password rejection');
