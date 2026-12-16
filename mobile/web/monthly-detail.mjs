// Shared arithmetic, without demo data or defaults.
const labels=Object.freeze({review:'Revisión necesaria',historical:'Cobertura histórica',mixed:'Pago y cobertura',paid:'Pagado',partial_mixed:'Cobertura mixta parcial',partial_payment:'Pago parcial',partial_historical:'Cobertura histórica parcial',unpaid:'Pendiente'});
export function describeMonthly(row){
 const {amount_cents:a,applied_cents:p,historical_coverage_cents:h,outstanding_cents:o,coverage_status:s}=row;
 if(![a,p,h,o].every(Number.isSafeInteger)||a<=0||p<0||h<0||a-p-h!==o||!Object.hasOwn(labels,s))throw Error('INVALID_MONTH');
 const expected=o<0?'review':o===0?(p===0?'historical':h>0?'mixed':'paid'):p>0?(h>0?'partial_mixed':'partial_payment'):h>0?'partial_historical':'unpaid';
 if(s!=='review'&&s!==expected)throw Error('INVALID_MONTH_STATUS');
 return {...row,label:labels[s],covered:s!=='review'&&o===0,needsReview:s==='review'};
}
