import {STREETS,MONTHS,MONTHLY_CENTS,ANNUAL_CENTS,money,demoAddress,annualVisible} from './model.mjs';
import {demoResidentMonths,summarizeMonths,receiptAvailabilityLabel} from './resident-presentation.mjs';
const app=document.getElementById('app');
const icons={
 grid:'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
 home:'<path d="M3 10.5 12 3l9 7.5V21h-6v-7H9v7H3z"/>',
 building:'<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M9 7h1m4 0h1M9 11h1m4 0h1M9 15h1m4 0h1m-4 6v-3h2v3"/>',
 wallet:'<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 9h18m-5 5h5m-5 3h1"/>',
 receipt:'<path d="M6 3h9l4 4v14H6zM15 3v5h4M9 12h7m-7 4h7"/>',
 user:'<circle cx="12" cy="7.5" r="3.5"/><path d="M5 21v-3a7 7 0 0 1 14 0v3"/>',
 bell:'<path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5zm5 3a2 2 0 0 0 4 0"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M8 14h2m4 0h2m-8 4h2"/>',
 layers:'<path d="m12 3 9 5-9 5-9-5zm-9 9 9 5 9-5m-18 4 9 5 9-5"/>',
 chat:'<path d="M20 11.5a8 8 0 0 1-8 8H5l1.8-3A8 8 0 1 1 20 11.5z"/><path d="M9 11h6"/>',
 check:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
 pin:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0z"/><circle cx="12" cy="10" r="2.5"/>',
 arrow:'<path d="m9 5 7 7-7 7"/>',
 back:'<path d="m15 5-7 7 7 7"/>',
 shield:'<path d="m12 3 8 3v6c0 4-3 7-8 10-5-3-8-6-8-10V6z"/><path d="m8 12 3 3 5-6"/>',
 moon:'<path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11z"/>',
 logout:'<path d="M10 4H4v16h6m4-13 5 5-5 5m-6-5h11"/>',
 payment:'<path d="m17 7-10 10m0-8v8h8"/>',
 card:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 9h18m-14 5h4"/>',
 lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'
};
const icon=(name,extra='')=>'<svg class="icon '+extra+'" viewBox="0 0 24 24" aria-hidden="true">'+(icons[name]||icons.arrow)+'</svg>';
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let masked=false;
const fmt=cents=>masked?'••••':money(cents);
const annualSeason=annualVisible(Number(new Intl.DateTimeFormat('en-US',{timeZone:'America/Monterrey',month:'numeric'}).format(new Date())));
const year=2026;
const monthlyTotal=MONTHLY_CENTS*12;
const savings=monthlyTotal-ANNUAL_CENTS;
const regularBalance=MONTHLY_CENTS*4;
const residentMonths=demoResidentMonths();
// The demo covers a full year. A private cut needs its own authorized calendar.
const demoPeriods=MONTHS.map((_,i)=>year+'-'+String(i+1).padStart(2,'0')+'-01');
const summary=summarizeMonths(residentMonths,demoPeriods);
function monthlyReview(route,title){
 return page(route,heading(title)+'<div class="card" role="status"><h2>Revisión pendiente</h2><p>Saldo sin confirmar. Tesorería debe verificar los periodos y los importes.</p></div>');
}
const receipts=[
 ...(summary.status==='recorded'?residentMonths:[]).filter(x=>x.applied_cents>0).reverse().map(x=>({id:'demo-month-'+x.period,title:x.month+' 2026',type:'Mensualidad',detail:x.month+' 2026',amount:x.applied_cents,availability:'unavailable'})),
 {id:'demo-reg',title:'Regularización',type:'Regularización',detail:'Noviembre 2026',amount:MONTHLY_CENTS,availability:'unavailable'}
];
const privateRoutes=['community','reports','home','status','payments','regularization','annual','receipts','requests','profile','notifications','appearance','privacy','receipt-detail','request-new'];
let address=null,selected=null,filter='Todos',selectedReceipt=null,requestKind='Aclaración de pago',requestPreview=false;
let theme='dark';
try{const saved=localStorage.getItem('sector6-theme');if(['system','light','dark'].includes(saved))theme=saved;}catch{}
function applyTheme(){if(theme==='system')delete document.documentElement.dataset.theme;else document.documentElement.dataset.theme=theme;}
applyTheme();
const label=()=>address?esc(address.street)+' · Vivienda DEMO · Sector VI':selected?esc(selected.street)+' · Vivienda DEMO':'Vivienda DEMO';
const routeButton=(route,content,cls='primary')=>'<button class="'+cls+'" type="button" data-go="'+route+'">'+content+'</button>';
const actionButton=(action,content,cls='primary',value='')=>'<button class="'+cls+'" type="button" data-action="'+action+'" data-value="'+esc(value)+'">'+content+'</button>';
const glyph=name=>'<span class="glyph">'+icon(name)+'</span>';
const addr=()=>'<p class="address">'+icon('pin')+label()+'</p>';
const heading=(title,description='',showAddress=false)=>'<div class="heading"><h1 tabindex="-1">'+esc(title)+'</h1>'+(description?'<p class="muted">'+esc(description)+'</p>':'')+(showAddress?addr():'')+'</div>';
const top=(back='')=>'<header class="top">'+(back?'<button class="back" data-go="'+back+'" aria-label="Volver">'+icon('back')+'</button>':'<div><strong>Sector 6</strong><small>Privalia Huinalá</small></div>')+'<button class="icon-button" data-go="notifications" aria-label="Notificaciones">'+icon('bell')+'</button></header>';
const demo='<p class="demo-tag" role="status">Demostración · Datos ilustrativos · Sin conexión a Tesorería</p>';
const note=text=>'<p class="note">'+esc(text)+'</p>';
const row=(symbol,title,subtitle,amount='',route='',action='',value='')=>{
 const inside=glyph(symbol)+'<span class="row-main"><strong>'+esc(title)+'</strong>'+(subtitle?'<small>'+esc(subtitle)+'</small>':'')+'</span>'+(amount?'<span class="row-end">'+esc(amount)+'</span>':'')+((route||action)?icon('arrow','chevron'):'');
 return route||action?'<button type="button" class="row" '+(route?'data-go="'+route+'"':'data-action="'+action+'" data-value="'+esc(value)+'"')+'>'+inside+'</button>':'<div class="row">'+inside+'</div>';
};
const list=(items)=>'<ul class="list">'+items.map(item=>'<li>'+item+'</li>').join('')+'</ul>';
const logo=(small=false)=>'<div class="logo-frame'+(small?' small':'')+'"><img src="assets/logotipo_oficial_original.png" alt="Privalia Huinalá" class="official-logo" hidden><span class="logo-fallback">Privalia Huinalá<br>Logo oficial pendiente</span></div>';
const nav=(route)=>{
 const active=({community:'home',reports:'status',regularization:'payments',annual:'payments','receipt-detail':'receipts',requests:'profile','request-new':'profile',appearance:'profile',privacy:'profile',notifications:'profile'})[route]||route;
 return '<nav class="nav" aria-label="Navegación principal">'+[['status','home','Vivienda'],['payments','card','Pagos'],['home','grid','Inicio'],['receipts','receipt','Recibos'],['profile','user','Perfil']].map(([r,i,t])=>'<button type="button" data-go="'+r+'" '+(active===r?'aria-current="page"':'')+'><span class="nav-icon">'+icon(i)+'</span><span>'+t+'</span></button>').join('')+'</nav>';
};
const page=(route,content,back='')=>{
 const header=route==='home'?'<header class="mast">'+logo(true)+'<div><h1 tabindex="-1">Hola, residente</h1><small>'+label()+'</small></div><button class="icon-button" data-go="notifications" aria-label="Notificaciones">'+icon('bell')+'</button></header>':back?top(back):'';
 return '<main class="content view-'+route+'">'+header+content+demo+'</main>'+nav(route);
};
function coverageRing(){
 if(summary.status!=='recorded'||!summary.count)return '';
 const percentage=Math.round(100*summary.covered/summary.count);
 return '<div class="coverage"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44"/><circle cx="50" cy="50" r="44" pathLength="100" stroke-dasharray="'+percentage+' 100"/></svg><strong>'+percentage+'%</strong><small>Cobertura</small></div>';
}
function welcome(){return '<main class="onboarding"><div class="welcome-center">'+logo()+'<h1 tabindex="-1">Sector 6</h1><p>Tu comunidad, en un solo lugar.</p></div><div class="welcome-bottom">'+routeButton('access','Configurar mi vivienda')+routeButton('admin',icon('lock')+' Administración','secondary')+'</div></main>';}
function access(){return '<main class="onboarding">'+logo(true)+heading('Tu vivienda','Selecciona tu domicilio para continuar.')+'<form id="access-form"><div class="field"><label for="street">Calle</label><select id="street" required><option value="">Seleccionar calle</option>'+STREETS.map(s=>'<option'+(selected?.street===s?' selected':'')+'>'+esc(s)+'</option>').join('')+'</select></div><div class="field"><label for="house">Número de domicilio</label><select id="house" required '+(!selected?'disabled':'')+'><option value="">Seleccionar vivienda</option>'+(selected?'<option value="DEMO" selected>DEMO</option>':'')+'</select></div><button type="submit" class="primary">Continuar</button></form>'+note('Acceso de demostración. En producción se verificará tu identidad.')+routeButton('privacy','Aviso de privacidad','text-button')+'<div class="bottom-note">'+routeButton('welcome','Volver','secondary')+'</div></main>';}
function verify(){return '<main class="onboarding verification">'+icon('shield')+heading('Verifica tu acceso','Protegemos la información de tu vivienda.')+list([row('home',label(),'Vivienda de demostración')],true)+note('Servicio de autenticación pendiente de conexión.')+actionButton('enter-demo','Entrar a la demostración')+routeButton('access','Cambiar domicilio','secondary')+'</main>';}
// One real asset is available. Extra demo posts use a text cover.
const posts=[
 {category:'Mejora',title:'Iluminación del acceso',image:'assets/sector.png',text:'Ejemplo de una publicación sobre mejoras en la iluminación de la entrada.'},
 {category:'Evento',title:'Encuentro vecinal',text:'Ejemplo de un espacio para compartir fotografías de una convivencia del sector.'}
];
let postIndex=0;
function postCard(){
 const post=posts[postIndex];
 return '<button type="button" class="post-cover" data-go="community">'+
  (post.image?'<img src="'+esc(post.image)+'" alt="">':'')+
  '<span>'+esc(post.category)+' · '+(postIndex+1)+' / '+posts.length+'</span>'+
  '<strong>'+esc(post.title)+'</strong><small>Ver publicación de ejemplo</small></button>'+
  '<button class="post-next" type="button" data-action="next-post" aria-label="Siguiente publicación">'+icon('arrow')+'</button>';
}
function community(){
 const post=posts[postIndex];
 return page('community',heading(post.title,post.category+' · Demostración')+
  (post.image?'<img class="gate" src="'+esc(post.image)+'" alt="Acceso al sector">':'')+
  note(post.text)+'<h2>Mejoras y eventos</h2>'+list(posts.map((item,index)=>
   row('calendar',item.title,item.category,'','','post',String(index)))),'home');
}
function accountCard(){
 const known=summary.status==='recorded'&&summary.count>0;
 const title=!known?'Revisión pendiente':summary.outstanding===0?'Al corriente':'Saldo de mensualidades';
 const eye='<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>'+(masked?'<path d="M3 3L21 21"/>':'')+'</svg>';
 return '<section class="account"><div class="kv"><b>Cuenta residencial · Demo</b>'+
  '<button type="button" data-action="mask" aria-label="'+(masked?'Mostrar importes':'Ocultar importes')+'">'+eye+'</button></div>'+
  '<div class="kv"><div><small>'+title+'</small><strong>'+(known?fmt(summary.outstanding):'Sin confirmar')+'</strong></div>'+
  routeButton('payments','Ver pagos '+icon('arrow'),'account-link')+'</div>'+
  (known?'<div class="kv"><small>'+summary.covered+' de '+summary.count+' meses cubiertos</small><b>'+Math.round(summary.covered*100/summary.count)+'%</b></div>'+
  '<progress aria-label="Meses cubiertos" value="'+summary.covered+'" max="'+summary.count+'"></progress>':'')+'</section>';
}
function home(){
 const shortcuts=[['status','home','Mi vivienda'],['regularization','layers','Regularización'],
  ['receipts','receipt','Recibos'],['requests','chat','Mis solicitudes']];
 return page('home',accountCard()+
  '<div class="actions" role="group" aria-label="Accesos rápidos">'+shortcuts.map(([r,i,t])=>routeButton(r,glyph(i)+'<span>'+t+'</span>','')).join('')+'</div>'+
  '<div class="section-title"><h2>En tu sector</h2>'+routeButton('community','Ver todo','text-button')+'</div>'+
  '<section class="posts" aria-label="Mejoras y eventos">'+postCard()+'</section>'+
  list([row('bell','Avisos del sector','','','notifications'),row('layers','Convenio de regularización','1 de 5 pagos confirmados','','regularization')])+
 (annualSeason?list([row('calendar','Anualidad 2027','Periodo de referencia: 15 dic. – 15 ene.',fmt(ANNUAL_CENTS),'annual')]):'')+
 '<div class="section-title"><h2>Últimos movimientos</h2>'+routeButton('receipts','Ver todos','text-button')+'</div>'+list(receipts.slice(0,3).map(x=>row('payment',x.type,x.detail,fmt(x.amount),'','receipt',x.id))));
}
function status(){
 if(summary.status!=='recorded')return monthlyReview('status','Mi vivienda');

 const detail=residentMonths.map(x=>'<div class="month-detail"><div class="kv"><strong>'+esc(x.month)+'</strong><span class="'+(x.covered?'paid':'pending')+'">'+esc(x.label)+'</span></div><div class="kv"><small>Pago aplicado</small><strong>'+fmt(x.applied_cents)+'</strong></div><div class="kv"><small>Cobertura histórica</small><strong>'+fmt(x.historical_coverage_cents)+'</strong></div><div class="kv"><small>Saldo pendiente</small><strong>'+fmt(x.outstanding_cents)+'</strong></div></div>').join('');
 return page('status',heading('Mi vivienda')+list([row('home',label(),'Privalia Huinalá','','profile')])+'<div class="card balance">'+coverageRing()+'<div><small>Saldo registrado de mensualidades</small><div class="amount">'+fmt(summary.outstanding)+'</div><p class="muted">No equivale necesariamente a deuda vencida.</p></div></div><div class="two-col"><div class="card"><small>Cuotas cubiertas</small><strong>'+summary.covered+' de '+summary.count+'</strong><p class="muted">Incluye cobertura histórica</p></div><div class="card"><small>Cobertura histórica</small><strong>'+fmt(summary.historical)+'</strong><small>No es ingreso actual</small></div></div><div class="section-title"><h2>Historial mensual</h2><small>'+year+'</small></div><div class="month-grid">'+residentMonths.map(x=>'<div class="month"><strong>'+esc(x.month.slice(0,3))+'</strong><span class="'+(x.covered?'paid':'pending')+'">'+icon(x.covered?'check':'clock')+'</span><small>'+esc(x.label)+'</small></div>').join('')+'</div>'+list([row('receipt','Reportes mensuales','','','reports')])+'<h2>Detalle de mensualidades</h2><div class="card monthly-details">'+detail+'</div>'+note('Todos los importes son ejemplos sintéticos. No se han consultado ni conciliado registros del INDEX.'));
}
function payments(){
 if(summary.status!=='recorded')return monthlyReview('payments','Pagos');
return page('payments',heading('Pagos','Mensualidades · '+year)+'<div class="hero balance">'+coverageRing()+'<div><small>Saldo de mensualidades</small><strong class="amount">'+fmt(summary.outstanding)+'</strong><span>'+summary.covered+' de '+summary.count+' mensualidades cubiertas</span></div></div>'+actionButton('instructions',icon('card')+' Consultar instrucciones','primary')+'<p id="instructions" class="inline-status" role="status"></p>'+list([row('calendar','Mensualidades','Saldo: '+fmt(summary.outstanding),'','status'),row('layers','Regularización','1 de 5 pagos confirmados','','regularization'),...(annualSeason?[row('calendar','Anualidad 2027','Cuota anual: '+fmt(ANNUAL_CENTS),'','annual')]:[])])+'<h2>Historial de pagos</h2>'+list(residentMonths.filter(x=>x.applied_cents>0).slice(-4).reverse().map(x=>row('calendar',x.month,x.label,fmt(x.applied_cents),'status')))+'<h2>Información de pago</h2>'+note('Tesorería validará cada movimiento antes de confirmarlo.'));}
function regularization(){return page('regularization',heading('Regularización','Seguimiento de tu convenio',true)+'<div class="card"><small>Saldo por regularizar</small><div class="amount">'+fmt(regularBalance)+'</div><div class="kv"><small>1 de 5 pagos confirmados</small><strong>20%</strong></div><div class="progress" role="progressbar" aria-label="Pagos confirmados" aria-valuenow="20" aria-valuemin="0" aria-valuemax="100"><span></span></div></div><div class="section-title"><h2>Parcialidades</h2><small>Plan 1:5</small></div>'+list(Array.from({length:5},(_,i)=>row(i===0?'check':'clock','Pago '+(i+1)+' de 5',i===0?'Confirmado · 15 nov. 2026':'Pendiente',fmt(MONTHLY_CENTS),'',i===0?'receipt':'',i===0?'demo-reg':'')))+note('Plan ilustrativo. Los importes reales, pagos adelantados y condiciones se validarán en Tesorería.'),'payments');}
function annual(){return page('annual',heading('Anualidad','Ejercicio de referencia 2027')+'<div class="hero"><small>Cuota anual</small><strong class="amount">'+fmt(ANNUAL_CENTS)+'</strong><small>Periodo de referencia: 15 dic. – 15 ene.</small></div><h2>Beneficio anual</h2><div class="card"><div class="kv"><span>12 mensualidades de '+fmt(MONTHLY_CENTS)+'</span><strong>'+fmt(monthlyTotal)+'</strong></div><div class="kv"><strong>Ahorro estimado</strong><strong class="paid">'+fmt(savings)+'</strong></div><small>'+((savings/monthlyTotal)*100).toFixed(2)+'% de descuento si la cuota mensual no cambia.</small></div>'+note('La disponibilidad y elegibilidad deberán confirmarse con Tesorería.')+actionButton('conditions','Consultar condiciones')+'<p id="conditions" class="inline-status" role="status"></p>','payments');}
function receiptPage(){const filtered=receipts.filter(x=>filter==='Todos'||x.type===filter);return page('receipts',heading('Recibos')+'<div class="field"><label for="receipt-year" class="sr-only">Ejercicio</label><select id="receipt-year"><option>2026</option></select></div><div class="tabs" role="group" aria-label="Filtrar comprobantes">'+['Todos','Mensualidad','Regularización'].map(f=>'<button type="button" data-action="filter" data-value="'+f+'" aria-pressed="'+(f===filter)+'">'+f+'</button>').join('')+'</div>'+'<input type="search" id="search-receipts" placeholder="Buscar por mes o concepto" aria-label="Buscar comprobantes"><p id="empty-search" hidden>Sin resultados</p>'+list(filtered.map(x=>row('receipt',x.title,x.type+' · '+receiptAvailabilityLabel(x.availability),fmt(x.amount),'','receipt',x.id)))+note('Los PDF oficiales estarán disponibles después de la integración segura. No se generan comprobantes ficticios.'));}
function receiptDetail(){const r=receipts.find(x=>x.id===selectedReceipt);return page('receipt-detail',heading('Detalle del movimiento','Comprobante de demostración')+(r?'<div class="card"><div class="kv"><span>Concepto</span><strong>'+esc(r.type)+'</strong></div><div class="kv"><span>Periodo</span><strong>'+esc(r.detail)+'</strong></div><div class="kv"><span>Importe de ejemplo</span><strong>'+fmt(r.amount)+'</strong></div></div>':'')+note('PDF no disponible. No es un comprobante oficial. El PDF se habilitará únicamente después de comprobar el archivo privado y los permisos.'),'receipts');}
function requests(){return page('requests',heading('Mis solicitudes','Seguimiento de trámites residenciales.')+routeButton('request-new','+ Nueva solicitud')+'<h2>Actividad</h2>'+list([row('chat','Aclaración de pago','SOL-DEMO-001','En revisión'),row('receipt','Constancia de no adeudo','SOL-DEMO-002','Resuelta')],true)+note('Actividad ficticia. Las solicitudes no se envían a administración.'),'profile');}
function newRequest(){return page('request-new',heading('Nueva solicitud','Selecciona el tipo de trámite.')+'<div class="field"><label for="request-kind">Tipo de solicitud</label><select id="request-kind">'+['Aclaración de pago','Comprobante','Constancia de no adeudo','Tarjeta de acceso','Prórroga','Regularización','Sugerencia','Otro'].map(k=>'<option'+(requestKind===k?' selected':'')+'>'+esc(k)+'</option>').join('')+'</select></div>'+actionButton('preview-request','Ver solicitud de ejemplo')+(requestPreview?note('Ejemplo: '+requestKind+'. No se ha enviado ninguna solicitud.'):'')+note('No ingreses datos personales ni información bancaria.'),'requests');}
function profile(){return page('profile',heading('Perfil')+list([row('user','Residente',label())],true)+'<h2>Mi cuenta</h2>'+list([row('chat','Mis solicitudes','Seguimiento de trámites','','requests'),row('bell','Notificaciones','Centro de avisos','','notifications'),row('moon','Apariencia',theme==='system'?'Sistema':theme==='light'?'Modo claro':'Modo oscuro','','appearance'),row('shield','Privacidad y seguridad','Protección de datos','','privacy'),row('home','Cambiar vivienda','Seleccionar domicilio','','','change-home'),row('logout','Cerrar sesión','Salir de la demostración','','','logout')]));}
function notifications(){return page('notifications',heading('Notificaciones','Centro de avisos')+note('Si tu mensualidad está pendiente, los recordatorios corresponden al día 4 y al corte del día 7. Para convenios y anualidades, tres días antes y al vencer.')+note('No hay avisos reales. Las notificaciones push se habilitarán cuando exista un servicio autorizado.'),'profile');}
function appearance(){return page('appearance',heading('Apariencia','Selecciona cómo se verá la aplicación.')+'<div class="tabs theme-group" role="group" aria-label="Tema">'+[['system','Sistema'],['light','Claro'],['dark','Oscuro']].map(([v,t])=>'<button data-action="theme" data-value="'+v+'" aria-pressed="'+(theme===v)+'">'+t+'</button>').join('')+'</div>','profile');}
function privacy(){const content=heading('Privacidad y seguridad','Información de la demostración')+note('Esta versión no solicita credenciales ni almacena datos financieros. La selección de vivienda no verifica la identidad. El aviso de privacidad oficial y la autenticación están pendientes.');return address?page('privacy',content,'profile'):'<main class="onboarding">'+content+routeButton('access','Volver','secondary')+'</main>';}
function admin(){
 return '<main class="onboarding">'+logo(true)+heading('Administración','Acceso exclusivo para cuentas autorizadas.')+
 note('Se requiere contraseña y autorización del servidor. El acceso está deshabilitado en esta demostración.')+
 routeButton(address?'profile':'welcome','Volver','secondary')+'</main>';
}
function reports(){
 return page('reports',heading('Reportes mensuales','Documentos publicados por Tesorería')+
 note('No hay reportes disponibles en la demostración.')+
 routeButton('receipts','Mis comprobantes de pago','secondary'),'status');
}
const screens={community,admin,reports,welcome,access,verify,home,status,payments,regularization,annual,receipts:receiptPage,'receipt-detail':receiptDetail,requests,'request-new':newRequest,profile,notifications,appearance,privacy};
function normalize(route){if(route==='admin')return route;if(!address){if(route==='privacy')return route;if(route==='verify'&&selected)return route;return route==='access'?'access':'welcome';}if(route==='annual'&&!annualSeason)return 'home';if(route==='receipt-detail'&&!selectedReceipt)return 'receipts';return privateRoutes.includes(route)?route:'home';}
function go(route,replace=false){const r=normalize(route);if(replace){history.replaceState(null,'','#'+r);render();}else if(location.hash==='#'+r){render();}else location.hash=r;}
function render(){
 const route=normalize(location.hash.slice(1));if(location.hash!=='#'+route)history.replaceState(null,'','#'+route);
 app.innerHTML=screens[route]();
 for(const img of app.querySelectorAll('.official-logo')){
   const show=()=>{if(!img.naturalWidth)return;img.hidden=false;img.nextElementSibling.hidden=true;};
   img.addEventListener('load',show,{once:true});if(img.complete)show();
 }
 const h=app.querySelector('h1');if(h)h.focus({preventScroll:true});window.scrollTo(0,0);
}
let touchStart=null;
app.addEventListener('touchstart',event=>{
 touchStart=event.target.closest('.posts')&&event.touches.length===1?event.touches[0]:null;
},{passive:true});
app.addEventListener('touchend',event=>{
 if(!touchStart)return;
 const dx=touchStart.clientX-event.changedTouches[0].clientX;
 const dy=touchStart.clientY-event.changedTouches[0].clientY;
 touchStart=null;
 if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)*2)app.querySelector('.post-next')?.click();
},{passive:true});
app.addEventListener('click',event=>{
 const b=event.target.closest('button');if(!b||!app.contains(b))return;
 if(b.dataset.go){if(b.dataset.go==='request-new')requestPreview=false;go(b.dataset.go);return;}
 const a=b.dataset.action,v=b.dataset.value;
 if(a==='mask'){
   masked=!masked;render();
   app.querySelector('[data-action="mask"]')?.focus({preventScroll:true});
 }
 if(a==='next-post'){
   postIndex=(postIndex+1)%posts.length;
   const panel=app.querySelector('.posts');
   panel.innerHTML=postCard();
   panel.querySelector('.post-cover').focus({preventScroll:true});
 }
 if(a==='post'&&posts[Number(v)]){postIndex=Number(v);render();}
 if(a==='enter-demo'&&selected){address=selected;go('home',true);}
 if(a==='logout'||a==='change-home'){masked=false;postIndex=0;address=null;selected=null;selectedReceipt=null;filter='Todos';requestKind='Aclaración de pago';requestPreview=false;go(a==='logout'?'welcome':'access',true);}
 if(a==='receipt'&&receipts.some(x=>x.id===v)){selectedReceipt=v;go('receipt-detail');}
 if(a==='filter'&&['Todos','Mensualidad','Regularización'].includes(v)){filter=v;render();}
 if(a==='theme'&&['system','light','dark'].includes(v)){theme=v;try{localStorage.setItem('sector6-theme',v);}catch{}applyTheme();render();}
 if(a==='preview-request'){requestPreview=true;render();}
 if(a==='instructions')document.getElementById('instructions').textContent='Consulta las instrucciones oficiales de Tesorería. No se muestran cuentas bancarias ni se procesan pagos en esta versión.';
 if(a==='conditions')document.getElementById('conditions').textContent='Precio de referencia: '+fmt(ANNUAL_CENTS)+'. Disponibilidad y elegibilidad pendientes de validación.';
});
app.addEventListener('input',event=>{
 if(event.target.id!=='search-receipts')return;
 const fold=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
 const term=fold(event.target.value);
 const items=[...app.querySelectorAll('.list li')];
 for(const item of items)item.hidden=!fold(item.textContent).includes(term);
 document.getElementById('empty-search').hidden=items.some(item=>!item.hidden);
});
app.addEventListener('change',event=>{
 if(event.target.id==='street'){
   const house=document.getElementById('house'),valid=STREETS.includes(event.target.value);
   house.replaceChildren(new Option('Seleccionar vivienda',''));house.disabled=!valid;if(valid)house.append(new Option('DEMO · Ejemplo','DEMO'));
 }
 if(event.target.id==='request-kind'){requestKind=event.target.value;requestPreview=false;}
});
app.addEventListener('submit',event=>{
 if(event.target.id!=='access-form')return;event.preventDefault();
 selected=demoAddress(document.getElementById('street').value,document.getElementById('house').value);
 if(selected)go('verify');
});
window.addEventListener('hashchange',render);render();
