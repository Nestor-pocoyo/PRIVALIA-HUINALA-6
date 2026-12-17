import {checkMonthlyTotal} from '../web/monthly-detail.mjs';
// Server-only HTTP handler for an approved isolated environment.
// No listener or deployment by default. Accept only bearer tokens, never passwords or user IDs.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/;
export function createResidentHttpHandler({gateway,readPublication,downloadReceipt,allowedOrigin,allowedOrigins,requireReconciledDetails=false}={}){
 if(typeof gateway?.listHomes!=='function'||typeof readPublication!=='function')throw Error('INVALID_CONFIG');
 if(downloadReceipt!==undefined&&typeof downloadReceipt!=='function')throw Error('INVALID_CONFIG');
 if(allowedOrigin!==undefined&&allowedOrigins!==undefined)throw Error('INVALID_CONFIG');
 const configured=allowedOrigins===undefined?(allowedOrigin===undefined?[]:[allowedOrigin]):allowedOrigins;
 if(!Array.isArray(configured)||configured.length>8)throw Error('INVALID_CONFIG');
 const origins=new Set();
 for(const value of configured){
  if(typeof value!=='string'||origins.has(value))throw Error('INVALID_CONFIG');
  if(value!=='capacitor://localhost'){
   let u;try{u=new URL(value)}catch{throw Error('INVALID_CONFIG')}
   if(u.origin!==value||u.protocol!=='https:')throw Error('INVALID_CONFIG');
  }
  origins.add(value);
 }
 return async function handle(req,res){
  const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','X-Content-Type-Options':'nosniff','Vary':'Origin, Authorization','Referrer-Policy':'no-referrer'};
  const send=(status,payload)=>{res.writeHead(status,headers);res.end(JSON.stringify(payload))};
  const origin=req.headers.origin;
  if(origin!==undefined){
   if(!origins.has(origin)){send(403,{error:'ACCESS_DENIED'});return}
   headers['Access-Control-Allow-Origin']=origin;
  }
  const path=req.url||'';
  const match=path.match(/^\/v1\/resident\/homes\/([a-fA-F0-9-]{36})\/publication$/);
  const receipt=path.match(/^\/v1\/resident\/homes\/([a-fA-F0-9-]{36})\/receipts\/([a-fA-F0-9-]{36})\/pdf$/);
  const pdf=!!(downloadReceipt&&receipt&&UUID.test(receipt[1])&&UUID.test(receipt[2]));
  const listing=path.match(/^\/v1\/resident\/homes\/([a-fA-F0-9-]{36})\/receipts$/);
  const list=!!(downloadReceipt&&typeof gateway.listEligibleReceipts==='function'&&listing&&UUID.test(listing[1]));
  const homes=path==='/v1/resident/homes';
  if(!homes&&!pdf&&!list&&(!match||!UUID.test(match[1]))){send(404,{error:'NOT_FOUND'});return}
  if(req.method==='OPTIONS'&&origin!==undefined&&origins.has(origin)){
   headers['Access-Control-Allow-Methods']='GET, OPTIONS';headers['Access-Control-Allow-Headers']='Authorization';res.writeHead(204,headers);res.end();return;
  }
  if(req.method!=='GET'){headers.Allow='GET, OPTIONS';send(405,{error:'METHOD_NOT_ALLOWED'});return}
  const authorization=req.headers.authorization;
  const token=typeof authorization==='string'&&authorization.length<=8199?authorization.match(TOKEN)?.[1]:null;
  if(!token){send(401,{error:'AUTH_REQUIRED'});return}
  try{
   if(pdf){
    const bytes=await downloadReceipt(token,receipt[1],receipt[2]);
    if(!Buffer.isBuffer(bytes)||bytes.length<5||bytes.length>20971520||bytes.subarray(0,5).toString('ascii')!=='%PDF-')throw Error('RECEIPT_UNAVAILABLE');
    res.writeHead(200,{...headers,'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="comprobante.pdf"','Content-Length':String(bytes.length),'Content-Security-Policy':"default-src 'none'; sandbox",'Accept-Ranges':'none'});
    res.end(bytes);return;
   }
   if(list){
    const rows=await gateway.listEligibleReceipts(token,listing[1]);
    if(!Array.isArray(rows)||rows.length>500)throw Error('INVALID_RECEIPTS');
    const seen=new Set();
    const receipts=rows.map(r=>{
     if(r?.home_id!==listing[1])throw Error('HOME_UNAVAILABLE');
     if(typeof r.receipt_id!=='string'||!UUID.test(r.receipt_id)||seen.has(r.receipt_id.toLowerCase())||
        typeof r.folio!=='string'||!r.folio.trim()||r.folio.length>120)throw Error('INVALID_RECEIPTS');
     seen.add(r.receipt_id.toLowerCase());
     return {receipt_id:r.receipt_id,home_id:r.home_id,folio:r.folio,issued_on:r.issued_on,issued_at:r.issued_at,availability:'unchecked'};
    });
    // A household grant may have been revoked while reading the receipt list.
    const linked=await gateway.listHomes(token);
    if(!linked.some(h=>h.id===listing[1]))throw Error('HOME_UNAVAILABLE');
    send(200,{home_id:listing[1],receipts});return;
   }
   const result=homes?{homes:await gateway.listHomes(token)}:await readPublication(token,match[1]);
   // Only the authenticated detail gateway can supply monthly charge data.
   // Keep the portal-only pilot unchanged and never infer a balance from payments.
   if(!homes&&typeof gateway.listMonthlyDetails==='function'){
    const id=match[1];
    if(result?.home_id!==id)throw Error('HOME_UNAVAILABLE');
    const rows=await gateway.listMonthlyDetails(token,id);
    if(!Array.isArray(rows)||rows.length>500)throw Error('INVALID_MONTHLY_DETAIL');
    const details=rows.map(row=>{
     if(row?.home_id!==id)throw Error('HOME_UNAVAILABLE');
     const {period,amount_cents,applied_cents,historical_coverage_cents,outstanding_cents,coverage_status}=row;
     return {home_id:id,period,amount_cents,applied_cents,historical_coverage_cents,outstanding_cents,coverage_status};
    });
    let monthly_total=null;
    if(details.length&&typeof gateway.getBalance==='function'){
     const ledger=await gateway.getBalance(token,id);
     if(ledger?.home_id!==id)throw Error('HOME_UNAVAILABLE');
     monthly_total=checkMonthlyTotal(result,details,ledger);
    }
    const linked=await gateway.listHomes(token);
    if(!linked.some(h=>h.id===id))throw Error('HOME_UNAVAILABLE');
    send(200,{...result,monthly_details:requireReconciledDetails&&!monthly_total?[]:details,monthly_total});return;
   }
   send(200,result);
  }catch(e){
   // Never forward provider error bodies, paths, SQL or tokens.
   const code=e?.message;
   if(code==='ACCESS_DENIED'||code==='AUTH_REQUIRED'){send(401,{error:'AUTH_REQUIRED'});return}
   if(code==='RECEIPT_UNAVAILABLE'){send(404,{error:'RECEIPT_UNAVAILABLE'});return}
   if(code==='HOME_UNAVAILABLE'){send(404,{error:'HOME_UNAVAILABLE'});return}
   if(code==='PUBLICATION_LIMIT'){send(409,{error:'PUBLICATION_REQUIRES_REVIEW'});return}
   send(503,{error:'TEMPORARILY_UNAVAILABLE'});
  }
 };
}
