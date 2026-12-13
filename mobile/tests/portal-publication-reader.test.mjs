import test from 'node:test';
import assert from 'node:assert/strict';
import {createPortalPublicationReader} from '../backend/portal-publication-reader.mjs';
const U='00000000-0000-4000-8000-000000000001',H='10000000-0000-4000-8000-000000000001',B='10000000-0000-4000-8000-000000000002';
const row={source_key:'SYNTHETIC',folio:'F1',payment_date:'2026-01-02',cover_year:2026,cover_month:1,concept:'Mensualidad',amount:'80.00',status:'Aplicado',receipt_linked:true,receipt_path:'private/never-return.pdf'};
const p={home_id:H,published_at:'2026-12-01T00:00:00Z',monthly_status:{'2026-01':'Pagado','2026-02':'Unknown'},payment_count:1,payments:[row]};
function fixture(publication=p,denied=false){
 const calls=[];
 const reader=createPortalPublicationReader({gateway:{async verifyIdentity(token){calls.push('auth');assert.equal(token,'synthetic');if(denied)throw Error('ACCESS_DENIED');return {id:U}}},db:{async query(sql,args){calls.push('db');assert.equal(sql,'select sector6_internal.read_portal_publication($1::uuid,$2::uuid) as publication');assert.deepEqual(args,[U,H]);return {rows:[{publication}]}}}});
 return {reader,calls};
}
test('authenticated read projects publication without private file path or false reconciliation',async()=>{
 const f=fixture(),out=await f.reader('synthetic',H);
 assert.deepEqual(f.calls,['auth','db']);assert.equal(out.payments[0].amount_cents,8000);assert.equal(out.payments[0].receipt_availability,'unchecked');assert.equal(out.monthly_status['2026-02'],'Sin dato');assert.equal(out.source_status,'published_not_reconciled');assert.ok(!JSON.stringify(out).includes('private/'));
});
test('unauthorized token stops before SQL',async()=>{const f=fixture(p,true);await assert.rejects(f.reader('synthetic',H),{message:'ACCESS_DENIED'});assert.deepEqual(f.calls,['auth'])});
test('no membership and wrong home fail closed',async()=>{
 for(const x of [null,{...p,home_id:B}]){const f=fixture(x);await assert.rejects(f.reader('synthetic',H))}
});
test('reject invalid monetary values, conflicting receipt link and truncated publication',async()=>{
 for(const x of [{...p,payments:[{...row,amount:'80.001'}]},{...p,payments:[{...row,status:'Cancelado'}]},{...p,payment_count:501,payments:null},{...p,payment_count:2}]){const f=fixture(x);await assert.rejects(f.reader('synthetic',H))}
});
test('unrecognized statuses and invalid source metadata never become published facts',async()=>{
 for(const change of [{status:'Unknown',receipt_linked:false},{payment_date:'2026-02-30'},{cover_month:13},{cover_year:1900},{concept:'X'.repeat(161)},{folio:{}}]){
  const f=fixture({...p,payments:[{...row,...change}]});
  await assert.rejects(f.reader('synthetic',H),{message:'INVALID_PUBLICATION'});
 }
});
