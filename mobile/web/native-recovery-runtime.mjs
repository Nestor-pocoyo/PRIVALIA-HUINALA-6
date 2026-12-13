// Composition for an explicit native shell. Dependencies and configuration are
// injected; this module does not activate the demonstration or connect itself.
// The secure plugin, app links and provider must be verified on each platform.
import {createNativeRecoveryStore} from './native-recovery-storage.mjs';
import {createRecoveryPkceStorage} from './recovery-pkce-storage.mjs';
import {createPasswordRecovery} from './password-recovery.mjs';
import {createRecoveryLinkHandler,attachRecoveryLinks} from './recovery-links.mjs';

export async function createNativeRecoveryRuntime({capacitor,secureStorage,whenUnlockedThisDeviceOnly,app,createClient,projectUrl,publishableKey,redirectUrl,storageKey,maxAgeMs=600000,fetchImpl=globalThis.fetch,onComplete,onError}={}){
 if(typeof createClient!=='function'||typeof fetchImpl!=='function')throw Error('INVALID_CONFIG');
 const secureStore=createNativeRecoveryStore({capacitor,secureStorage,whenUnlockedThisDeviceOnly});
 const storage=createRecoveryPkceStorage({secureStore,storageKey,maxAgeMs});
 await storage.purgeExpired();
 let auth,recovery,links,sessionObserver,sessionSeen=false;
 try{
  const boundedFetch=(input,options={})=>{
   const timeout=AbortSignal.timeout(10000),signal=options.signal?AbortSignal.any([options.signal,timeout]):timeout;
   return fetchImpl(input,{...options,signal});
  };
  const client=createClient(projectUrl,publishableKey,{auth:{flowType:'pkce',storageKey,storage,persistSession:true,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:boundedFetch}});
  auth=client?.auth;
  sessionObserver=auth?.onAuthStateChange?.((event,session)=>{
   if(event==='PASSWORD_RECOVERY'&&typeof session?.access_token==='string')sessionSeen=true;
   if(event==='SIGNED_OUT')sessionSeen=false;
  })?.data?.subscription;
  if(typeof sessionObserver?.unsubscribe!=='function')throw Error('INVALID_CONFIG');
  recovery=createPasswordRecovery({auth,projectUrl,publishableKey,redirectUrl,fetchImpl});
  const handler=createRecoveryLinkHandler({auth,recovery,redirectUrl});
  links=await attachRecoveryLinks({app,handler,onComplete,onError});
 }catch{
  let signoutFailed=false;
  if(sessionSeen)try{const result=await auth.signOut({scope:'local'});if(result?.error)signoutFailed=true}catch{signoutFailed=true}
  recovery?.close();sessionObserver?.unsubscribe();try{await auth?.dispose?.()}catch{}
  throw Error(signoutFailed?'RECOVERY_SIGNOUT_UNCONFIRMED':'RECOVERY_UNAVAILABLE');
 }
 let closed=false;
 return Object.freeze({recovery,async close(){
  if(closed)return;closed=true;
  let linkFailed=false;
  try{
   try{await links.close()}catch{linkFailed=true}
   // Preserve an outstanding verifier when leaving to open email. Once a
   // recovery session exists, revoke it before disposing this dedicated client.
   if(sessionSeen){
    try{const result=await auth.signOut({scope:'local'});if(result?.error)throw Error()}
    catch{throw Error('RECOVERY_SIGNOUT_UNCONFIRMED')}
   }
   if(linkFailed)throw Error('RECOVERY_UNAVAILABLE');
  }finally{recovery.close();sessionObserver.unsubscribe();await auth.dispose?.()}
 }});
}
