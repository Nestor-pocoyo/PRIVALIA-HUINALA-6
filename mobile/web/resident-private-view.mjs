// Private presentation: never infer debt, coverage amount or availability from a portal snapshot.
const states=new Set(['Pagado','Anualidad','Pendiente','En revisión','En conflicto','Sin dato']);
const monthNames=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const text=(v,max=160)=>typeof v==='string'&&v.length<=max?v:'';
const fail=()=>{throw Error('INVALID_PRIVATE_VIEW')};
const money=new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'});
export function privateResidentView(sessionState,year){
 if(!Number.isInteger(year)||year<2000||year>2099)fail();
 const base={mode:'signed_out',home:null,homes:[],months:[],payments:[],publishedAt:null,balance:null};
 if(sessionState?.status!=='authenticated')return base;
 if(!Array.isArray(sessionState.homes)||sessionState.homes.length>100)fail();
 const homes=sessionState.homes.map(h=>({id:h.id,label:text(h.street)+' '+text(h.house_number)}));
 if(new Set(homes.map(h=>h.id)).size!==homes.length)fail();
 const home=homes.find(h=>h.id===sessionState.selected)??null;
 if(!home||!sessionState.publication)return {...base,mode:'choose_home',homes};
 const p=sessionState.publication;
 if(p.home_id!==home.id||p.source_status!=='published_not_reconciled'||!Array.isArray(p.payments)||p.payments.length>500||!Number.isFinite(Date.parse(p.published_at))||!p.monthly_status||typeof p.monthly_status!=='object'||Array.isArray(p.monthly_status))fail();
 const months=monthNames.map((month,i)=>{
  const period=year+'-'+String(i+1).padStart(2,'0'),state=p.monthly_status[period];
  return {period,month,status:states.has(state)?state:'Sin dato'};
 });
 const payments=p.payments.map(r=>{
  if(!r||!Number.isSafeInteger(r.amount_cents)||r.amount_cents<0||r.amount_cents>1000000000)fail();
  const y=r.cover_year,m=r.cover_month;
  return {concept:text(r.concept)||'Concepto no informado',date:text(r.payment_date,30)||'Fecha no informada',period:Number.isInteger(y)&&y>=2000&&y<=2099&&Number.isInteger(m)&&m>=1&&m<=12?monthNames[m-1]+' '+y:'Periodo no informado',amount:money.format(r.amount_cents/100),status:text(r.status)||'Sin dato',receipt:r.receipt_availability==='unchecked'?'Documento vinculado · pendiente de validación':'PDF no disponible'};
 });
 return {...base,mode:'publication',home,homes,months,payments,publishedAt:p.published_at};
}
