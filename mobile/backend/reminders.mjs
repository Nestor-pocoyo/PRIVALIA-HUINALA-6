// Input dates are local calendar dates for Monterrey. Only confirmed unpaid
// obligations may reach the delivery queue. No amounts or addresses in push data.
export function reminderDates(due) {
  if (typeof due !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(due)) throw new RangeError('Invalid date');
  const date = new Date(due + 'T00:00:00Z');
  if (date.toISOString().slice(0,10) !== due) throw new RangeError('Invalid date');
  date.setUTCDate(date.getUTCDate() - 3);
  return [date.toISOString().slice(0,10), due];
}

export function pendingReminders(obligations, instant = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone:'America/Monterrey', year:'numeric', month:'2-digit', day:'2-digit'
  }).formatToParts(instant);
  const {year,month,day} = Object.fromEntries(parts.map(p=>[p.type,p.value]));
  const today = [year,month,day].join('-');
  const queue = new Map();
  for (const {homeId,id,kind,period,dueDate,approvedExtension,status} of obligations) {
    if (status !== 'pending' || !homeId || !id) continue;
    if (!['monthly','annual','installment'].includes(kind)) continue;
    const due = approvedExtension ?? (kind === 'monthly' ? period+'-07' : dueDate);
    if (!reminderDates(due).includes(today)) continue;
    const key = JSON.stringify([homeId,id,due,today]);
    queue.set(key,{key,homeId,id,kind,due,today});
  }
  return [...queue.values()];
}
