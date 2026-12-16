import test from 'node:test';
import assert from 'node:assert/strict';
import {demoResidentMonths,summarizeMonths,describeMonthly,receiptAvailabilityLabel} from '../web/resident-presentation.mjs';
test('demo data reconciles monthly applied cash and historical coverage',()=>{
 const rows=demoResidentMonths(),s=summarizeMonths(rows);
 assert.equal(rows.length,12);
 assert.equal(rows[10].coverage_status,'partial_payment');
 assert.equal(rows[10].outstanding_cents,26000);
 assert.equal(rows[0].applied_cents,0);
 assert.equal(rows[0].historical_coverage_cents,34000);
 assert.equal(s.covered,10);
 assert.equal(s.outstanding,60000);
 assert.equal(s.historical,54000);
 assert.equal(s.charges,s.applied+s.historical+s.outstanding);
});
test('presentation refuses misleading statuses and flags review/empty',()=>{
 const r=demoResidentMonths()[10];
 assert.throws(()=>describeMonthly({...r,coverage_status:'paid'}));
 assert.deepEqual(summarizeMonths([]),{status:'no_records',count:0});
 assert.equal(summarizeMonths([{...r,coverage_status:'review'}]).status,'review');
});
test('eligible metadata is not verified PDF availability',()=>{
 assert.equal(receiptAvailabilityLabel('unchecked'),'PDF por verificar');
 assert.equal(receiptAvailabilityLabel('unavailable'),'PDF no disponible');
 assert.equal(receiptAvailabilityLabel('verified'),'PDF verificado');
 assert.throws(()=>receiptAvailabilityLabel('eligible'));
});


test('a missing, duplicated or substituted summary cannot produce a balance',()=>{
 const rows=demoResidentMonths(), periods=rows.map(r=>r.period);
 for(const sample of [[],rows.slice(0,-1),[...rows,rows[11]],[...rows.slice(1),rows[1]],
  [{...rows[0],period:'2025-01-01'},...rows.slice(1)],
  [{...rows[0],outstanding_cents:1},...rows.slice(1)],[null,...rows.slice(1)]]){
  assert.deepEqual(summarizeMonths(sample,periods),{status:'review',count:sample.length});
 }
 assert.equal(summarizeMonths([...rows,rows[0]]).status,'review');
 assert.equal(summarizeMonths(rows,[...periods.slice(1),periods[1]]).status,'review');
});
test('an explicit partial calendar and reordered summaries preserve valid totals',()=>{
 const rows=demoResidentMonths(), periods=rows.map(r=>r.period);
 assert.deepEqual(summarizeMonths([...rows].reverse(),periods),summarizeMonths(rows));
 assert.equal(summarizeMonths(rows.slice(10),periods.slice(10)).outstanding,60000);
});
