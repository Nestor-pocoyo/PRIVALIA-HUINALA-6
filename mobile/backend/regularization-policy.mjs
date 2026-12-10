// Read-only reproduction of public simulator policy at planes.html blob f1b85f8ebfa71549abc3ea033a0064ac4aff0415.
// Quotes are illustrative; actual debts and eligibility require trusted treasury data.
export const PROGRAM_YEAR = 2026;
export const MONTHLY_FEE_CENTS = 34000;
const QUICK_DISCOUNTS = {
  1: [{ payments: 1, discount: 0 }],
  2: [{ payments: 1, discount: 5 }, { payments: 2, discount: 0 }],
  3: [{ payments: 1, discount: 15 }, { payments: 2, discount: 10 }, { payments: 3, discount: 7.5 }],
  4: [{ payments: 1, discount: 25 }, { payments: 2, discount: 20 }, { payments: 3, discount: 17.5 }],
  5: [{ payments: 1, discount: 30 }, { payments: 2, discount: 25 }, { payments: 3, discount: 20 }],
  6: [{ payments: 1, discount: 30 }, { payments: 2, discount: 25 }, { payments: 3, discount: 22.5 }],
  7: [{ payments: 1, discount: 30 }, { payments: 2, discount: 27.5 }, { payments: 3, discount: 25 }],
  8: [{ payments: 1, discount: 30 }, { payments: 2, discount: 25 }, { payments: 3, discount: 20 }],
  9: [{ payments: 1, discount: 30 }, { payments: 2, discount: 25 }, { payments: 3, discount: 20 }],
  10: [{ payments: 1, discount: 30 }, { payments: 2, discount: 25 }, { payments: 3, discount: 20 }],
  11: [{ payments: 1, discount: 30 }, { payments: 2, discount: 25 }, { payments: 3, discount: 20 }],
  12: [{ payments: 1, discount: 30 }, { payments: 2, discount: 25 }, { payments: 3, discount: 20 }]
};
const INSTALLMENT_PLANS = {
  1: { discount: 0, maxPayments: 2 },
  2: { discount: 0, maxPayments: 4 },
  3: { discount: 5, maxPayments: 5 },
  4: { discount: 15, maxPayments: 5 },
  5: { discount: 17.5, maxPayments: 6 },
  6: { discount: 20, maxPayments: 7 },
  7: { discount: 20, maxPayments: 8 },
  8: { discount: 15, maxPayments: 10 },
  9: { discount: 15, maxPayments: 11 },
  10: { discount: 15, maxPayments: 12 },
  11: { discount: 15, maxPayments: 13 },
  12: { discount: 15, maxPayments: 14 }
};
export function maxOverdueMonths(asOf) {
  if(typeof asOf!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(asOf))throw Error('INVALID_DATE');
  const d=new Date(asOf+'T00:00:00Z');
  if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==asOf)throw Error('INVALID_DATE');
  const y=d.getUTCFullYear();
  return y<PROGRAM_YEAR?0:y>PROGRAM_YEAR?12:d.getUTCMonth();
}
export function quotePlan({months,payments,type,asOf}) {
  if(!Number.isInteger(months)||months<1||months>maxOverdueMonths(asOf))throw Error('INVALID_OVERDUE_MONTHS');
  if(!Number.isInteger(payments)||payments<1)throw Error('INVALID_PAYMENT_COUNT');
  let discount;
  if(type==='quick') {
    const option=QUICK_DISCOUNTS[months].find(x=>x.payments===payments);
    if(!option)throw Error('INVALID_PAYMENT_COUNT');
    discount=option.discount;
  }else if(type==='installment'){
    const option=INSTALLMENT_PLANS[months];
    if(payments>option.maxPayments)throw Error('INVALID_PAYMENT_COUNT');
    discount=option.discount;
  }else throw Error('INVALID_PLAN_TYPE');
  const original=months*MONTHLY_FEE_CENTS;
  const savings=Math.round(original*discount/100);
  const balance=original-savings;
  const perPayment=Math.round(balance/payments);
  const lastPayment=balance-perPayment*(payments-1);
  return {type,payments,discount,original,savings,balance,perPayment,lastPayment,programYear:PROGRAM_YEAR,indicative:true};
}
