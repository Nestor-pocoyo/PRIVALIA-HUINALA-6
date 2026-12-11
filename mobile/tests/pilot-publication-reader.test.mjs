import test from 'node:test';
import assert from 'node:assert/strict';
import {createPortalPublicationReader} from '../backend/portal-publication-reader.mjs';
const user='00000000-0000-4000-8000-000000000001',home='10000000-0000-4000-8000-000000000001';
test('pilot reader uses only fixed private SQL and server-verified identity',async()=>{
 const read=createPortalPublicationReader({pilotOnly:true,gateway:{async verifyIdentity(token){assert.equal(token,'test-token');return {id:user}}},db:{async query(sql,args){
  assert.equal(sql,'select sector6_pilot_private.read_publication($1::uuid,$2::uuid) as publication');assert.deepEqual(args,[user,home]);
  return {rows:[{publication:{home_id:home,published_at:'2026-12-10T00:00:00Z',monthly_status:{},payment_count:0,payments:[]}}]};
 }}});
 assert.equal((await read('test-token',home)).source_status,'published_not_reconciled');
});
test('rejects dynamic SQL selector and never queries for unverified identity',async()=>{
 assert.throws(()=>createPortalPublicationReader({pilotOnly:'yes'}),/INVALID_CONFIG/);
 const read=createPortalPublicationReader({pilotOnly:true,gateway:{async verifyIdentity(){throw Error('AUTH_REQUIRED')}},db:{async query(){assert.fail('must not query')}}});
 await assert.rejects(read('bad',home),/AUTH_REQUIRED/);
});
