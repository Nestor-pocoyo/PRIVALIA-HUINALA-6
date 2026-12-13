// Pinned real SDK, synthetic provider and synthetic resident data only.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {createNativeResidentRuntime} from '../web/native-resident-runtime.mjs';
if(!process.env.SUPABASE_ENTRY)throw Error('SUPABASE_ENTRY_REQUIRED');
const {createClient}=await import(pathToFileURL(process.env.SUPABASE_ENTRY));
const id='00000000-0000-4000-8000-000000000701',sessionId='10000000-0000-4000-8000-000000000701',expires=Math.floor(Date.now()/1000)+600;
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const token=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:id,role:'authenticated',exp:expires,session_id:sessionId})+'.synthetic';
let logouts=0,queries=0;
const fetchImpl=async(input,options={})=>{
 const url=new URL(typeof input==='string'?input:input.url);
 if(url.origin==='https://pilot.example.invalid'){
  assert.equal(url.pathname,'/v1/resident/homes');assert.equal(options.headers.Authorization,'Bearer '+token);queries++;return Response.json({homes:[]});
 }
 assert.equal(url.origin,'https://localci.supabase.co');
 if(url.pathname==='/auth/v1/token'&&url.searchParams.get('grant_type')==='password')return Response.json({access_token:token,refresh_token:'synthetic-refresh',expires_in:600,expires_at:expires,token_type:'bearer',user:{id,role:'authenticated',is_anonymous:false}});
 if(url.pathname==='/auth/v1/logout'){logouts++;return new Response(null,{status:204})}
 throw Error('UNEXPECTED_SYNTHETIC_REQUEST');
};
const options={capacitor:{isNativePlatform:()=>true,getPlatform:()=> 'ios'},createClient,projectUrl:'https://localci.supabase.co',publishableKey:'sb_publishable_synthetic123',apiOrigin:'https://pilot.example.invalid',fetchImpl};
const idle=createNativeResidentRuntime(options);await idle.close();
const runtime=createNativeResidentRuntime(options);
try{
 assert.equal((await runtime.session.signIn('synthetic@example.invalid','synthetic-password')).status,'authenticated');
 assert.equal(queries,1);await runtime.close();assert.equal(logouts,1);
 console.log('PASS: real SDK resident login, isolated transport and session revocation with synthetic provider');
}finally{await runtime.close()}
