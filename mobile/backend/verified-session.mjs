// Shared server-only identity verifier; no caller-supplied actor or session.
import {createResidentGateway} from './resident-gateway.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function createVerifiedSession({projectUrl,publishableKey,checkSession,fetchImpl=globalThis.fetch}={}){
 if(typeof checkSession!=='function')throw Error('INVALID_CONFIG');
 const auth=createResidentGateway({projectUrl,publishableKey,fetchImpl});
 async function verifyIdentity(token){
  const identity=await auth.verifyIdentity(token);
  let claims;
  // Decode only AFTER the exact token is verified by Auth.
  try{claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8'))}catch{throw Error('ACCESS_DENIED')}
  if(!claims||claims.sub!==identity.id||typeof claims.session_id!=='string'||!UUID.test(claims.session_id)||claims.role!=='authenticated'||claims.is_anonymous===true||!Number.isSafeInteger(claims.exp)||claims.exp<=Math.floor(Date.now()/1000))throw Error('ACCESS_DENIED');
  let active;try{active=await checkSession({userId:identity.id,sessionId:claims.session_id})}catch{throw Error('SESSION_CHECK_UNAVAILABLE')}
  // The token can expire while the session store is responding.
  if(active!==true||claims.exp<=Math.floor(Date.now()/1000))throw Error('ACCESS_DENIED');
  return identity;
 }
 return verifyIdentity;
}
