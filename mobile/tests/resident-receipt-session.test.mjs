import test from 'node:test';
import assert from 'node:assert/strict';
import {createResidentSession} from '../web/resident-session.mjs';
const H='10000000-0000-4000-8000-000000000001',R='30000000-0000-4000-8000-000000000001';
const pdf=new TextEncoder().encode('%PDF-1.4\nLAB');
const second={id:'10000000-0000-4000-8000-000000000002',street:'Synthetic',house_number:'2'};
async function setup(handler,extra=[]){
 const s=createResidentSession({auth:{async signInWithPassword(){return {data:{session:{access_token:'test.header.signature',expires_at:9999999999}}}},async signOut(){return {error:null}}},request:async(path,opts)=>{
  assert.equal(opts.headers.Authorization,'Bearer test.header.signature');
  if(path.endsWith('/homes'))return Response.json({homes:[{id:H,street:'Synthetic',house_number:'1'},...extra]});
  if(path.endsWith('/publication'))return Response.json({home_id:path.split('/')[4],source_status:'published_not_reconciled',payments:[]});
  return handler(path,opts);
 }});
 await s.signIn('test@example.invalid','synthetic');await s.selectHome(H);return s;
}
const pdfResponse=()=>new Response(pdf,{headers:{'content-type':'application/pdf','content-length':String(pdf.length)}});
test('receipt list and bounded download use only selected home and bearer',async()=>{
 const s=await setup(path=>path.endsWith('/receipts')?Response.json({home_id:H,receipts:[{receipt_id:R,home_id:H,folio:'LAB',availability:'unchecked'}]}):pdfResponse());
 assert.deepEqual(await s.listReceipts(),[{id:R,folio:'LAB'}]);assert.deepEqual(await s.downloadReceipt(R),pdf);
 await s.signOut();await assert.rejects(s.downloadReceipt(R),/AUTH_REQUIRED/);
});
test('download refuses malformed or oversized PDF',async()=>{
 for(const headers of [{'content-type':'text/html','content-length':String(pdf.length)},{'content-type':'application/pdf','content-length':'20971521'}]){
  const s=await setup(()=>new Response(pdf,{headers}));await assert.rejects(s.downloadReceipt(R),/INVALID_PDF/);
 }
});
test('in-flight download cannot survive logout',async()=>{
 let release;
 const s=await setup(()=>new Promise(r=>{release=r}));
 const pending=s.downloadReceipt(R);await s.signOut();release(pdfResponse());await assert.rejects(pending,/SESSION_CHANGED/);
});
test('sort receipts by issue date, using Monterrey time for timestamps',async()=>{
 const entry={home_id:H,receipt_id:R,folio:'A',availability:'unchecked'};
 let receipts=[{...entry,issued_at:'2026-02-02T02:00:00Z'},{...entry,receipt_id:H,folio:'B',issued_on:'2026-02-02'}];
 const s=await setup(()=>Response.json({home_id:H,receipts}));
 assert.deepEqual(await s.listReceipts(),[{id:H,folio:'B',date:'2026-02-02'},{id:R,folio:'A',date:'2026-02-01'}]);
 receipts=[{...entry,issued_on:'2026-02-30'}];
 await assert.rejects(s.listReceipts(),/INVALID_RESPONSE/);
});

for(const operation of ['listReceipts','downloadReceipt']){
 test(operation+' removes only a revoked home and clears its publication',async()=>{
  const s=await setup(()=>Response.json({error:'HOME_UNAVAILABLE'},{status:404}),[second]);
  await assert.rejects(s[operation](R),/HOME_UNAVAILABLE/);
  assert.deepEqual(s.state(),{status:'authenticated',homes:[second],selected:null,publication:null});
  await assert.rejects(s.selectHome(H),/HOME_UNAVAILABLE/);
  assert.equal((await s.selectHome(second.id)).publication.home_id,second.id);
 });
 test(operation+' preserves the authorized home when a document is unavailable',async()=>{
  for(const error of ['RECEIPT_UNAVAILABLE','NOT_FOUND']){
   const s=await setup(()=>Response.json({error},{status:404}),[second]);
   const before=s.state();
   await assert.rejects(s[operation](R),/RECEIPT_UNAVAILABLE/);
   assert.deepEqual(s.state(),before);
  }
 });
 test(operation+' ignores a late denial while parsing the response after a home switch',async()=>{
  const started=Promise.withResolvers(),body=Promise.withResolvers();
  const s=await setup(()=>({status:404,ok:false,json(){started.resolve();return body.promise}}),[second]);
  const pending=assert.rejects(s[operation](R),/SESSION_CHANGED/);
  await started.promise;
  const current=await s.selectHome(second.id);
  body.resolve({error:'HOME_UNAVAILABLE'});
  await pending;
  assert.deepEqual(s.state(),current);
 });
}
test('a denied receipt list invalidates a concurrent download for the revoked home',async()=>{
 const response=Promise.withResolvers();
 const s=await setup(path=>path.endsWith('/pdf')?response.promise:Response.json({error:'HOME_UNAVAILABLE'},{status:404}),[second]);
 const pending=assert.rejects(s.downloadReceipt(R),/SESSION_CHANGED/);
 await assert.rejects(s.listReceipts(),/HOME_UNAVAILABLE/);
 response.resolve(pdfResponse());
 await pending;
 assert.equal(s.state().publication,null);
});
