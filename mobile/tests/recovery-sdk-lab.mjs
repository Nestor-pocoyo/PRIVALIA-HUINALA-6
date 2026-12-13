// Optional SDK integration lab. All provider requests are mocked and synthetic.
// SUPABASE_ENTRY points to the pinned @supabase/supabase-js@2.120.0 index.mjs.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {createRecoveryPkceStorage} from '../web/recovery-pkce-storage.mjs';
import {createPasswordRecovery} from '../web/password-recovery.mjs';
import {createRecoveryLinkHandler} from '../web/recovery-links.mjs';
if(!process.env.SUPABASE_ENTRY)throw Error('SUPABASE_ENTRY required');
const {createClient}=await import(pathToFileURL(process.env.SUPABASE_ENTRY));
const map=new Map(),key='sector6-recovery-lab',id='00000000-0000-4000-8000-000000000701';
const secureStore={async getItem(k){return map.get(k)??null},async setItem(k,v){map.set(k,v)},async removeItem(k){map.delete(k)}};
const makeStorage=()=>createRecoveryPkceStorage({secureStore,storageKey:key,maxAgeMs:600000});
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),expires=Math.floor(Date.now()/1000)+600;
const token=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:id,role:'authenticated',exp:expires,session_id:'10000000-0000-4000-8000-000000000701'})+'.synthetic';
let challenge,updates=0,signouts=0;
async function fetchImpl(input,options={}){
 const u=new URL(typeof input==='string'?input:input.url);assert.equal(u.origin,'https://localci.supabase.co');
 const method=options.method??'GET',body=options.body?JSON.parse(options.body):null;
 if(u.pathname==='/auth/v1/recover'){
  assert.equal(method,'POST');assert.equal(body.email,'synthetic@example.invalid');assert.equal(body.code_challenge_method,'s256');challenge=body.code_challenge;
  return Response.json({});
 }
 if(u.pathname==='/auth/v1/token'&&u.searchParams.get('grant_type')==='pkce'){
  assert.equal(body.auth_code,'synthetic-code');assert.equal(createHash('sha256').update(body.code_verifier).digest('base64url'),challenge);
  return Response.json({access_token:token,refresh_token:'synthetic-refresh',expires_in:600,expires_at:expires,token_type:'bearer',user:{id,role:'authenticated',is_anonymous:false}});
 }
 if(u.pathname==='/auth/v1/user'&&method==='GET')return Response.json({id,role:'authenticated',is_anonymous:false});
 if(u.pathname==='/auth/v1/user'&&method==='PUT'){assert.deepEqual(body,{password:'synthetic-password'});updates++;return Response.json({id,role:'authenticated',is_anonymous:false})}
 if(u.pathname==='/auth/v1/logout'&&method==='POST'){signouts++;return new Response(null,{status:204})}
 throw Error('UNEXPECTED_REQUEST');
}
const options=storage=>({auth:{flowType:'pkce',storageKey:key,storage,persistSession:true,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:fetchImpl}});
const config=auth=>({auth,projectUrl:'https://localci.supabase.co',publishableKey:'sb_publishable_synthetic123',redirectUrl:'https://recovery.example.invalid/return',fetchImpl});
const first=createClient('https://localci.supabase.co','sb_publishable_synthetic123',options(makeStorage()));
const initial=createPasswordRecovery(config(first.auth));
try{
 await initial.request('synthetic@example.invalid');
 assert.ok(map.has(key+'-code-verifier'));assert.ok([...map.keys()].some(k=>k.includes('-flow-')));
 assert.equal(map.has(key),false);
 initial.close();await first.auth.dispose();
 const second=createClient('https://localci.supabase.co','sb_publishable_synthetic123',options(makeStorage()));
 const resumed=createPasswordRecovery(config(second.auth));
 try{
  const links=createRecoveryLinkHandler({auth:second.auth,recovery:resumed,redirectUrl:'https://recovery.example.invalid/return'});
  assert.deepEqual(await links.handle('https://recovery.example.invalid/return?code=synthetic-code'),{accepted:true});
  assert.equal(resumed.state().status,'recovery_ready');
  assert.deepEqual(await resumed.complete('synthetic-password'),{updated:true});
  assert.equal(updates,1);assert.equal(signouts,1);assert.equal(map.has(key),false);
  console.log('PASS SDK PKCE verifier survives restart; session stays in memory; recovery and logout use synthetic Auth');
 }finally{resumed.close();await second.auth.dispose()}
}finally{initial.close()}
