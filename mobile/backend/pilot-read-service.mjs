// Server-side pilot only. No REST schema exposure, privileged API key, or arbitrary SQL.
// db must connect with a dedicated least-privilege login granted only sector6_pilot_server.
// Use a TLS-verified connection and bounded query timeouts; deployment is explicit.
import {projectPrograms} from './resident-programs.mjs';
import {createPrivateReceiptDownload} from './private-receipt-storage.mjs';
import {createVerifiedSession} from './verified-session.mjs';
import {createPortalPublicationReader} from './portal-publication-reader.mjs';
import {createResidentHttpHandler} from './resident-http.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIST='select sector6_pilot_private.list_homes($1::uuid) as homes';
const PUBLICATION='select sector6_pilot_private.read_publication($1::uuid,$2::uuid) as publication';
export function createPilotReadService({projectUrl,publishableKey,db,checkSession,allowedOrigin,allowedOrigins,fetchImpl=globalThis.fetch,maxHomes=1,monthlyLedger,readPrograms,receiptStorage}={}){
 // The trusted session checker must consult current server-side session state.
 // No fallback to token expiry or a successful /user response alone.
 if(readPrograms!==undefined&&typeof readPrograms!=='function')throw Error('INVALID_CONFIG');
 if(typeof db?.query!=='function'||typeof checkSession!=='function'||![1,2].includes(maxHomes))throw Error('INVALID_CONFIG');
 const verifyIdentity=createVerifiedSession({projectUrl,publishableKey,checkSession,fetchImpl});
 // Narrow adapter: only two fixed statements and well-formed verified identifiers.
 const restrictedDb={async query(sql,args){
  if(!Array.isArray(args)||args.length!==(sql===LIST?1:sql===PUBLICATION?2:-1)||args.some(x=>typeof x!=='string'||!UUID.test(x)))throw Error('INVALID_QUERY');
  return db.query(sql,args);
 }};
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
 // Optional trusted reader for a separately authorized, isolated ledger.
 // Never accept a home, amount or service credential from request configuration.
 if(monthlyLedger!==undefined){
  if(typeof monthlyLedger?.listMonthlyDetails!=='function'||typeof monthlyLedger?.getBalance!=='function')throw Error('INVALID_CONFIG');
  gateway.listMonthlyDetails=(token,homeId)=>monthlyLedger.listMonthlyDetails(token,homeId);
  gateway.getBalance=async(token,homeId)=>{
   if(!(await gateway.listHomes(token)).some(h=>h.id===homeId))throw Error('HOME_UNAVAILABLE');
   return monthlyLedger.getBalance(token,homeId);
  };
 }
 const read=createPortalPublicationReader({gateway,db:restrictedDb,pilotOnly:true});
 const readPublication=async(token,homeId)=>{
  // In dual-home mode, reject unlinked selections before retrieving financial data.
  if((maxHomes===2||readPrograms||monthlyLedger)&&!(await gateway.listHomes(token)).some(h=>h.id===homeId))throw Error('HOME_UNAVAILABLE');
  const p=await read(token,homeId);
  let programs;
  if(readPrograms){
   const {id:userId}=await verifyIdentity(token);
   const scope={homeId,userId,publishedAt:p.published_at};
   const source=await readPrograms({...scope});
   if(source!=null)programs=projectPrograms(source,scope);
   if((await verifyIdentity(token)).id!==userId)throw Error('ACCESS_DENIED');
  }
  // Recheck the scoped membership and session after the publication read.
  // This narrows, but cannot eliminate, races after the final check.
  const homes=await gateway.listHomes(token);
  if(!homes.some(h=>h.id===homeId))throw Error('HOME_UNAVAILABLE');
  // source_key is internal provenance, not a client requirement.
  return {...p,...(programs?{programs}:{}),payments:p.payments.map(({source_key,...row})=>row)};
 };
 // Only the server can opt in. Keep the pilot SQL allowlist and DB role unchanged.
 // Eligibility is a separately authorized reader, never a request parameter.
 let downloadReceipt;
 if(receiptStorage!==undefined){
  const {eligibility,manifestDb,bucket,getStorageAccessToken}=receiptStorage??{};
  if(typeof eligibility?.listEligibleReceipts!=='function'||typeof eligibility?.getEligibleReceipt!=='function'||
     manifestDb===db)throw Error('INVALID_CONFIG');
  const requireScope=async(token,homeId)=>{
   if(!(await gateway.listHomes(token)).some(home=>home.id===homeId))throw Error('HOME_UNAVAILABLE');
  };
  gateway.listEligibleReceipts=async(token,homeId)=>{
   await requireScope(token,homeId);
   // The HTTP handler checks membership again after listing.
   return eligibility.listEligibleReceipts(token,homeId);
  };
  const scoped={
   async getEligibleReceipt(token,homeId,receiptId){
    await requireScope(token,homeId);
    const row=await eligibility.getEligibleReceipt(token,homeId,receiptId);
    await requireScope(token,homeId);
    return row;
   }
  };
  downloadReceipt=createPrivateReceiptDownload({
   gateway:scoped,projectUrl,publishableKey,fetchImpl,manifestDb,bucket,getStorageAccessToken
  });
 }
 return createResidentHttpHandler({gateway,readPublication,allowedOrigin,allowedOrigins,downloadReceipt,requireReconciledDetails:true});
}
