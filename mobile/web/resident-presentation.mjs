// Presentation model: explicit synthetic examples, never a fallback for real data.
import {MONTHS,MONTHLY_CENTS} from './model.mjs';
import {describeMonthly} from './monthly-detail.mjs';
export {describeMonthly,summarizeMonths} from './monthly-detail.mjs';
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
