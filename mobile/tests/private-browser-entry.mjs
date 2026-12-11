// Test entrypoint only. No keys, resident IDs, or tokens are persisted.
import {mountAuthenticatedResident} from './resident-private-runtime.mjs';
let access=null,epoch=0;
const post=(path,body,token)=>fetch(path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body),cache:'no-store',redirect:'error',credentials:'omit'});
const auth={
 async signInWithPassword({email,password}){
  const current=++epoch;access=null;
  const r=await post('/lab/sign-in',{email,password});
  if(!r.ok||current!==epoch)return {error:'AUTH_REQUIRED'};
  const session=await r.json();
  if(current!==epoch)return {error:'AUTH_REQUIRED'};
  access=session.access_token;return {data:{session}};
 },
 async signOut(){epoch++;const token=access;access=null;if(!token)return {error:null};const r=await post('/lab/sign-out',{},token);return {error:r.ok?null:'SIGNOUT_FAILED'}}
};
mountAuthenticatedResident(document.getElementById('app'),{auth,request:(path,opts)=>fetch(path,{...opts,credentials:'omit'}),year:2026});
