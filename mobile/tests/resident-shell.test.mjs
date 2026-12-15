import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startResidentShell} from '../native/resident-shell.mjs';

function fixture(){
 const events=[],session={},recovery={},root={ownerDocument:{},childNodes:[],replaceChildren(){this.childNodes=[]}};
 const deps={
  resident:()=>({session,close(){events.push('resident')}}),
  recovery:async()=>({recovery,close(){events.push('recovery')}}),
  mount(target,options){
   assert.equal(target,root);
   assert.equal(options.session,session);
   assert.equal(options.recovery,recovery);
   assert.equal(options.managedRuntime,true);
   events.push('mounted');
   return {dispose(){events.push('disposed')}};
  }
 };
 return {events,root,deps};
}
test('dedicated root, single mount and idempotent teardown',async()=>{
 const {events,root,deps}=fixture();
 root.childNodes=['demo'];
 await assert.rejects(startResidentShell(root,{},deps),/PRIVATE_ROOT_REQUIRED/);
 assert.deepEqual(root.childNodes,['demo']);
 root.childNodes=[];
 const shell=await startResidentShell(root,{},deps);
 await assert.rejects(startResidentShell(root,{},deps),/PRIVATE_ROOT_REQUIRED/);
 await Promise.all([shell.close(),shell.close()]);
 assert.deepEqual(events,['mounted','disposed','resident','recovery']);
});
test('failed recovery setup releases resident without opening a demo',async()=>{
 const {events,root,deps}=fixture();
 deps.recovery=async()=>{throw Error('internal')};
 await assert.rejects(startResidentShell(root,{},deps),/PRIVATE_ACCESS_UNAVAILABLE/);
 assert.deepEqual(events,['resident']);
});
test('one cleanup failure cannot prevent the other shutdown',async()=>{
 const {events,root,deps}=fixture();
 const original=deps.resident;
 deps.resident=()=>({...original(),close(){throw Error('internal')}});
 const shell=await startResidentShell(root,{},deps);
 await assert.rejects(shell.close(),/PRIVATE_CLOSE_UNCONFIRMED/);
 assert.deepEqual(events,['mounted','disposed','recovery']);
});
