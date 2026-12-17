import test from 'node:test';
import assert from 'node:assert/strict';
import {createResidentSession} from '../web/resident-session.mjs';
const H='10000000-0000-4000-8000-000000000001',R='30000000-0000-4000-8000-000000000001';
const pdf=new TextEncoder().encode('%PDF-1.4\nLAB');
async function setup(handler){
 const s=createResidentSession({auth:{async signInWithPassword(){return {data:{session:{access_token:'test.header.signature',expires_at:9999999999}}}},async signOut(){return {error:null}}},request:async(path,opts)=>{
  assert.equal(opts.headers.Authorization,'Bearer test.header.signature');
  if(path.endsWith('/homes'))return Response.json({homes:[{id:H,street:'Synthetic',house_number:'1'}]});
  if(path.endsWith('/publication'))return Response.json({home_id:H,source_status:'published_not_reconciled',payments:[]});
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
