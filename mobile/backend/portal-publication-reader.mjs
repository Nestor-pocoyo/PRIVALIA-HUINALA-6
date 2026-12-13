// Server only. Verified identity from Auth, never a user_id supplied by the client.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validId=x=>typeof x==='string'&&UUID.test(x);
const fail=code=>{throw Error(code)};
const SQL='select sector6_internal.read_portal_publication($1::uuid,$2::uuid) as publication';
const PILOT_SQL='select sector6_pilot_private.read_publication($1::uuid,$2::uuid) as publication';
const knownStates=new Set(['Pagado','Anualidad','Pendiente','En revisión','En conflicto','Sin dato']);
const paymentStates=new Set(['Aplicado','Cancelado','Pendiente','No reconocido']);
const optionalText=(v,max)=>v===null||v===undefined||typeof v==='string'&&v.length<=max;
const civilDate=v=>v===null||v===undefined||typeof v==='string'&&/^20\d\d-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
export function createPortalPublicationReader({gateway,db,pilotOnly=false}={}){
 if(typeof pilotOnly!=='boolean')fail('INVALID_CONFIG');
 if(typeof gateway?.verifyIdentity!=='function'||typeof db?.query!=='function')fail('INVALID_CONFIG');
 return async function read(token,homeId){
  if(!validId(homeId))fail('INVALID_HOME');
  const identity=await gateway.verifyIdentity(token);
  if(!validId(identity?.id))fail('ACCESS_DENIED');
  let result;
  try{result=await db.query(pilotOnly?PILOT_SQL:SQL,[identity.id,homeId])}catch{fail('PUBLICATION_UNAVAILABLE')}
  if(!Array.isArray(result?.rows)||result.rows.length!==1)fail('INVALID_PUBLICATION');
  const p=result.rows[0]?.publication;
  if(!p)fail('HOME_UNAVAILABLE');
  if(p.home_id!==homeId||typeof p.published_at!=='string'||!Number.isFinite(Date.parse(p.published_at))||!Number.isSafeInteger(p.payment_count)||p.payment_count<0)fail('INVALID_PUBLICATION');
  if(p.payment_count>500)fail('PUBLICATION_LIMIT');
  if(!Array.isArray(p.payments)||p.payments.length!==p.payment_count)fail('INVALID_PUBLICATION');
  const monthly={};
  if(p.monthly_status!==null){
   if(!p.monthly_status||typeof p.monthly_status!=='object'||Array.isArray(p.monthly_status))fail('INVALID_PUBLICATION');
   const entries=Object.entries(p.monthly_status);if(entries.length>1200)fail('INVALID_PUBLICATION');
   for(const [period,state] of entries){
    if(!/^20\d\d-(0[1-9]|1[0-2])$/.test(period))fail('INVALID_PUBLICATION');
    monthly[period]=knownStates.has(state)?state:'Sin dato';
   }
  }
  const seen=new Set();
  const payments=p.payments.map(r=>{
   if(!r||typeof r.source_key!=='string'||!r.source_key||r.source_key.length>500||seen.has(r.source_key)||typeof r.amount!=='string'||!/^\d{1,8}(\.\d{1,2})?$/.test(r.amount)||typeof r.receipt_linked!=='boolean'||!paymentStates.has(r.status)||!optionalText(r.folio,120)||!optionalText(r.concept,160)||!civilDate(r.payment_date)||(r.cover_year!=null&&(!Number.isInteger(r.cover_year)||r.cover_year<2000||r.cover_year>2099))||(r.cover_month!=null&&(!Number.isInteger(r.cover_month)||r.cover_month<1||r.cover_month>12)))fail('INVALID_PUBLICATION');
   seen.add(r.source_key);
   const [whole,part='']=r.amount.split('.'),amount_cents=Number(whole)*100+Number(part.padEnd(2,'0'));
   if(!Number.isSafeInteger(amount_cents)||amount_cents>1000000000)fail('INVALID_PUBLICATION');
   if(r.receipt_linked&&r.status!=='Aplicado')fail('INVALID_PUBLICATION');
   // Link metadata is not evidence of an available/authorized original PDF.
   return {source_key:r.source_key,folio:r.folio??null,payment_date:r.payment_date??null,cover_year:r.cover_year??null,cover_month:r.cover_month??null,concept:r.concept??null,amount_cents,status:r.status,receipt_availability:r.receipt_linked?'unchecked':'unavailable'};
  });
  return {home_id:homeId,published_at:p.published_at,monthly_status:monthly,payments,source_status:'published_not_reconciled'};
 };
}
