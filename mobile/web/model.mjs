// Datos de demostración. Nunca utilizar como registros de Tesorería.
export const MONTHS = Object.freeze(['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']);
export const STREETS = Object.freeze(['Calipso','Clio','Olimpia','Orión','París']);
export const ROUTES = Object.freeze(['access','home','status','regularization','receipts','annual','requests','profile']);
export const MONTHLY_CENTS = 34000;
export const ANNUAL_CENTS = 350000;
export function money(cents) {
  if (!Number.isSafeInteger(cents)) throw new TypeError('Importe inválido');
  return new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(cents/100);
}
export function demoAddress(street, number) {
  return STREETS.includes(street) && number === 'DEMO' ? {street,number} : null;
}
export function routeFor(hash, address) {
  const route = String(hash).replace(/^#/, '');
  if (!address) return 'access';
  return ROUTES.includes(route) && route !== 'access' ? route : 'home';
}
export function demoMonths() {
  return MONTHS.map((month,index)=>({month, status:index<10?'Pagado':'Pendiente',dueCents:MONTHLY_CENTS,paidCents:index<10?MONTHLY_CENTS:0}));
}
export function outstanding(rows) {
  return rows.reduce((sum,row)=>{
    if(!Number.isSafeInteger(row.dueCents)||!Number.isSafeInteger(row.paidCents)||row.dueCents<0||row.paidCents<0) throw new TypeError('Registro inválido');
    return sum+Math.max(0,row.dueCents-row.paidCents);
  },0);
}
export function annualVisible(month) { return month===12 || month===1; }
export function planOptions() {return Array.from({length:12},(_,i)=>i+1);}
