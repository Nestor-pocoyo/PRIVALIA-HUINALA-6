import {describeMonthly,summarizeMonths} from './monthly-detail.mjs';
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
 if(!Array.isArray(sessionState.homes)||sessionState.homes.length>2)fail();
 const homes=sessionState.homes.map(h=>({id:h.id,label:text(h.street)+' '+text(h.house_number)}));
 if(new Set(homes.map(h=>h.id)).size!==homes.length)fail();
 const home=homes.find(h=>h.id===sessionState.selected)??null;
 if(!home||!sessionState.publication)return {...base,mode:'choose_home',homes};
 const p=sessionState.publication;
 if(p.home_id!==home.id||p.source_status!=='published_not_reconciled'||!Array.isArray(p.payments)||p.payments.length>500||!Number.isFinite(Date.parse(p.published_at))||!p.monthly_status||typeof p.monthly_status!=='object'||Array.isArray(p.monthly_status))fail();
 const details=new Map();
 let reviewRequired=false;
 if(p.monthly_details!==undefined){
  if(!Array.isArray(p.monthly_details)||p.monthly_details.length>500)fail();
  for(const row of p.monthly_details){
   if(row?.home_id!==home.id)fail();
   if(row.period===null&&row.coverage_status==='review'){reviewRequired=true;continue}
   if(typeof row.period!=='string'||!/^20[0-9]{2}-(0[1-9]|1[0-2])-01$/.test(row.period))fail();
   const key=row.period.slice(0,7);
   if(!key.startsWith(year+'-'))continue;
   if(details.has(key)){details.set(key,null);continue}
   try{details.set(key,describeMonthly(row))}catch{details.set(key,null)}
  }
 }
 const months=monthNames.map((month,i)=>{
  const period=year+'-'+String(i+1).padStart(2,'0'),state=p.monthly_status[period];
  const published={period,month,status:states.has(state)?state:'Sin dato'};
  if(!details.has(period))return published;
  const row=details.get(period);
  const expected=row?.covered?'Pagado':'Pendiente';
  if(!row||row.needsReview||state!==expected){
   reviewRequired=true;
   return {...published,status:'En revisión'};
  }
  return {...published,status:row.label,detail:{
   charge:money.format(row.amount_cents/100),applied:money.format(row.applied_cents/100),
   historical:money.format(row.historical_coverage_cents/100),remaining:money.format(row.outstanding_cents/100)
  }};
 });
 let monthlyTotal=null;
 if(p.monthly_total!=null){
  const verified=p.monthly_total;
  if(verified.home_id!==home.id)fail();
  const keys=Object.keys(p.monthly_status);
  const totals=summarizeMonths(p.monthly_details,keys.map(k=>k+'-01'));
  const consistent=totals.status==='recorded'&&totals.count===verified.count&&
   totals.covered===verified.covered&&totals.outstanding===verified.outstanding_cents&&
   p.monthly_details.every(r=>p.monthly_status[r.period.slice(0,7)]===(r.outstanding_cents===0?'Pagado':'Pendiente'));
  if(consistent&&!reviewRequired){
   monthlyTotal={count:totals.count,covered:totals.covered,amount:money.format(totals.outstanding/100)};
  }else reviewRequired=true;
 }
 const payments=p.payments.map(r=>{
  if(!r||!Number.isSafeInteger(r.amount_cents)||r.amount_cents<0||r.amount_cents>1000000000)fail();
  const y=r.cover_year,m=r.cover_month;
  return {concept:text(r.concept)||'Concepto no informado',date:text(r.payment_date,30)||'Fecha no informada',period:Number.isInteger(y)&&y>=2000&&y<=2099&&Number.isInteger(m)&&m>=1&&m<=12?monthNames[m-1]+' '+y:'Periodo no informado',amount:money.format(r.amount_cents/100),status:text(r.status)||'Sin dato',receipt:r.receipt_availability==='unchecked'?'Documento vinculado · pendiente de validación':'PDF no disponible'};
 });
 const programs=p.programs;
 if(programs!=null&&(programs.home_id!==home.id||programs.published_at!==p.published_at||
  !Array.isArray(programs.requests)||!Array.isArray(programs.installments)||!Array.isArray(programs.notices)))fail();
 return {...base,mode:'publication',home,homes,months,payments,monthlyTotal,reviewRequired,publishedAt:p.published_at,...(programs?{programs}:{})};
}
