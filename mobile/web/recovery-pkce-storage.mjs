// Inject a trusted OS-backed secure store. Never use localStorage as the secure store.
// The SDK recovery instance must use persistSession:true with this storage and the
// identical storageKey. Only the PKCE verifier is durable; sessions stay in memory.
export function createRecoveryPkceStorage({secureStore,storageKey,maxAgeMs,now=()=>Date.now()}={}){
 if(typeof secureStore?.getItem!=='function'||typeof secureStore?.setItem!=='function'||typeof secureStore?.removeItem!=='function'||typeof storageKey!=='string'||!/^sector6-recovery-[a-z0-9_-]{1,48}$/.test(storageKey)||!Number.isSafeInteger(maxAgeMs)||maxAgeMs<60000||maxAgeMs>86400000||typeof now!=='function')throw Error('INVALID_CONFIG');
 const memory=new Map(),verifierKey=storageKey+'-code-verifier',indexKey=storageKey+'-flows-code-verifier';
 function kind(key){
  if(typeof key!=='string'||!key.startsWith(storageKey)||key.length>200)throw Error('INVALID_STORAGE_KEY');
  if(key===verifierKey||key===indexKey||/^\-flow\-[A-Za-z0-9_-]{8,64}\-code\-verifier$/.test(key.slice(storageKey.length)))return 'verifier';
  if(key.endsWith('-code-verifier'))throw Error('UNSUPPORTED_RECOVERY_FLOW');
  return 'memory';
 }
 async function getItem(key){
   if(kind(key)==='memory')return memory.get(key)??null;
   const raw=await secureStore.getItem(key);if(raw===null||raw===undefined)return null;
   let data;try{data=JSON.parse(raw)}catch{await secureStore.removeItem(key);return null}
   const time=now();
   if(!data||typeof data.value!=='string'||!data.value||data.value.length>2048||!Number.isSafeInteger(data.createdAt)||!Number.isSafeInteger(time)||time<data.createdAt||time-data.createdAt>maxAgeMs){
    await secureStore.removeItem(key);return null;
   }
   return data.value;
 }
 return Object.freeze({
  getItem,
  async purgeExpired(){
   if(typeof secureStore.listKeys!=='function')throw Error('SECURE_STORAGE_UNAVAILABLE');
   const keys=await secureStore.listKeys();
   if(!Array.isArray(keys)||keys.length>10000||keys.some(k=>typeof k!=='string'))throw Error('SECURE_STORAGE_UNAVAILABLE');
   for(const key of keys){
    if(key===verifierKey||key===indexKey||key.startsWith(storageKey+'-flow-')){
     if(kind(key)==='verifier')await getItem(key);
    }
   }
  },
  async setItem(key,value){
   const destination=kind(key);
   if(typeof value!=='string'||value.length>16384)throw Error('INVALID_STORAGE_VALUE');
   if(destination==='memory'){memory.set(key,value);return}
   const time=now();if(!value||value.length>2048||!Number.isSafeInteger(time))throw Error('INVALID_STORAGE_VALUE');
   await secureStore.setItem(key,JSON.stringify({value,createdAt:time}));
  },
  async removeItem(key){if(kind(key)==='memory'){memory.delete(key);return}await secureStore.removeItem(key)}
 });
}
