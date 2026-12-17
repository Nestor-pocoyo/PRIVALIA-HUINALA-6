import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileHomePublication,reviewMonthlyEvidence} from '../backend/reconcile-publication.mjs';
const base={home:'LAB-A',date:'2026-12-02',movement_year:2026,folio:'001',concept:'Mensualidad',amount_cents:34000,status:'Aplicado',cover_year:2026,cover_month:12};
const audit=(sourceRows,publishedRows)=>reconcileHomePublication({home:'LAB-A',sourceRows,publishedRows});
test('all recognized payment states compare consistently and only applied payments count',()=>{
 for(const status of ['Aplicado','Cancelado','Pendiente','No reconocido']){
  const upper={...base,status:' '+status.toUpperCase()+' '};
  for(const other of [upper,{...base,status},{...base,status:status.toLowerCase()}]){
   const r=audit([upper],[other]);
   assert.equal(r.record_status,'matched');
   const expected=status==='Aplicado'?34000:0;
   assert.equal(r.source_applied_cents,expected);
   assert.equal(r.published_applied_cents,expected);
  }
 }
});
test('a cancellation still differs from an applied payment after case normalization',()=>{
 const r=audit([{...base,status:'APLICADO'}],[{...base,status:'cancelado'}]);
 assert.equal(r.record_status,'requires_review');
 assert.deepEqual(r.changed[0].fields,['status']);
 assert.equal(r.difference_cents,34000);
});
test('unknown payment states cannot reconcile even when identical on both sides',()=>{
 for(const status of ['Pagado','No aplicado','',null]){
  const row={...base,status};
  for(const [source,published] of [[row,row],[base,row],[row,base]]){
   assert.throws(()=>audit([source],[published]),{message:'INVALID_ROW'});
  }
 }
});
test('matches padded numeric folio without altering concept or amounts',()=>{
 const r=audit([base],[{...base,folio:'1'}]);assert.equal(r.matched,1);assert.equal(r.record_status,'matched');assert.equal(r.difference_cents,0);
});
test('separates missing cash, zero historical evidence, changed concept and extra records',()=>{
 const r=audit([base,{...base,folio:'2'},{...base,folio:'3',amount_cents:0,concept:'Anualidad',cover_month:null}],[{...base,concept:'Mes adelantado'},{...base,folio:'4',amount_cents:100}]);
 assert.equal(r.record_status,'requires_review');assert.deepEqual(r.changed[0].fields,['concept']);assert.equal(r.missing[1].classification,'zero_amount_requires_coverage_review');assert.equal(r.extra.length,1);assert.equal(r.difference_cents,33900);
});
test('rejects duplicate folios, cross-home data, bad dates and fractional cents',()=>{
 for(const source of [[base,{...base,folio:'1'}],[{...base,home:'LAB-B'}],[{...base,date:'2026-02-30'}],[{...base,amount_cents:1.5}]]){
  assert.throws(()=>audit(source,[]));
 }
});
test('unresolved monthly states are not debts or paid solely because cloud says paid',()=>{
 const control=Array(12).fill('EN PROCESO');control[11]='PAGADO';
 const result=reviewMonthlyEvidence({year:2026,control,published:Array(12).fill('Pagado'),confirmedFullMonths:[3]});
 assert.equal(result[0].status,'source_unresolved');assert.equal(result[2].status,'payment_evidence_source_unresolved');assert.equal(result[11].status,'matched_covered');
});
test('conflicting evidence for pending month never becomes matched pending',()=>{
 const control=Array(12).fill('PENDIENTE'),published=Array(12).fill('Pendiente');
 const r=reviewMonthlyEvidence({year:2026,control,published,confirmedFullMonths:[1]});assert.equal(r[0].status,'requires_review');assert.equal(r[1].status,'matched_pending');
});
