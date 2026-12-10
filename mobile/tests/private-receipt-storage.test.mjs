import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createPrivateReceiptAdapters,createPrivateReceiptCheck} from '../backend/private-receipt-storage.mjs';
const R='30000000-0000-4000-8000-000000000001',H='10000000-0000-4000-8000-000000000001',T='test.header.signature';
const bytes=new TextEncoder().encode('%PDF-1.4\nSYNTHETIC ONLY\n%%EOF');
const manifest={receipt_id:R,object_key:'receipts/'+R+'.pdf',sha256:createHash('sha256').update(bytes).digest('hex'),byte_length:String(bytes.length)};
const meta={receipt_id:R,home_id:H,folio:'SYNTHETIC',issued_on:'2026-01-01',issued_at:null};
const response=(body=bytes,opts={})=>new Response(body,{headers:{'content-type':'application/pdf'},...opts});
function fixture({rows=[manifest],res=()=>response(),deny=false,revoke=false}={}){
 const calls=[];
 const config={
  projectUrl:'https://synthetic.supabase.co',publishableKey:'sb_publishable_synthetic12345',bucket:'sector6-test',
  manifestDb:{async query(sql,args){calls.push('manifest');assert.ok(sql.includes('where receipt_id=$1::uuid'));assert.deepEqual(args,[R]);return {rows}}},
  async getStorageAccessToken(){calls.push('storage-token');return T},
  async fetchImpl(url,opts){calls.push('storage');assert.equal(url,'https://synthetic.supabase.co/storage/v1/object/authenticated/sector6-test/'+manifest.object_key);assert.equal(opts.headers.Authorization,'Bearer '+T);assert.equal(opts.redirect,'error');assert.equal(opts.cache,'no-store');return res()},
  gateway:{async getEligibleReceipt(){calls.push('authorize');if(deny||revoke&&calls.filter(x=>x==='authorize').length>1)throw Error('ACCESS_DENIED');return meta}}
 };
 return {config,calls,check:createPrivateReceiptCheck(config),adapters:createPrivateReceiptAdapters(config)};
}
test('actual adapter composition verifies bytes and rechecks resident authorization',async()=>{
 const f=fixture();
 assert.deepEqual(await f.check(T,H,R),{receipt_id:R,folio:'SYNTHETIC',availability:'verified'});
 assert.deepEqual(f.calls,['authorize','manifest','storage-token','storage','authorize']);
});
test('missing manifest or object is unavailable; no fabricated receipt',async()=>{
 for(const opt of [{rows:[]},{res:()=>response(null,{status:404})}]){
  const f=fixture(opt);assert.equal((await f.check(T,H,R)).availability,'unavailable');
 }
});
test('unauthorized resident never accesses manifest or storage',async()=>{
 const f=fixture({deny:true});
 await assert.rejects(f.check(T,H,R),{message:'ACCESS_DENIED'});
 assert.deepEqual(f.calls,['authorize']);
});
test('revocation during read denies result',async()=>{
 const f=fixture({revoke:true});await assert.rejects(f.check(T,H,R),{message:'ACCESS_DENIED'});
});
test('hash mismatch does not confirm availability',async()=>{
 const altered=bytes.slice();altered[9]^=1;
 const f=fixture({res:()=>response(altered)});assert.equal((await f.check(T,H,R)).availability,'unavailable');
});
test('stream limit cancels oversized stream before retaining oversized body',async()=>{
 let cancelled=false;
 const f=fixture({res:()=>response(new ReadableStream({
  start(c){c.enqueue(bytes);c.enqueue(new Uint8Array(1))},cancel(){cancelled=true}
 }))});
 await assert.rejects(f.check(T,H,R),{message:'OBJECT_SIZE_MISMATCH'});
 assert.equal(cancelled,true);
});
test('truncated, wrong content type or declared length rejected',async()=>{
 for(const [res,message] of [
  [()=>response(bytes.subarray(0,bytes.length-1)),'OBJECT_SIZE_MISMATCH'],
  [()=>response(bytes,{headers:{'content-type':'text/html'}}),'OBJECT_METADATA_MISMATCH'],
  [()=>response(bytes,{headers:{'content-type':'application/pdf','content-length':String(bytes.length+1)}}),'OBJECT_METADATA_MISMATCH']
 ]){
  const f=fixture({res});await assert.rejects(f.check(T,H,R),{message});
 }
});
test('storage authorization and upstream errors are not confused with missing PDFs',async()=>{
 for(const [status,message] of [[403,'STORAGE_ACCESS_DENIED'],[500,'STORAGE_UNAVAILABLE'],[206,'STORAGE_UNAVAILABLE'],[302,'STORAGE_UNAVAILABLE']]){
  const f=fixture({res:()=>response(null,{status})});await assert.rejects(f.check(T,H,R),{message});
 }
});
test('invalid manifest and object path fail before storage request',async()=>{
 const f=fixture({rows:[{...manifest,object_key:'../private.pdf'}]});
 await assert.rejects(f.check(T,H,R),{message:'INVALID_MANIFEST'});assert.deepEqual(f.calls,['authorize','manifest']);
 await assert.rejects(f.adapters.readPrivateObject('../private.pdf',bytes.length),{message:'INVALID_OBJECT_REQUEST'});
 await assert.rejects(f.adapters.readPrivateObject(manifest.object_key,21*1024*1024),{message:'INVALID_OBJECT_REQUEST'});
});
test('reject arbitrary origin, secret key or nonproject bucket',()=>{
 const {config}=fixture();
 for(const opts of [{projectUrl:'https://synthetic.supabase.co.evil.invalid'},{projectUrl:'https://synthetic.supabase.co/path'},{publishableKey:'sb_secret_synthetic12345'},{bucket:'public'}]){
  assert.throws(()=>createPrivateReceiptAdapters({...config,...opts}),{message:'INVALID_CONFIG'});
 }
});
