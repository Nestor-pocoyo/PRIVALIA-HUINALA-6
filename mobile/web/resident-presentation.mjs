// Presentation model: explicit synthetic examples, never a fallback for real data.
import {MONTHS,MONTHLY_CENTS} from './model.mjs';
const labels=Object.freeze({review:'Revisión necesaria',historical:'Cobertura histórica',mixed:'Pago y cobertura',paid:'Pagado',partial_mixed:'Cobertura mixta parcial',partial_payment:'Pago parcial',partial_historical:'Cobertura histórica parcial',unpaid:'Pendiente'});
export function describeMonthly(row){
 const {amount_cents:a,applied_cents:p,historical_coverage_cents:h,outstanding_cents:o,coverage_status:s}=row;
 if(![a,p,h,o].every(Number.isSafeInteger)||a<=0||p<0||h<0||a-p-h!==o||!Object.hasOwn(labels,s))throw Error('INVALID_MONTH');
 const expected=o<0?'review':o===0?(p===0?'historical':h>0?'mixed':'paid'):p>0?(h>0?'partial_mixed':'partial_payment'):h>0?'partial_historical':'unpaid';
 if(s!=='review'&&s!==expected)throw Error('INVALID_MONTH_STATUS');
 return {...row,label:labels[s],covered:s!=='review'&&o===0,needsReview:s==='review'};
}
export function summarizeMonths(rows){
 const detail=rows.map(describeMonthly);
 if(detail.some(x=>x.needsReview))return {status:'review',count:detail.length};
 if(!detail.length)return {status:'no_records',count:0};
 const totals={status:'recorded',count:detail.length,covered:0,charges:0,applied:0,historical:0,outstanding:0};
 for(const r of detail){totals.covered+=Number(r.covered);totals.charges+=r.amount_cents;totals.applied+=r.applied_cents;totals.historical+=r.historical_coverage_cents;totals.outstanding+=r.outstanding_cents}
 if(!Object.values(totals).filter(v=>typeof v==='number').every(Number.isSafeInteger))throw Error('INVALID_TOTAL');
 return totals;
}
export function demoResidentMonths(){
 return MONTHS.map((month,i)=>{
  const p=i===0||i===11?0:i===9?14000:i===10?8000:MONTHLY_CENTS;
  const h=i===0?MONTHLY_CENTS:i===9?20000:0;
  const o=MONTHLY_CENTS-p-h;
  const s=i===0?'historical':i===9?'mixed':i===10?'partial_payment':i===11?'unpaid':'paid';
  return describeMonthly({month,period:'2026-'+String(i+1).padStart(2,'0')+'-01',amount_cents:MONTHLY_CENTS,applied_cents:p,historical_coverage_cents:h,outstanding_cents:o,coverage_status:s});
 });
}
// An eligible metadata record is not proof of a stored PDF. Demo always unavailable.
export function receiptAvailabilityLabel(state){
 if(state==='verified')return 'PDF verificado';
 if(state==='unavailable')return 'PDF no disponible';
 if(state==='unchecked')return 'PDF por verificar';
 throw Error('INVALID_RECEIPT_AVAILABILITY');
}
