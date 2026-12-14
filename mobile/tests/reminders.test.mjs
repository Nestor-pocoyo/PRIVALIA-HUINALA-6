import test from 'node:test';
import assert from 'node:assert/strict';
import {pendingReminders,reminderDates} from '../backend/reminders.mjs';
const bill={id:'q1',homeId:'A',kind:'monthly',period:'2026-12',status:'pending'};
const daily=(day,rows=[bill])=>pendingReminders(rows,new Date('2026-12-'+day+'T18:00Z'));
test('cutoff and local calendar',()=>{
 assert.deepEqual(['03','04','05','06','07','08'].map(d=>daily(d).length),[0,1,0,0,1,0]);
 assert.equal(pendingReminders([bill],new Date('2026-12-05T02:00Z')).length,1);
});
test('deduplicates by home, ignores settled or unknown records',()=>{
 assert.equal(daily('04',[bill,bill,{...bill,homeId:'B'},{...bill,id:'x',status:'paid'},{...bill,id:'y',status:null}]).length,2);
});
test('approved extension replaces original date',()=>{
 const rows=[{...bill,approvedExtension:'2026-12-15'}];
 assert.deepEqual(['04','07','12','15'].map(d=>daily(d,rows).length),[0,0,1,1]);
});
test('annual and installment dates cross months',()=>{
 assert.deepEqual(reminderDates('2024-03-02'),['2024-02-28','2024-03-02']);
 assert.throws(()=>reminderDates('2026-02-29'));
 for(const kind of ['annual','installment'])assert.equal(daily('29',[{...bill,kind,dueDate:'2027-01-01'}]).length,1);
});
