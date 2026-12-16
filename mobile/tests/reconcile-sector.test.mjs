import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileSectorPublication,assessHomeReconciliation} from '../backend/reconcile-sector.mjs';
const row=(home,overrides={})=>({home,date:'2026-01-02',movement_year:2026,folio:'1',concept:'Mensualidad',amount_cents:34000,status:'Aplicado',cover_year:2026,cover_month:1,...overrides});
const snap=(home,rows=[],complete=true)=>({home,rows,complete});
const reconcile=(sourceHomes,publishedHomes)=>reconcileSectorPublication({expectedHomes:['LAB-A','LAB-B'],sourceHomes,publishedHomes});
test('complete matched homes including explicitly empty records do not certify balances',()=>{
 const r=reconcile([snap('LAB-A',[row('LAB-A')]),snap('LAB-B')],[snap('LAB-A',[row('LAB-A',{folio:'001'})]),snap('LAB-B')]);
 assert.equal(r.status,'records_matched');assert.equal(r.matched_homes,2);assert.equal(r.totals.difference_cents,0);assert.equal(r.balances_verified,false);
});
test('missing or partial snapshots are not zero and excluded from comparable totals',()=>{
 const r=reconcile([snap('LAB-A',[row('LAB-A')]),snap('LAB-B',[row('LAB-B')],false)],[snap('LAB-A',[])]);
 assert.equal(r.status,'incomplete_evidence');assert.equal(r.comparable_homes,1);assert.equal(r.review_homes,1);assert.equal(r.incomplete_homes,1);
 assert.equal(r.homes[1].source_status,'partial');assert.equal(r.homes[1].publication_status,'missing');assert.equal(r.homes[1].reconciliation,null);
 assert.equal(r.totals.scope,'comparable_homes_only');assert.equal(r.totals.difference_cents,34000);
});
test('equal totals cannot conceal different concepts or folios across homes',()=>{
 const r=reconcile([snap('LAB-A',[row('LAB-A')]),snap('LAB-B',[row('LAB-B')])],[snap('LAB-A',[row('LAB-A',{concept:'Anualidad'})]),snap('LAB-B',[row('LAB-B',{folio:'2'})])]);
 assert.equal(r.totals.difference_cents,0);assert.equal(r.review_homes,2);assert.equal(r.status,'requires_review');
 assert.deepEqual(r.homes[0].reconciliation.changed[0].fields,['concept']);
 assert.equal(r.homes[1].reconciliation.missing.length,1);assert.equal(r.homes[1].reconciliation.extra.length,1);
});
test('reject unexpected, duplicate and cross-home snapshots including partial data',()=>{
 for(const entries of [[snap('LAB-X')],[snap('LAB-A'),snap('LAB-A')],[snap('LAB-A',[row('LAB-B')],false)],[{home:'LAB-A',rows:[]}],[snap('LAB-A',[row('LAB-A'),row('LAB-A',{folio:'01'})])]])assert.throws(()=>reconcile(entries,[]));
 assert.throws(()=>reconcileSectorPublication({expectedHomes:['LAB-A','LAB-A'],sourceHomes:[],publishedHomes:[]}),/DUPLICATE_HOME/);
});
test('monthly conflicts remain unresolved even when financial movements match',()=>{
 const data={home:'LAB-A',sourceRows:[row('LAB-A')],publishedRows:[row('LAB-A')],year:2026,control:Array(12).fill('PAGADO'),publishedMonths:Array(12).fill('Pagado')};
 data.control[0]='EN PROCESO';
 const r=assessHomeReconciliation({...data,confirmedFullMonths:[1]});
 assert.equal(r.records.record_status,'matched');assert.equal(r.unresolved_months,1);assert.equal(r.status,'requires_review');assert.equal(r.balance_cents,null);
 data.control[0]='PAGADO';
 const s=assessHomeReconciliation(data);assert.equal(s.status,'evidence_matched');assert.equal(s.balances_verified,false);
});

test('an absent slot on either side cannot certify annual evidence',()=>{
 const data={home:'LAB-A',year:2026,sourceRows:[],publishedRows:[],control:Array(12).fill('Pagado'),publishedMonths:Array(12).fill('Pagado')};
 assert.equal(assessHomeReconciliation(data).status,'evidence_matched');
 for(const field of ['control','publishedMonths']){
  for(let month=0;month<12;month++){
   const sample=structuredClone(data);
   delete sample[field][month];
   assert.throws(()=>assessHomeReconciliation(sample),{message:'INVALID_MONTHS'});
  }
 }
});
