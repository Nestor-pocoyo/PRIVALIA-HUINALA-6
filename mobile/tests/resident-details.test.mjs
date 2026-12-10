import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createResidentGateway} from '../backend/resident-gateway.mjs';
import {createReceiptAvailability} from '../backend/receipt-availability.mjs';
const A='10000000-0000-4000-8000-000000000001',B='10000000-0000-4000-8000-000000000002',R='30000000-0000-4000-8000-000000000001';
const token='synthetic.header.signature',user={id:A,role:'authenticated',is_anonymous:false};
const monthly={charge_id:R,home_id:A,period:'2026-01-01',amount_cents:34000,applied_cents:8000,historical_coverage_cents:0,outstanding_cents:26000,coverage_status:'partial_payment'};
const payment={payment_id:R,home_id:A,paid_on:'2026-01-02',amount_cents:10000,status:'confirmed',applied_cents:8000,unapplied_cents:2000,application_status:'partially_applied'};
const meta={receipt_id:R,home_id:A,folio:'DEMO',issued_on:'2026-01-02',issued_at:null};
function mock(rows,homes=[{id:A}]){
 const calls=[],responses=[user,homes,rows];
 const gateway=createResidentGateway({projectUrl:'https://synthetic.supabase.co',publishableKey:'sb_publishable_synthetic12345',fetchImpl:async(url,opts)=>{calls.push({url,opts});assert.ok(responses.length);return {status:200,ok:true,json:async()=>responses.shift()}}});
 return {gateway,calls};
}
test('monthly partial payment, historical only and combined coverage preserve exact cents',async()=>{
 const rows=[monthly,{...monthly,charge_id:B,period:'2026-02-01',applied_cents:0,historical_coverage_cents:34000,outstanding_cents:0,coverage_status:'historical'},{...monthly,charge_id:A,period:'2026-03-01',applied_cents:14000,historical_coverage_cents:20000,outstanding_cents:0,coverage_status:'mixed'}];
 const {gateway,calls}=mock(rows);
 assert.deepEqual(await gateway.listMonthlyDetails(token,A),rows);
 assert.ok(calls[2].url.includes('home_id=eq.'+A));
 assert.equal(calls[2].opts.headers.Authorization,'Bearer '+token);
});
test('reject fake settled status, incorrect cents and cross-home details',async()=>{
 for(const row of [{...monthly,coverage_status:'paid'},{...monthly,outstanding_cents:0},{...monthly,home_id:B}]){
  const {gateway}=mock([row]);await assert.rejects(gateway.listMonthlyDetails(token,A),{message:'INVALID_MONTHLY_DETAIL'});
 }
});
test('payment application differs from monthly partial payment',async()=>{
 const {gateway}=mock([payment]);assert.deepEqual(await gateway.listPaymentDetails(token,A),[payment]);
 const bad=mock([{...payment,unapplied_cents:0}]);await assert.rejects(bad.gateway.listPaymentDetails(token,A),{message:'INVALID_PAYMENT_DETAIL'});
});
test('eligible receipt metadata cannot disclose object path',async()=>{
 const {gateway}=mock([{...meta,object_key:'ignore'}]);assert.deepEqual(await gateway.getEligibleReceipt(token,A,R),meta);
});
test('unavailable home stops before detail reads',async()=>{
 const {gateway,calls}=mock([],[]);await assert.rejects(gateway.listMonthlyDetails(token,A),{message:'HOME_UNAVAILABLE'});assert.equal(calls.length,2);
});
test('cancelled receipt or wrong ID fails closed',async()=>{
 for(const rows of [[],[{...meta,receipt_id:B}]]){
  const {gateway}=mock(rows);await assert.rejects(gateway.getEligibleReceipt(token,A,R));
 }
});
const bytes=Buffer.from('%PDF-1.4\nSYNTHETIC TEST ONLY\n%%EOF');
const manifest={receipt_id:R,object_key:'receipts/'+R+'.pdf',sha256:createHash('sha256').update(bytes).digest('hex'),byte_length:bytes.length};
function checker({m=manifest,body=bytes,deny=false,revoke=false}={}){
 const calls=[];
 const check=createReceiptAvailability({gateway:{async getEligibleReceipt(){calls.push('authorize');if(deny||revoke&&calls.filter(x=>x==='authorize').length>1)throw Error('ACCESS_DENIED');return meta}},lookupManifest:async(id)=>{calls.push('manifest');assert.equal(id,R);return m},readPrivateObject:async(key,limit)=>{calls.push('storage');assert.equal(key,manifest.object_key);assert.equal(limit,manifest.byte_length);return body}});
 return {check,calls};
}
test('available only after authorization, exact object size, PDF signature and digest',async()=>{
 const {check,calls}=checker();assert.deepEqual(await check(token,A,R),{receipt_id:R,folio:'DEMO',availability:'verified'});
 assert.deepEqual(calls,['authorize','manifest','storage','authorize']);
});
test('no manifest, missing object, altered PDF never reported available',async()=>{
 for(const opt of [{m:null},{body:null},{body:Buffer.alloc(bytes.length)},{body:Buffer.concat([bytes,Buffer.from('x')])}]){
  const {check}=checker(opt);assert.equal((await check(token,A,R)).availability,'unavailable');
 }
});
test('denied access never reads private object; revoked in flight never verifies',async()=>{
 const denied=checker({deny:true});await assert.rejects(denied.check(token,A,R),{message:'ACCESS_DENIED'});assert.deepEqual(denied.calls,['authorize']);
 const revoked=checker({revoke:true});await assert.rejects(revoked.check(token,A,R),{message:'ACCESS_DENIED'});
});
test('manifest path injection rejected before storage read',async()=>{
 const {check,calls}=checker({m:{...manifest,object_key:'../another.pdf'}});await assert.rejects(check(token,A,R),{message:'INVALID_MANIFEST'});assert.deepEqual(calls,['authorize','manifest']);
});
