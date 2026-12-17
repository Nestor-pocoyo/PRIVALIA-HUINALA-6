import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {createReceiptDownload} from '../backend/receipt-download.mjs';
import {createResidentHttpHandler} from '../backend/resident-http.mjs';
const H='10000000-0000-4000-8000-000000000001',R='30000000-0000-4000-8000-000000000001',T='test.header.signature';
const bytes=Buffer.from('%PDF-1.4\n% synthetic only\n%%EOF');
const manifest={receipt_id:R,object_key:'receipts/'+R+'.pdf',byte_length:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
function fixture({revoke=false,change=false,corrupt=false}={}){
 const calls=[];let count=0,reads=0;
 const gateway={async listHomes(){return []},async getEligibleReceipt(token,home,receipt){calls.push('auth');if(token!==T||home!==H||receipt!==R||revoke&&++count>1)throw Error('HOME_UNAVAILABLE');return {home_id:H,receipt_id:R,folio:'SYNTHETIC',issued_on:'2026-01-01',issued_at:null}}};
 const download=createReceiptDownload({gateway,async lookupManifest(){calls.push('manifest');return change&&++reads>1?{...manifest,sha256:'0'.repeat(64)}:manifest},async readPrivateObject(){calls.push('storage');return corrupt?Buffer.alloc(bytes.length):bytes}});
 return {gateway,download,calls};
}
test('download returns original bytes only after manifest and authorization rechecks',async()=>{const f=fixture();assert.deepEqual(await f.download(T,H,R),bytes);assert.deepEqual(f.calls,['auth','manifest','storage','manifest','auth'])});
test('denies cross-home before storage; denies revocation, corruption and changed manifest',async()=>{
 const f=fixture();await assert.rejects(f.download(T,'10000000-0000-4000-8000-000000000002',R));assert.deepEqual(f.calls,['auth']);
 for(const opt of [{revoke:true},{change:true},{corrupt:true}])await assert.rejects(fixture(opt).download(T,H,R));
});
test('HTTP PDF response requires bearer, no caching, no storage path; disabled route is absent',async()=>{
 const f=fixture(),srv=createServer(createResidentHttpHandler({gateway:f.gateway,readPublication:async()=>({}),downloadReceipt:f.download}));
 await new Promise(r=>srv.listen(0,'127.0.0.1',r));const path='http://127.0.0.1:'+srv.address().port+'/v1/resident/homes/'+H+'/receipts/'+R+'/pdf';
 try{
  assert.equal((await fetch(path)).status,401);assert.deepEqual(f.calls,[]);
  const res=await fetch(path,{headers:{Authorization:'Bearer '+T}});assert.equal(res.status,200);assert.equal(res.headers.get('content-type'),'application/pdf');assert.match(res.headers.get('cache-control'),/no-store/);assert.match(res.headers.get('content-disposition'),/attachment/);assert.deepEqual(Buffer.from(await res.arrayBuffer()),bytes);
  assert.equal((await fetch(path.replace(H,'10000000-0000-4000-8000-000000000002'),{headers:{Authorization:'Bearer '+T}})).status,404);
 }finally{srv.closeAllConnections();await new Promise(r=>srv.close(r))}
});
test('private listing rechecks membership and suppresses foreign and duplicate metadata',async()=>{
 const entry={home_id:H,receipt_id:R,folio:'LAB-A',issued_on:'2026-02-01',issued_at:null,object_key:'internal'};
 let linked=true,rows=[entry];
 const gateway={async listEligibleReceipts(){return rows},async listHomes(){return linked?[{id:H}]:[]}};
 const server=createServer(createResidentHttpHandler({gateway,readPublication:async()=>({}),downloadReceipt:async()=>bytes}));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const read=()=>fetch('http://127.0.0.1:'+server.address().port+'/v1/resident/homes/'+H+'/receipts',{headers:{Authorization:'Bearer '+T}});
 try{
  const response=await read();
  assert.equal(response.status,200);
  assert.match(response.headers.get('cache-control'),/no-store/);
  const data=await response.json();
  assert.equal(data.receipts[0].issued_on,entry.issued_on);
  assert.equal(data.receipts[0].object_key,undefined);
  for(const [allowed,items,status] of [[false,[entry],404],[true,[{...entry,home_id:R}],404],[true,[entry,entry],503]]){
   linked=allowed;rows=items;
   const rejected=await read();
   assert.equal(rejected.status,status);
   assert.doesNotMatch(await rejected.text(),/LAB-A|internal/);
  }
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
});
