// Server-side pilot only. No REST schema exposure, privileged API key, or arbitrary SQL.
// db must connect with a dedicated least-privilege login granted only sector6_pilot_server.
// Use a TLS-verified connection and bounded query timeouts; deployment is explicit.
import {createResidentGateway} from './resident-gateway.mjs';
import {createPortalPublicationReader} from './portal-publication-reader.mjs';
import {createResidentHttpHandler} from './resident-http.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIST='select sector6_pilot_private.list_homes($1::uuid) as homes';
const PUBLICATION='select sector6_pilot_private.read_publication($1::uuid,$2::uuid) as publication';
export function createPilotReadService({projectUrl,publishableKey,db,checkSession,allowedOrigin,allowedOrigins,fetchImpl=globalThis.fetch,maxHomes=1}={}){
 // The trusted session checker must consult current server-side session state.
 // No fallback to token expiry or a successful /user response alone.
 if(typeof db?.query!=='function'||typeof checkSession!=='function'||maxHomes!==1)throw Error('INVALID_CONFIG');
 const auth=createResidentGateway({projectUrl,publishableKey,fetchImpl});
 // Narrow adapter: only two fixed statements and well-formed verified identifiers.
 const restrictedDb={async query(sql,args){
  if(!Array.isArray(args)||args.length!==(sql===LIST?1:sql===PUBLICATION?2:-1)||args.some(x=>typeof x!=='string'||!UUID.test(x)))throw Error('INVALID_QUERY');
  return db.query(sql,args);
 }};
 async function verifyIdentity(token){
  const identity=await auth.verifyIdentity(token);
  let claims;
  // Decode only AFTER the exact token is verified by Auth.
  try{claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8'))}catch{throw Error('ACCESS_DENIED')}
  if(!claims||claims.sub!==identity.id||typeof claims.session_id!=='string'||!UUID.test(claims.session_id)||claims.role!=='authenticated'||claims.is_anonymous===true||!Number.isSafeInteger(claims.exp)||claims.exp<=Math.floor(Date.now()/1000))throw Error('ACCESS_DENIED');
  let active;try{active=await checkSession({userId:identity.id,sessionId:claims.session_id})}catch{throw Error('SESSION_CHECK_UNAVAILABLE')}
  if(active!==true)throw Error('ACCESS_DENIED');
  return identity;
 }
 const gateway={
  verifyIdentity,
  async listHomes(token){
   const identity=await verifyIdentity(token);
   const result=await restrictedDb.query(LIST,[identity.id]);
   // A session revoked while the database read was in flight must not receive it.
   if((await verifyIdentity(token)).id!==identity.id)throw Error('ACCESS_DENIED');
   const homes=result?.rows?.[0]?.homes;
   if(result?.rows?.length!==1||!Array.isArray(homes)||homes.length>maxHomes)throw Error('INVALID_HOMES');
   const seen=new Set();
   return homes.map(h=>{
    if(!h||typeof h.id!=='string'||!UUID.test(h.id)||seen.has(h.id.toLowerCase())||typeof h.street!=='string'||!h.street.trim()||h.street.length>100||typeof h.house_number!=='string'||!h.house_number.trim()||h.house_number.length>20)throw Error('INVALID_HOMES');
    seen.add(h.id.toLowerCase());
    return {id:h.id,street:h.street,house_number:h.house_number};
   });
  }
 };
 const read=createPortalPublicationReader({gateway,db:restrictedDb,pilotOnly:true});
 const readPublication=async(token,homeId)=>{
  const p=await read(token,homeId);
  // Recheck the scoped membership and session after the publication read.
  // This narrows, but cannot eliminate, races after the final check.
  const homes=await gateway.listHomes(token);
  if(!homes.some(h=>h.id===homeId))throw Error('HOME_UNAVAILABLE');
  // source_key is internal provenance, not a client requirement.
  return {...p,payments:p.payments.map(({source_key,...row})=>row)};
 };
 // Receipts are deliberately disabled until original object access is validated.
 return createResidentHttpHandler({gateway,readPublication,allowedOrigin,allowedOrigins});
}
