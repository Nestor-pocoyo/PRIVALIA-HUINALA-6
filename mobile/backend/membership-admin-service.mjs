// Server-only application service. No listener, hosted grants, or credentials.
import {createVerifiedSession} from './verified-session.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SQL='select sector6.manage_membership_lab($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::boolean) as outcome';
export function createMembershipAdminService({db,projectUrl,publishableKey,checkSession,fetchImpl=globalThis.fetch}={}){
 if(typeof db?.query!=='function')throw Error('INVALID_CONFIG');
 const verify=createVerifiedSession({projectUrl,publishableKey,checkSession,fetchImpl});
 return Object.freeze({async manage(token,input){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).sort().join(',')!=='active,homeId,operationId,userId'||![input.homeId,input.operationId,input.userId].every(v=>typeof v==='string'&&UUID.test(v))||typeof input.active!=='boolean')throw Error('INVALID_MEMBERSHIP_OPERATION');
  const {homeId,operationId,userId,active}=input;
  const identity=await verify(token);
  // SQL 015 enforces current administrator membership, limits and audit atomically.
  // The db adapter must be dedicated to administrative operations, not the reader pool.
  const result=await db.query(SQL,[identity.id,operationId,homeId,userId,active]);
  // A revoked session cannot receive the result; a committed operation is not undone.
  await verify(token);
  const outcome=result?.rows?.[0]?.outcome;
  if(result?.rows?.length!==1||!['activated','revoked','unchanged','replayed'].includes(outcome))throw Error('INVALID_ADMIN_RESPONSE');
  return {operationId,outcome};
 }});
}
