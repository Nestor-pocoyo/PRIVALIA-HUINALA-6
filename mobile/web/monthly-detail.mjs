// Shared arithmetic, without demo data or defaults.
const labels=Object.freeze({review:'Revisión necesaria',historical:'Cobertura histórica',mixed:'Pago y cobertura',paid:'Pagado',partial_mixed:'Cobertura mixta parcial',partial_payment:'Pago parcial',partial_historical:'Cobertura histórica parcial',unpaid:'Pendiente'});
export function describeMonthly(row){
 const {amount_cents:a,applied_cents:p,historical_coverage_cents:h,outstanding_cents:o,coverage_status:s}=row;
 if(![a,p,h,o].every(Number.isSafeInteger)||a<=0||p<0||h<0||a-p-h!==o||!Object.hasOwn(labels,s))throw Error('INVALID_MONTH');
 const expected=o<0?'review':o===0?(p===0?'historical':h>0?'mixed':'paid'):p>0?(h>0?'partial_mixed':'partial_payment'):h>0?'partial_historical':'unpaid';
 if(s!=='review'&&s!==expected)throw Error('INVALID_MONTH_STATUS');
 return {...row,label:labels[s],covered:s!=='review'&&o===0,needsReview:s==='review'};
}
// One summary per expected period for a single home. Never deduplicate payments here.
export function summarizeMonths(rows,expectedPeriods){
 const review={status:'review',count:Array.isArray(rows)?rows.length:0};
 if(!Array.isArray(rows))return review;
 const periods=new Set();
 for(const row of rows){
  const period=row?.period;
  if(typeof period!=='string'||!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(period)||periods.has(period))return review;
  periods.add(period);
 }
 if(expectedPeriods!==undefined){
  if(!Array.isArray(expectedPeriods)||!expectedPeriods.length||expectedPeriods.length!==rows.length||
     new Set(expectedPeriods).size!==rows.length||!expectedPeriods.every(p=>periods.has(p)))return review;
 }
 let detail;
 try{detail=rows.map(describeMonthly)}
 catch(error){
  if(['INVALID_MONTH','INVALID_MONTH_STATUS'].includes(error.message))return review;
  throw error;
 }
 if(detail.some(x=>x.needsReview))return {status:'review',count:detail.length};
 if(!detail.length)return {status:'no_records',count:0};
 const totals={status:'recorded',count:detail.length,covered:0,charges:0,applied:0,historical:0,outstanding:0};
 for(const r of detail){totals.covered+=Number(r.covered);totals.charges+=r.amount_cents;totals.applied+=r.applied_cents;totals.historical+=r.historical_coverage_cents;totals.outstanding+=r.outstanding_cents}
 if(!Object.values(totals).filter(v=>typeof v==='number').every(Number.isSafeInteger))return review;
 return totals;
}

// A total for the exact set of published monthly charges, never a past-due
// amount or a statement that the whole INDEX has been reconciled.
export function checkMonthlyTotal(publication,rows,ledger){
 if(!ledger||!publication?.home_id||ledger.home_id!==publication.home_id||
    ledger.data_status!=='recorded'||ledger.unapplied_cents!==0||
    !Array.isArray(publication.payments)||ledger.payment_count!==publication.payments.length||
    !publication.monthly_status||Array.isArray(publication.monthly_status))return null;
 const periods=Object.keys(publication.monthly_status);
 if(!periods.length||periods.some(key=>!/^20\d\d-(0[1-9]|1[0-2])$/.test(key)))return null;
 const total=summarizeMonths(rows,periods.map(key=>key+'-01'));
 if(total.status!=='recorded'||ledger.charge_count!==total.count||
    ledger.charges_cents!==total.charges||ledger.applied_cents!==total.applied||
    ledger.confirmed_payments_cents!==total.applied||ledger.historical_coverage_cents!==total.historical||
    ledger.outstanding_cents!==total.outstanding)return null;
 const paid=new Map(periods.map(key=>[key,0]));
 const folios=new Set();
 let cancelled=0;
 for(const p of publication.payments){
  if(!p||!Number.isSafeInteger(p.amount_cents)||p.amount_cents<=0||p.amount_cents>1e9||
     !Number.isInteger(p.cover_year)||!Number.isInteger(p.cover_month)||
     typeof p.folio!=='string'||!p.folio.trim()||typeof p.payment_date!=='string'||
     !/^20\d\d-\d\d-\d\d$/.test(p.payment_date)||
     typeof p.concept!=='string'||!['mensualidad','mensualidad atrasada','mensualidad retrasada'].includes(p.concept?.trim().toLowerCase()))return null;
  const key=p.cover_year+'-'+String(p.cover_month).padStart(2,'0');
  const folio=p.payment_date.slice(0,4)+'/'+p.folio.trim().normalize('NFC').replace(/^0+(?=\d+$)/,'');
  if(!paid.has(key)||folios.has(folio))return null;
  folios.add(folio);
  if(p.status==='Cancelado')cancelled+=p.amount_cents;
  else if(p.status==='Aplicado')paid.set(key,paid.get(key)+p.amount_cents);
  else return null;
 }
 if(cancelled!==ledger.void_payments_cents)return null;
 for(const row of rows){
  const period=row.period.slice(0,7);
  if(row.home_id!==ledger.home_id||paid.get(period)!==row.applied_cents||
     publication.monthly_status[period]!== (row.outstanding_cents===0?'Pagado':'Pendiente'))return null;
 }
 return {home_id:ledger.home_id,count:total.count,covered:total.covered,outstanding_cents:total.outstanding};
}
