// Explicit native-only composition; no endpoint, credentials or UI are activated
// by importing this module. Resident tokens remain in the SDK's memory storage.
import {createPilotTransport} from './pilot-transport.mjs';
import {createResidentSession} from './resident-session.mjs';

export function createNativeResidentRuntime({capacitor,createClient,projectUrl,publishableKey,apiOrigin,fetchImpl=globalThis.fetch}={}){
 if(!capacitor?.isNativePlatform?.()||!['android','ios'].includes(capacitor.getPlatform?.()))throw Error('NATIVE_PLATFORM_REQUIRED');
 if(typeof createClient!=='function'||typeof fetchImpl!=='function')throw Error('INVALID_CONFIG');
 try{
  const url=new URL(projectUrl);
  if(url.protocol!=='https:'||!/^([a-z0-9]+)\.supabase\.co$/.test(url.hostname)||url.port||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error();
 }catch{throw Error('INVALID_CONFIG')}
 if(typeof publishableKey!=='string'||!/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(publishableKey))throw Error('INVALID_CONFIG');
 const request=createPilotTransport({apiOrigin,fetchImpl});
 const boundedFetch=(input,options={})=>{
  const timeout=AbortSignal.timeout(10000),signal=options.signal?AbortSignal.any([options.signal,timeout]):timeout;
  return fetchImpl(input,{...options,signal});
 };
 let auth,session;
 try{
  auth=createClient(projectUrl,publishableKey,{auth:{storageKey:'sector6-resident-memory',persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:boundedFetch}})?.auth;
  if(typeof auth?.dispose!=='function')throw Error();
  session=createResidentSession({auth,request});
 }catch{
  try{Promise.resolve(auth?.dispose?.()).catch(()=>{})}catch{}
  throw Error('RESIDENT_UNAVAILABLE');
 }
 let closed=false,closing;
 const open=()=>{if(closed)throw Error('RESIDENT_CLOSED')};
 const facade=Object.freeze({
  state(){open();return session.state()},
  signIn(...args){open();return session.signIn(...args)},
  signOut(){open();return session.signOut()},
  refreshHomes(){open();return session.refreshHomes()},
  selectHome(...args){open();return session.selectHome(...args)},
  listReceipts(){open();return session.listReceipts()},
  downloadReceipt(...args){open();return session.downloadReceipt(...args)}
 });
 return Object.freeze({session:facade,close(){
  if(closing)return closing;
  closed=true;
  closing=(async()=>{
   let failed=false;
   try{await session.signOut()}catch{failed=true}
   try{await auth.dispose()}catch{failed=true}
   if(failed)throw Error('RESIDENT_SIGNOUT_UNCONFIRMED');
  })();
  return closing;
 }});
}
