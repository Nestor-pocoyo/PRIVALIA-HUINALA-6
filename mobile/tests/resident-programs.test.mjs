import test from 'node:test';
import assert from 'node:assert/strict';
import {projectPrograms} from '../backend/resident-programs.mjs';
import {privateResidentView} from '../web/resident-private-view.mjs';
const scope={homeId:'A',userId:'U',publishedAt:'2026-12-01T12:00:00Z',instant:new Date('2026-12-04T20:00Z')};
const base={home_id:'A',status:'pending',amount_cents:34000,due_date:'2026-12-07'};
const source=()=>({home_id:'A',published_at:scope.publishedAt,
 annual:{...base,year:2027,amount_cents:350000,due_date:'2027-01-15'},
 monthly:[{...base,period:'2026-12'}],installments:[{...base,number:1}],
 requests:[{...base,user_id:'U',folio:'LAB-12',kind:'extension',secret:'discard'}]});
test('local notices use approved dates, skip covered charges and omit private fields',()=>{
 const s=source();
 const p=projectPrograms(s,scope);
 assert.equal(p.annual.amount_cents,350000);
 assert.deepEqual(p.notices.map(n=>n.kind),['installment','monthly']);
 assert.deepEqual(p.requests,[{folio:'LAB-12',kind:'extension',status:'pending'}]);
 s.monthly[0].approved_extension='2026-12-20';s.installments[0].status='paid';
 assert.deepEqual(projectPrograms(s,scope).notices,[]);
 for(const day of [17,20])assert.deepEqual(projectPrograms(s,{...scope,instant:new Date('2026-12-'+day+'T20:00Z')}).notices,[{kind:'monthly',due:'2026-12-20'}]);
});
test('annual window follows Monterrey and suppresses settled reminders',()=>{
 const s=source(),at=iso=>projectPrograms(s,{...scope,instant:new Date(iso)});
 assert.equal(at('2026-12-01T01:00Z').annual,null);
 assert.equal(at('2027-01-12T18:00Z').notices[0].kind,'annual');
 s.annual.status='paid';
 assert.equal(at('2027-01-15T18:00Z').notices.length,0);
 assert.equal(at('2027-02-01T18:00Z').annual,null);
});
test('twelve installments accepted, thirteenth rejected',()=>{
 const s=source();
 s.installments=Array.from({length:12},(_,i)=>({...base,number:i+1,due_date:'2027-'+String(i+1).padStart(2,'0')+'-07'}));
 assert.equal(projectPrograms(s,scope).installments.length,12);
 s.installments.push({...base,number:13,due_date:'2028-01-07'});
 assert.throws(()=>projectPrograms(s,scope));
});
for(const [label,mutate] of [
 ['user',s=>s.requests[0].user_id='V'],['home',s=>s.annual.home_id='B'],['version',s=>s.published_at='old'],
 ['number',s=>s.installments[0].number=2],['date',s=>s.annual.due_date='2027-02-29'],
 ['duplicate',s=>s.monthly.push(s.monthly[0])],['amount',s=>s.annual.amount_cents=0]
])test('reject invalid program '+label,()=>{const s=source();mutate(s);assert.throws(()=>projectPrograms(s,scope))});
test('view rejects stale program data after changing homes',()=>{
 const publication={home_id:'B',source_status:'published_not_reconciled',monthly_status:{},payments:[],published_at:scope.publishedAt,programs:projectPrograms(source(),scope)};
 assert.throws(()=>privateResidentView({status:'authenticated',homes:[{id:'B'}],selected:'B',publication},2026),/INVALID_PRIVATE_VIEW/);
});
test('feed contains only current public text, newest first, without internal data',()=>{
 const post={kind:'notice',title:'Aviso',description:'Texto',state:'published',published_at:'2026-12-01T12:00:00Z'};
 const posts=[{...post,id:'a',private:'omit'},{...post,id:'b',state:'withdrawn'},{...post,id:'c',state:'draft'},
  {...post,id:'d',published_at:'2026-12-15T12:00:00Z'},{...post,id:'e',title:'Obra',kind:'improvement',published_at:'2026-12-02T12:00:00Z'}];
 const out=projectPrograms({...source(),posts},scope);
 assert.deepEqual(out.posts.map(p=>p.title),['Obra','Aviso']);
 assert.deepEqual(Object.keys(out.posts[1]),['kind','title','description','published_at']);
 assert.throws(()=>projectPrograms({...source(),posts:[...posts,{...post,id:'a',state:'withdrawn'}]},scope));
});
