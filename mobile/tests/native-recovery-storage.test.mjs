import test from 'node:test';
import assert from 'node:assert/strict';
import {createNativeRecoveryStore} from '../web/native-recovery-storage.mjs';
import {createRecoveryPkceStorage} from '../web/recovery-pkce-storage.mjs';
const key='sector6-recovery-lab-code-verifier';
const capacitor={isNativePlatform:()=>true,getPlatform:()=> 'ios',isPluginAvailable:name=>name==='SecureStorage'};
test('uses native-only store, no iCloud sync and device-only keychain class',async()=>{
 const calls=[],plugin={async get(...a){calls.push(['get',...a]);return 'value'},async set(...a){calls.push(['set',...a])},async remove(...a){calls.push(['remove',...a])},async keys(sync){assert.equal(sync,false);return [key]}};
 const store=createNativeRecoveryStore({capacitor,secureStorage:plugin,whenUnlockedThisDeviceOnly:1});
 await store.setItem(key,'value');assert.equal(await store.getItem(key),'value');await store.removeItem(key);
 assert.deepEqual(calls,[['set',key,'value',false,false,1],['get',key,false,false],['remove',key,false]]);
 await assert.rejects(store.getItem('other'),/INVALID_STORAGE_KEY/);
});
test('rejects web fallback, missing plugin and storage errors',async()=>{
 const plugin={async get(){throw Error('sensitive OS detail')},async set(){},async remove(){},async keys(){return []}};
 assert.throws(()=>createNativeRecoveryStore({capacitor:{...capacitor,isNativePlatform:()=>false},secureStorage:plugin,whenUnlockedThisDeviceOnly:1}),/NATIVE_SECURE_STORAGE_REQUIRED/);
 assert.throws(()=>createNativeRecoveryStore({capacitor:{...capacitor,isPluginAvailable:()=>false},secureStorage:plugin,whenUnlockedThisDeviceOnly:1}),/NATIVE_SECURE_STORAGE_REQUIRED/);
 const store=createNativeRecoveryStore({capacitor,secureStorage:plugin,whenUnlockedThisDeviceOnly:1});
 await assert.rejects(store.getItem(key),{message:'SECURE_STORAGE_UNAVAILABLE'});
});
test('PKCE verifier survives reconstruction through the native adapter contract',async()=>{
 const values=new Map(),plugin={
  async set(k,v,convert,sync,access){assert.equal(sync,false);assert.equal(access,1);values.set(k,JSON.stringify(v))},
  async get(k,convert,sync){assert.equal(sync,false);return values.has(k)?JSON.parse(values.get(k)):null},
  async remove(k,sync){assert.equal(sync,false);return values.delete(k)},async keys(sync){assert.equal(sync,false);return [...values.keys()]}
 };
 const secureStore=createNativeRecoveryStore({capacitor,secureStorage:plugin,whenUnlockedThisDeviceOnly:1});
 const make=()=>createRecoveryPkceStorage({secureStore,storageKey:'sector6-recovery-lab',maxAgeMs:60000,now:()=>100000});
 await make().setItem(key,'synthetic-verifier');
 assert.equal(await make().getItem(key),'synthetic-verifier');
 await make().removeItem(key);assert.equal(values.size,0);
});
