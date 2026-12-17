// Explicitly mounted by a private runtime only; never auto-connect the public demo.
// Data is rendered exclusively as text. The caller supplies an authenticated session controller.
import {privateResidentView} from './resident-private-view.mjs';
export function mountPrivateResident(root,{session,year=new Date().getFullYear(),recovery,managedRuntime=false}={}){
 if(!root?.ownerDocument||typeof session?.state!=='function'||typeof session?.signIn!=='function'||typeof session?.signOut!=='function'||typeof session?.selectHome!=='function')throw Error('INVALID_CONFIG');
 if(recovery!==undefined&&(typeof recovery?.state!=='function'||typeof recovery?.request!=='function'||typeof recovery?.complete!=='function'||typeof recovery?.subscribe!=='function'))throw Error('INVALID_CONFIG');
 const d=root.ownerDocument;let generation=0,disposed=false,busy=false,receiptList=null,recoveryShown=false;
 const el=(tag,content,cls)=>{const n=d.createElement(tag);if(content!==undefined)n.textContent=content;if(cls)n.className=cls;return n};
 const button=(label,fn,cls='primary')=>{const b=el('button',label,cls);b.type='button';b.addEventListener('click',fn);return b};
 const tabs=[
  ['status','Vivienda','M3 10.5 12 3l9 7.5V21h-6v-7H9v7H3z'],
  ['payments','Pagos','M5 5h14q2 0 2 2v10q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM3 9h18M7 14h4'],
  ['home','Inicio','M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'],
  ['receipts','Recibos','M6 3h9l4 4v14H6zM15 3v5h4M9 12h7m-7 4h7'],
  ['profile','Perfil','M15.5 7.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0M5 21v-3a7 7 0 0 1 14 0v3']
 ];
 let tab='home',masked=false;
 const shortcuts=[
  ['status','Mi vivienda',tabs[0][2]],
  ['payments','Regularización','m12 3 9 5-9 5-9-5zm-9 9 9 5 9-5m-18 4 9 5 9-5','plan'],
  ['receipts','Recibos',tabs[3][2]],
  ['profile','Mis solicitudes','M20 11.5a8 8 0 0 1-8 8H5l1.8-3A8 8 0 1 1 20 11.5zM9 11h6','requests']
 ];
 function switchTab(key,panel){
  if(disposed||busy)return;
  tab=key;render();
  const target=panel&&root.querySelector('[data-program="'+panel+'"]');
  if(target){
   target.open=true;
   target.querySelector('summary').focus({preventScroll:true});
   target.scrollIntoView({block:'start'});
   return;
  }
  const title=root.querySelector('h1');
  if(title){title.tabIndex=-1;title.focus({preventScroll:true});d.defaultView.scrollTo(0,0)}
 }
 function makeIcon(path,cls){
   const icon=el('span',undefined,cls);
   const svg=d.createElementNS('http://www.w3.org/2000/svg','svg');
   svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('class','icon');
   const shape=d.createElementNS(svg.namespaceURI,'path');shape.setAttribute('d',path);
   svg.append(shape);icon.append(svg);return icon;
 }
 function navigation(){
  const nav=el('nav',undefined,'nav');
  nav.setAttribute('aria-label','Navegación principal');
  for(const [key,label,path] of tabs){
   const item=button('',()=>switchTab(key),'private-tab');
   const icon=makeIcon(path,'nav-icon');item.append(icon,el('span',label));
   if(tab===key)item.setAttribute('aria-current','page');
   nav.append(item);
  }
  root.append(nav);
 }
 function programCards(main,programs){
  const format=new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'});
  const money=cents=>masked?'••••':format.format(cents/100);
  const date=value=>new Intl.DateTimeFormat('es-MX',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(value+'T00:00:00Z'));
  const labels={paid:'Pagado',pending:'Pendiente',review:'En revisión',eligible:'Elegible',ineligible:'No elegible',reviewing:'En revisión',in_progress:'En proceso',resolved:'Resuelta',rejected:'Rechazada'};
  const group=title=>{
   const card=el('details',undefined,'card monthly-breakdown program-card');
   card.append(el('summary',title));main.append(card);return card;
  };
  const line=(card,title,value)=>{
   const row=el('div',undefined,'kv');row.append(el('span',title),el('strong',value));card.append(row);
  };
  if(tab==='home'){
   if(programs?.posts?.length){
    main.append(el('h2','En tu sector','sector-heading'));
    const published=new Intl.DateTimeFormat('es-MX',{dateStyle:'medium',timeZone:'America/Monterrey'});
    for(const [index,post] of programs.posts.entries()){
     const card=group(post.title);
     const kind=post.kind==='notice'?'Aviso':'Mejora';
     if(index===0){
      card.classList.add('sector-cover');
      const summary=card.querySelector('summary');
      summary.textContent='';
      summary.append(el('span',kind+' · 1 / '+programs.posts.length,'post-kind'),el('strong',post.title),el('span','Leer publicación','post-action'));
     }
     card.append(el('small',kind+' · '+published.format(new Date(post.published_at))),el('p',post.description));
    }
   }
   if(programs?.notices.length){
    const notice=el('section',undefined,'card program-notices');
    notice.append(el('h2','Avisos del '+date(programs.today)));
    for(const item of programs.notices){
     const name={monthly:'Mensualidad',annual:'Anualidad',installment:'Pago de convenio'}[item.kind];
     notice.append(el('p',name+' · Vence el '+date(item.due)));
    }
    notice.append(button('Consultar pagos',()=>switchTab('payments'),'secondary'));main.append(notice);
   }
   return;
  }
  if(tab==='profile'||tab==='payments'){
   const requests=group('Mis solicitudes');
   requests.setAttribute('data-program','requests');
   if(!programs?.requests.length)requests.append(el('p','No hay solicitudes de regularización o prórroga publicadas para esta cuenta.','muted'));
   else for(const row of programs.requests)line(requests,(row.kind==='extension'?'Prórroga':'Regularización')+' · '+row.folio,labels[row.status]);
  }
  if(tab!=='payments')return;
  const rows=programs?.installments??[];
  const plan=group('Regularización'+(rows.length?' · '+rows.filter(r=>r.status==='paid').length+' de '+rows.length+' pagos confirmados':''));
  plan.setAttribute('data-program','plan');
  if(!rows.length)plan.append(el('p','Sin calendario publicado. Tesorería debe confirmar el convenio y sus fechas.','muted'));
  for(const r of rows)line(plan,'Pago '+r.number+' · '+date(r.due),labels[r.status]+' · '+money(r.amount_cents));
  const a=programs?.annual;
  if(a){
   const annual=group('Anualidad '+a.year);
   line(annual,'Cuota anual',money(a.amount_cents));
   line(annual,'Estado',labels[a.status]);
   if(a.due&&['pending','eligible'].includes(a.status))line(annual,'Fecha límite',date(a.due));
  }
 }
 function render(message=''){

  if(disposed)return;
  root.replaceChildren();const main=el('main',undefined,'content private-resident');root.append(main);
  const header=el('header'),title=el('h1','Sector 6 · Mi vivienda');
  header.append(title);main.append(header);
  if(message){const p=el('p',message,'note');p.setAttribute('role','status');main.append(p)}
  recoveryShown=recovery?.state().status==='recovery_ready';
  if(recoveryShown){
   const form=el('form'),password=el('input'),label=el('label','Nueva contraseña');
   password.type='password';password.autocomplete='new-password';password.required=true;password.minLength=8;password.maxLength=1024;label.append(password);
   const submit=el('button','Actualizar contraseña','primary');submit.type='submit';form.append(label,submit);main.append(form);
   form.addEventListener('submit',e=>{e.preventDefault();const value=password.value;password.value='';void run(async()=>{
    if(session.state().status==='authenticated')await session.signOut();
    await recovery.complete(value);
   },'No se confirmó el resultado. La contraseña podría haber cambiado; intenta iniciar sesión o solicita otro enlace.','Actualizando contraseña…','Contraseña actualizada. Inicia sesión de nuevo.');});
   return;
  }
  const view=privateResidentView(session.state(),year);
  if(view.mode!=='publication'||receiptList?.home!==view.home?.id)receiptList=null;
  if(view.mode==='signed_out'){
   tab='home';masked=false;
   main.append(el('p','Entra con tu cuenta para consultar tus viviendas autorizadas.','muted'));
   const form=el('form'),email=el('input'),password=el('input');
   const label1=el('label','Correo electrónico'),label2=el('label','Contraseña');
   email.type='email';email.autocomplete='username';email.required=true;email.maxLength=254;
   password.type='password';password.autocomplete='current-password';password.required=true;password.maxLength=1024;
   label1.append(email);label2.append(password);const submit=el('button','Iniciar sesión','primary');submit.type='submit';
   const toggle=button('Mostrar contraseña',()=>{
    const hidden=password.type==='password';
    password.type=hidden?'text':'password';
    toggle.textContent=hidden?'Ocultar contraseña':'Mostrar contraseña';
   },'text-button');
   form.append(label1,label2,toggle,submit);main.append(form);
   form.addEventListener('submit',e=>{e.preventDefault();const credentials=[email.value,password.value];password.value='';void run(()=>session.signIn(...credentials),'No fue posible iniciar sesión.');});
   if(recovery)main.append(button('Recuperar contraseña',()=>{if(!email.reportValidity())return;const value=email.value;void run(()=>recovery.request(value),'No fue posible solicitar la recuperación.','Solicitando recuperación…','Si existe una cuenta, recibirás instrucciones.');},'secondary'));
   return;
  }
  const logout=button('Cerrar sesión',()=>void run(()=>session.signOut(),'La sesión local se cerró, pero no se confirmó el cierre remoto.'),'secondary');
  if(view.mode==='publication'){
   navigation();
   title.textContent=tabs.find(([key])=>key===tab)[1];
   main.classList.add('private-'+tab);
  }else tab='home';
  const profile=tab==='profile';
  if(view.mode==='choose_home'||profile){
   receiptList=null;
   main.append(el('h2','Viviendas autorizadas'));
   if(!view.homes.length&&!message)main.append(el('p','No hay una vivienda autorizada para esta cuenta.'));
   for(const h of view.homes){
    const current=h.id===view.home?.id;
    const label=current?'Volver a '+h.label:profile?'Cambiar a '+h.label:h.label;
    const choice=button(label,()=>{
     tab='home';
     void run(()=>session.selectHome(h.id),'No fue posible consultar esta vivienda.','Consultando vivienda…');
    },'secondary');
    if(current)choice.setAttribute('aria-current','true');
    main.append(choice);
   }
   if(typeof session.refreshHomes==='function'){
    main.append(button('Actualizar viviendas',()=>void run(()=>session.refreshHomes(),
     'No se pudo actualizar el acceso. Intenta de nuevo.','Verificando viviendas…'),'secondary'));
   }
   if(profile){
    programCards(main,view.programs);
    const group=el('div',undefined,'appearance-options');
    group.setAttribute('role','group');group.setAttribute('aria-label','Apariencia');
    const theme=d.documentElement.dataset;
    for(const [key,name] of [['light','Claro'],['dark','Oscuro'],['system','Sistema']]){
     const option=button(name,()=>{
      if(key==='system')delete theme.theme;else theme.theme=key;
      for(const child of group.children)child.setAttribute('aria-pressed',String(child===option));
     },'secondary');
     option.setAttribute('aria-pressed',String(key===(theme.theme||'system')));
     group.append(option);
    }
    main.append(el('h2','Apariencia'),group);
   }
   main.append(logout);
   return;
  }
  const home=tab==='home';
  const total=view.monthlyTotal;
  const amount=total&&(masked?'••••':total.amount);
  const coverage=total&&(total.covered+' de '+total.count+' mensualidades cubiertas');
  if(tab!=='receipts')receiptList=null;
  if(home){
   header.className='mast';
   const brand=el('div',undefined,'logo-frame small'),logo=el('img',undefined,'official-logo');
   logo.alt='Privalia Huinalá';logo.src='assets/logotipo_oficial_original.png';
   brand.append(logo);
   const greeting=el('div');title.textContent='Hola, residente';
   greeting.append(title,el('small',view.home.label+' · Sector VI'));
   const empty=el('p','No hay avisos publicados para esta vivienda.','note');
   empty.hidden=true;
   const bell=button('',()=>{
    const notice=main.querySelector('.program-notices')||main.querySelector('.sector-heading')||empty;
    notice.hidden=false;notice.tabIndex=-1;notice.focus({preventScroll:true});
    notice.scrollIntoView({block:'center'});
   },'icon-button');
   bell.setAttribute('aria-label','Ver avisos');
   bell.append(makeIcon('M5 17h14l-2-3V9a5 5 0 0 0-10 0v5zm5 3a2 2 0 0 0 4 0','bell-mark'));
   header.append(brand,greeting,bell);
   main.append(empty);
   const card=el('section',undefined,'account');
   const head=el('div',undefined,'kv');
   const visibility=button('',()=>{
    masked=!masked;render();root.querySelector('.account button')?.focus({preventScroll:true});
   },'text-button');
   visibility.setAttribute('aria-label',masked?'Mostrar importes':'Ocultar importes');
   visibility.append(makeIcon('M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0'+(masked?'M3 3L21 21':''),'bell-mark'));
   head.append(el('b','Cuenta residencial'),visibility);
   const body=el('div',undefined,'kv'),address=el('div');
   if(total)address.append(el('small','Saldo de mensualidades'),el('strong',amount));
   else address.append(el('small','Saldo de mensualidades'),el('strong','Por confirmar'));
   body.append(address,button('Ver pagos',()=>switchTab('payments'),'account-link'));
   const covered=el('small',coverage||'Saldo pendiente de conciliación','coverage-caption');
   if(total?.count)covered.append(el('b',Math.round(100*total.covered/total.count)+'%'));
   card.append(head,body,covered);
   if(total){
    const bar=el('progress');bar.max=total.count;bar.value=total.covered;
    bar.setAttribute('aria-label',coverage);
    card.append(bar);
   }
   const links=el('div',undefined,'resident-links');
   links.setAttribute('role','group');links.setAttribute('aria-label','Accesos rápidos');
   for(const [key,name,path,panel] of shortcuts){
    const link=button('',()=>switchTab(key,panel),'resident-link');
    link.setAttribute('aria-label','Abrir '+name);
    link.append(makeIcon(path,'shortcut-icon'),el('span',name));links.append(link);
   }
   main.append(card,links);
  }else main.append(el('h2',view.home.label));
  if((tab==='payments'||tab==='status')&&total&&total.count>0){
   const card=el('section',undefined,(tab==='payments'?'account':'card')+' resident-summary');
   const info=el('div'),percent=Math.round(100*total.covered/total.count);
   info.append(el('small','Saldo de mensualidades'),el('strong',amount),el('small',coverage));
   const ring=el('div',undefined,'resident-ring');
   ring.style.setProperty('--coverage',percent+'%');
   ring.append(el('b',percent+'%'),el('span','Cobertura'));
   card.append(info,ring);main.append(card);
  }else if(tab==='payments'){
   main.append(el('p','Saldo pendiente de conciliación','note'));
  }
  if(home||tab==='payments')programCards(main,view.programs);
  if(total&&(home||tab==='payments'||tab==='status')){
   main.append(el('p','El saldo incluye solo las mensualidades registradas. Puede incluir cuotas aún no vencidas.','note'));
  }
  if(home||tab==='status'){
   main.append(el('p','Última publicación: '+new Intl.DateTimeFormat('es-MX',{dateStyle:'medium',timeZone:'America/Monterrey'}).format(new Date(view.publishedAt)),'muted'));
   if(!total)main.append(el('p','Información publicada por Tesorería, pendiente de conciliación. No se muestra un saldo calculado.','note'));
   main.append(button('Actualizar información',()=>void run(()=>session.selectHome(view.home.id),'No fue posible actualizar la vivienda.','Consultando vivienda…'),'secondary'));
  }
  if(tab==='status'){
   main.append(el('h2','Estado mensual · '+year));
   const months=el('ul',undefined,'month-grid');
   for(const m of view.months)months.append(el('li',m.month+' · '+m.status,'month'));
   main.append(months);
   if(view.reviewRequired)main.append(el('p','Hay mensualidades por revisar. Consulta a Tesorería para confirmar los importes.','note'));
   const available=view.months.filter(m=>m.detail);
   if(available.length){
    main.append(el('h2','Detalle de mensualidades'));
    const value=amount=>masked?'••••':amount;
    for(const m of available){
     const block=el('details',undefined,'card monthly-breakdown');
     block.append(el('summary',m.month+' · '+m.status));
     for(const [label,amount] of [['Cuota',m.detail.charge],['Pago aplicado',m.detail.applied],['Cobertura histórica',m.detail.historical],['Saldo del mes',m.detail.remaining]]){
      const line=el('div',undefined,'kv');
      line.append(el('span',label),el('strong',value(amount)));
      block.append(line);
     }
     main.append(block);
    }
    main.append(el('p','La cobertura histórica corresponde a periodos reconocidos por Tesorería. Se muestra por separado del dinero recibido.','note'));
   }
  }
  if(home||tab==='payments'){
   main.append(el('h2','Movimientos publicados'));
   if(!view.payments.length)main.append(el('p','No hay movimientos publicados.'));
   const entries=[];
   if(!home&&view.payments.length){
    const search=el('input'),count=el('p','','muted');
    search.type='search';search.autocomplete='off';search.maxLength=100;
    search.placeholder='Buscar por mes, fecha o concepto';
    search.setAttribute('aria-label',search.placeholder);count.setAttribute('role','status');
    const normalize=value=>value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    search.addEventListener('input',()=>{
     const words=normalize(search.value.trim()).split(/\s+/);
     let visible=0;
     for(const [row,value] of entries){
      row.hidden=!words.every(word=>normalize(value).includes(word));
      if(!row.hidden)visible++;
     }
     count.textContent=visible?visible+' de '+entries.length+' movimientos':'Sin coincidencias';
    });
    main.append(search,count);
   }
   for(const p of home?view.payments.slice(0,3):view.payments){
    const row=el('section',undefined,'card');
    entries.push([row,[p.concept,p.date,p.period,p.status].join(' ')]);
    row.append(el('strong',p.concept+' · '+(masked?'••••':p.amount)),el('p',p.date+' · '+p.period),el('p',p.status),el('small',p.receipt));
    main.append(row);
   }
  }
  if(tab==='receipts'&&(typeof session.listReceipts!=='function'||typeof session.downloadReceipt!=='function')){
   main.append(el('p','La consulta de comprobantes no está disponible.','note'));
  }
  if((home||tab==='receipts')&&typeof session.listReceipts==='function'&&typeof session.downloadReceipt==='function'){
   main.append(el('h2','Comprobantes'));
   main.append(button('Consultar comprobantes',()=>{tab='receipts';void run(async()=>{const current=generation;const rows=await session.listReceipts();if(current===generation&&!disposed)receiptList={home:view.home.id,rows}},'No fue posible consultar los comprobantes.','Consultando comprobantes…')},'secondary'));
   if(receiptList){
    if(!receiptList.rows.length)main.append(el('p','No hay comprobantes elegibles.'));
    const search=el('input');
    search.type='search';search.autocomplete='off';
    search.placeholder='Buscar por folio o fecha';
    search.setAttribute('aria-label',search.placeholder);
    const result=el('p',undefined,'muted');
    result.setAttribute('role','status');
    const cards=[];
    const fold=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
    function filter(){
     const term=fold(search.value||'');
     let count=0;
     for(const {row,key} of cards){
      row.hidden=!key.includes(term);
      if(!row.hidden)count++;
     }
     result.textContent=count===0?'Sin coincidencias':count===1?'1 comprobante':count+' comprobantes';
    }
    if(receiptList.rows.length)main.append(search,result);
    for(const r of receiptList.rows){
     const row=el('section',undefined,'card');
     const date=r.date?new Intl.DateTimeFormat('es-MX',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(r.date)):'Fecha no disponible';
     cards.push({row,key:fold([r.folio,date,r.date,r.date?.split('-').reverse().join('/')].join(' '))});
     row.append(el('strong','Folio '+r.folio),el('p',date),el('small','Archivo sujeto a verificación al descargar.'));
     row.append(button('Descargar PDF · '+r.folio,()=>void run(async()=>{
      const current=generation,bytes=await session.downloadReceipt(r.id);
      if(disposed||current!==generation||session.state().selected!==view.home.id)return;
      const win=d.defaultView,url=win.URL.createObjectURL(new win.Blob([bytes],{type:'application/pdf'}));
      const a=el('a');a.href=url;a.download='comprobante.pdf';a.hidden=true;root.append(a);
      try{a.click()}finally{a.remove();win.setTimeout(()=>win.URL.revokeObjectURL(url),1000)}
     },'El comprobante no está disponible o tu acceso no está autorizado.','Verificando comprobante…'),'secondary'));
     main.append(row);
    }
    search.addEventListener('input',filter);
    filter();
   }
  }
  if(home||tab==='receipts')main.append(logout);
 }
 function clearForPending(label){receiptList=null;root.replaceChildren(el('p',label,'note'));root.append(button('Cerrar sesión',()=>void run(()=>session.signOut(),'La sesión local se cerró; no se confirmó el cierre remoto.'),'secondary'))}
 async function run(action,errorMessage,label='Verificando sesión…',successMessage=''){
  const current=++generation;busy=true;clearForPending(label);
  try{await action();if(!disposed&&current===generation)render(successMessage)}
  catch(error){
   if(disposed||current!==generation)return;
   try{
    if(error?.message==='HOME_UNAVAILABLE'&&session.state().status==='authenticated'){
     const remaining=session.state().homes.length;
     render(remaining?'Ya no tienes acceso a esa vivienda. Elige otra vivienda autorizada.':'Ya no tienes viviendas autorizadas. Actualiza la lista o consulta a Administración.');
     const notice=root.querySelector('[role=status]');
     if(notice){notice.tabIndex=-1;notice.focus()}
    }else render(errorMessage);
   }catch{root.replaceChildren(el('p','Información no disponible.','note'))}
  }
  finally{if(current===generation)busy=false}
 }
 function onExpiry(){if(disposed||busy)return;try{if((recovery?.state().status==='recovery_ready')!==recoveryShown){render();return}if(session.state().status==='signed_out'&&root.querySelector('input[autocomplete=current-password],input[autocomplete=new-password]')===null)render('La sesión expiró.')}catch{root.replaceChildren(el('p','Información no disponible.','note'))}}
 render();
 const timer=setInterval(onExpiry,1000);d.addEventListener('visibilitychange',onExpiry);
 const unsubscribe=recovery?.subscribe(()=>{if(!disposed&&!busy)try{render()}catch{root.replaceChildren(el('p','Información no disponible.','note'))}});
 return {dispose(){disposed=true;generation++;clearInterval(timer);unsubscribe?.();d.removeEventListener('visibilitychange',onExpiry);root.replaceChildren();if(!managedRuntime)void Promise.resolve(session.signOut()).catch(()=>{})}};
}
