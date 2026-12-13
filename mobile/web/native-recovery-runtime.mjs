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
 let auth,recovery,links;
 try{
  const client=createClient(projectUrl,publishableKey,{auth:{flowType:'pkce',storageKey,storage,persistSession:true,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:fetchImpl}});
  auth=client?.auth;
  recovery=createPasswordRecovery({auth,projectUrl,publishableKey,redirectUrl,fetchImpl});
  const handler=createRecoveryLinkHandler({auth,recovery,redirectUrl});
  links=await attachRecoveryLinks({app,handler,onComplete,onError});
 }catch{
  recovery?.close();try{await auth?.dispose?.()}catch{}
  throw Error('RECOVERY_UNAVAILABLE');
 }
 let closed=false;
 return Object.freeze({recovery,async close(){
  if(closed)return;closed=true;
  try{await links.close()}finally{recovery.close();await auth.dispose?.()}
 }});
}
