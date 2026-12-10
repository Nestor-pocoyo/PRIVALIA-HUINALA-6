import test from 'node:test';
import assert from 'node:assert/strict';
import {quotePlan,maxOverdueMonths} from '../backend/regularization-policy.mjs';
test('calendar separates current monthly fee from overdue 2026 months',()=>{
  assert.equal(maxOverdueMonths('2026-01-01'),0);
  assert.equal(maxOverdueMonths('2026-12-09'),11);
  assert.equal(maxOverdueMonths('2027-01-01'),12);
  assert.throws(()=>maxOverdueMonths('2026-02-30'),/INVALID_DATE/);
});
test('quick plan and rounding follow public simulator',()=>{
  const q=quotePlan({months:7,payments:2,type:'quick',asOf:'2026-12-09'});
  assert.equal(q.discount,27.5);
  assert.equal(q.balance,172550);
  assert.equal(q.perPayment+q.lastPayment,q.balance);
});
test('installment limits and exact cents',()=>{
  const q=quotePlan({months:11,payments:13,type:'installment',asOf:'2026-12-09'});
  assert.equal(q.discount,15);
  assert.equal(q.balance,317900);
  assert.equal(q.perPayment*12+q.lastPayment,q.balance);
  assert.throws(()=>quotePlan({months:11,payments:14,type:'installment',asOf:'2026-12-09'}),/INVALID_PAYMENT_COUNT/);
  assert.equal(quotePlan({months:12,payments:14,type:'installment',asOf:'2027-01-01'}).payments,14);
});
test('reject invalid debt month or plan',()=>{
  assert.throws(()=>quotePlan({months:12,payments:1,type:'quick',asOf:'2026-12-09'}),/INVALID_OVERDUE_MONTHS/);
  assert.throws(()=>quotePlan({months:1,payments:2,type:'quick',asOf:'2026-12-09'}),/INVALID_PAYMENT_COUNT/);
});
