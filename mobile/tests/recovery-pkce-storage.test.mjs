import test from 'node:test';
import assert from 'node:assert/strict';
import {createRecoveryPkceStorage} from '../web/recovery-pkce-storage.mjs';
const key='sector6-recovery-lab',verifier=key+'-code-verifier';
function fixture(){
 const stored=new Map();let clock=1000000;
 const secureStore={async getItem(k){return stored.get(k)??null},async setItem(k,v){stored.set(k,v)},async removeItem(k){stored.delete(k)},async listKeys(){return [...stored.keys()]}};
 const make=()=>createRecoveryPkceStorage({secureStore,storageKey:key,maxAgeMs:60000,now:()=>clock});
 return {stored,make,advance:n=>{clock+=n}};
}
test('only the verifier survives reconstruction; session data stays in memory',async()=>{
 const f=fixture(),a=f.make();
 await a.setItem(key,'synthetic-session');await a.setItem(verifier,'synthetic-verifier');
 assert.equal(await a.getItem(key),'synthetic-session');assert.equal(f.stored.has(key),false);
 const b=f.make();assert.equal(await b.getItem(key),null);assert.equal(await b.getItem(verifier),'synthetic-verifier');
 await b.removeItem(verifier);assert.equal(await b.getItem(verifier),null);
});
test('SDK flow slots and index remain available after reconstruction',async()=>{
 const f=fixture(),a=f.make(),slot=key+'-flow-abcdef1234567890-code-verifier',index=key+'-flows-code-verifier';
 await a.setItem(slot,'synthetic-slot');await a.setItem(index,'synthetic-index');
 const b=f.make();assert.equal(await b.getItem(slot),'synthetic-slot');assert.equal(await b.getItem(index),'synthetic-index');
});
test('expired, malformed or clock-reversed verifier is removed',async()=>{
 const f=fixture(),s=f.make();await s.setItem(verifier,'synthetic');
 f.advance(60001);assert.equal(await s.getItem(verifier),null);assert.equal(f.stored.has(verifier),false);
 f.stored.set(verifier,'not-json');assert.equal(await s.getItem(verifier),null);
 await s.setItem(verifier,'synthetic');f.advance(-1);assert.equal(await s.getItem(verifier),null);
});
test('unsupported flow keys, unsafe namespaces and unavailable secure storage fail closed',async()=>{
 const f=fixture(),s=f.make();await assert.rejects(s.setItem(key+'-flow-x-code-verifier','x'),/UNSUPPORTED_RECOVERY_FLOW/);
 await assert.rejects(s.getItem('other-code-verifier'),/INVALID_STORAGE_KEY/);
 assert.throws(()=>createRecoveryPkceStorage({secureStore:{},storageKey:key,maxAgeMs:60000}),/INVALID_CONFIG/);
 assert.throws(()=>createRecoveryPkceStorage({secureStore:{getItem(){},setItem(){},removeItem(){}},storageKey:'other',maxAgeMs:60000}),/INVALID_CONFIG/);
 const broken=createRecoveryPkceStorage({secureStore:{async getItem(){throw Error('private')},async setItem(){throw Error('private')},async removeItem(){}},storageKey:key,maxAgeMs:60000});
 await assert.rejects(broken.getItem(verifier));await assert.rejects(broken.setItem(verifier,'synthetic'));
});
test('startup purge removes expired verifiers only and preserves active and unrelated data',async()=>{
 const f=fixture(),s=f.make(),expired=key+'-flow-abcdef1234567890-code-verifier',active=key+'-flow-abcdef1234567891-code-verifier';
 await s.setItem(expired,'old');f.advance(30000);await s.setItem(active,'current');f.stored.set('other-key','untouched');f.stored.set(key+'x-flow-abcdef1234567890-code-verifier','other namespace');f.advance(30001);
 await s.purgeExpired();assert.equal(f.stored.has(expired),false);assert.equal(await s.getItem(active),'current');assert.equal(f.stored.get('other-key'),'untouched');assert.equal(f.stored.get(key+'x-flow-abcdef1234567890-code-verifier'),'other namespace');
});
test('startup purge fails closed when secure key enumeration is unavailable',async()=>{
 const store=createRecoveryPkceStorage({secureStore:{async getItem(){},async setItem(){},async removeItem(){}},storageKey:key,maxAgeMs:60000});
 await assert.rejects(store.purgeExpired(),/SECURE_STORAGE_UNAVAILABLE/);
});
