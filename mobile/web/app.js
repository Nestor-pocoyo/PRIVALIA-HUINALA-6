import {STREETS,demoAddress,routeFor,demoMonths,outstanding,money,ANNUAL_CENTS,annualVisible,planOptions} from './model.mjs';
const $=id=>document.getElementById(id);
let address=null;
const months=demoMonths();
const season=annualVisible(new Date().getMonth()+1);
function option(label,value=label){const el=document.createElement('option');el.value=value;el.textContent=label;return el;}
function entry(label,value,paid=false){const li=document.createElement('li');const left=document.createElement('span');const right=document.createElement('span');left.textContent=label;right.textContent=value;if(paid)right.className='paid';li.append(left,right);return li;}
function go(route,replace=false){
  const next='#'+route;
  if(location.hash===next){render();return;}
  if(replace){history.replaceState(null,'',next);render();}else location.hash=next;
}
function render(){
  let route=routeFor(location.hash,address);
  if(route==='annual'&&!season){go('home',true);return;}
  if(location.hash!=='#'+route)history.replaceState(null,'','#'+route);
  for(const view of document.querySelectorAll('[data-screen]'))view.hidden=view.dataset.screen!==route;
  $('navigation').hidden=!address;
  $('logout').hidden=!address;
  for(const button of $('navigation').querySelectorAll('button')){
    if(button.dataset.go===route)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
  }
  if(address){
    const label=address.street+' · Vivienda DEMO';
    $('address-home').textContent=label;
    $('address-profile').textContent=label;
  }
  const heading=document.querySelector('section:not([hidden]) h1');
  if(heading)heading.focus({preventScroll:true});
  window.scrollTo(0,0);
}
function closeDemo(){
  address=null;
  $('access-form').reset();
  $('house').replaceChildren(option('Seleccionar vivienda',''));
  $('house').disabled=true;
  $('request-result').textContent='';
  go('access',true);
}
for(const street of STREETS)$('street').append(option(street));
$('street').addEventListener('change',()=>{
  $('house').replaceChildren(option('Seleccionar vivienda',''));
  $('house').disabled=!STREETS.includes($('street').value);
  if(!$('house').disabled)$('house').append(option('DEMO · Ejemplo','DEMO'));
});
$('access-form').addEventListener('submit',event=>{
  event.preventDefault();
  const selected=demoAddress($('street').value,$('house').value);
  if(!selected)return;
  address=selected;go('home',true);
});
for(const button of document.querySelectorAll('[data-go]'))button.addEventListener('click',()=>go(button.dataset.go));
$('logout').addEventListener('click',closeDemo);
$('close-profile').addEventListener('click',closeDemo);
$('balance').textContent=money(outstanding(months));
$('month-list').replaceChildren(...months.map(row=>entry(row.month,row.status+' · '+money(row.paidCents),row.status==='Pagado')));
$('receipt-list').replaceChildren(...months.filter(row=>row.status==='Pagado').reverse().map(row=>entry(row.month+' · Mensualidad',money(row.paidCents))));
$('annual-link').hidden=!season;
$('annual-price').textContent=money(ANNUAL_CENTS);
$('annual-season').textContent='Ventana provisional de diciembre y enero. No se habilitan pagos reales.';
for(const n of planOptions())$('plan').append(option(n+' '+(n===1?'pago':'pagos'),String(n)));
function updatePlan(){const n=Number($('plan').value);$('installments').replaceChildren(...Array.from({length:n},(_,i)=>entry('Pago '+(i+1)+' de '+n,'Por determinar')));}
$('plan').addEventListener('change',updatePlan);updatePlan();
$('request-preview').addEventListener('click',()=>{$('request-result').textContent='Ejemplo: '+$('request-kind').value+'. No se ha enviado ninguna solicitud.';});
window.addEventListener('hashchange',render);
render();
