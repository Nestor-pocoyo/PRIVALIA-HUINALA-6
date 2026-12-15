// Explicitly mounted by a private runtime only; never auto-connect the public demo.
// Data is rendered exclusively as text. The caller supplies an authenticated session controller.
import {privateResidentView} from './resident-private-view.mjs';
export function mountPrivateResident(root,{session,year=new Date().getFullYear(),recovery,managedRuntime=false}={}){
 if(!root?.ownerDocument||typeof session?.state!=='function'||typeof session?.signIn!=='function'||typeof session?.signOut!=='function'||typeof session?.selectHome!=='function')throw Error('INVALID_CONFIG');
 if(recovery!==undefined&&(typeof recovery?.state!=='function'||typeof recovery?.request!=='function'||typeof recovery?.complete!=='function'||typeof recovery?.subscribe!=='function'))throw Error('INVALID_CONFIG');
 const d=root.ownerDocument;let generation=0,disposed=false,busy=false,receiptList=null,recoveryShown=false;
 const el=(tag,content,cls)=>{const n=d.createElement(tag);if(content!==undefined)n.textContent=content;if(cls)n.className=cls;return n};
 const button=(label,fn,cls='primary')=>{const b=el('button',label,cls);b.type='button';b.addEventListener('click',fn);return b};
 function render(message='',profile=false){
  if(disposed)return;
  root.replaceChildren();const main=el('main',undefined,'content private-resident');root.append(main);
  main.append(el('h1','Sector 6 · Mi vivienda'));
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
  main.append(button('Cerrar sesión',()=>void run(()=>session.signOut(),'La sesión local se cerró; no se confirmó el cierre remoto.'),'secondary'));
  if(view.mode==='choose_home'||profile){
   receiptList=null;
   if(profile)main.append(el('h2','Perfil'));
   main.append(el('h2','Viviendas autorizadas'));
   if(!view.homes.length)main.append(el('p','No hay una vivienda autorizada para esta cuenta.'));
   for(const h of view.homes){
    const current=h.id===view.home?.id;
    const label=current?'Volver a '+h.label:profile?'Cambiar a '+h.label:h.label;
    const choice=button(label,()=>void run(()=>session.selectHome(h.id),'No fue posible consultar esta vivienda.','Consultando vivienda…'),'secondary');
    if(current)choice.setAttribute('aria-current','true');
    main.append(choice);
   }
   return;
  }
  main.append(button('Perfil',()=>render('',true),'secondary'));
  main.append(el('h2',view.home.label),el('p','Última publicación: '+view.publishedAt),el('p','Información publicada por Tesorería; pendiente de conciliación. No se muestra un saldo calculado.','note'));
  main.append(button('Actualizar información',()=>void run(()=>session.selectHome(view.home.id),'No fue posible actualizar la vivienda.','Consultando vivienda…'),'secondary'));
  main.append(el('h2','Estado mensual · '+year));
  const months=el('ul',undefined,'month-grid');for(const m of view.months)months.append(el('li',m.month+' · '+m.status,'month'));main.append(months);
  main.append(el('h2','Movimientos publicados'));
  if(!view.payments.length)main.append(el('p','No hay movimientos publicados.'));
  for(const p of view.payments){const row=el('section',undefined,'card');row.append(el('strong',p.concept+' · '+p.amount),el('p',p.date+' · '+p.period),el('p',p.status),el('small',p.receipt));main.append(row)}
  if(typeof session.listReceipts==='function'&&typeof session.downloadReceipt==='function'){
   main.append(el('h2','Comprobantes'));
   main.append(button('Consultar comprobantes',()=>void run(async()=>{const current=generation;const rows=await session.listReceipts();if(current===generation&&!disposed)receiptList={home:view.home.id,rows}},'No fue posible consultar los comprobantes.','Consultando comprobantes…'),'secondary'));
   if(receiptList){
    if(!receiptList.rows.length)main.append(el('p','No hay comprobantes elegibles.'));
    for(const r of receiptList.rows){
     const row=el('section',undefined,'card');
     row.append(el('strong','Folio '+r.folio),el('small','Archivo sujeto a verificación al descargar.'));
     row.append(button('Descargar PDF · '+r.folio,()=>void run(async()=>{
      const current=generation,bytes=await session.downloadReceipt(r.id);
      if(disposed||current!==generation||session.state().selected!==view.home.id)return;
      const win=d.defaultView,url=win.URL.createObjectURL(new win.Blob([bytes],{type:'application/pdf'}));
      const a=el('a');a.href=url;a.download='comprobante.pdf';a.hidden=true;root.append(a);
      try{a.click()}finally{a.remove();win.setTimeout(()=>win.URL.revokeObjectURL(url),1000)}
     },'El comprobante no está disponible o tu acceso no está autorizado.','Verificando comprobante…'),'secondary'));
     main.append(row);
    }
   }
  }
 }
 function clearForPending(label){receiptList=null;root.replaceChildren(el('p',label,'note'));root.append(button('Cerrar sesión',()=>void run(()=>session.signOut(),'La sesión local se cerró; no se confirmó el cierre remoto.'),'secondary'))}
 async function run(action,errorMessage,label='Verificando sesión…',successMessage=''){
  const current=++generation;busy=true;clearForPending(label);
  try{await action();if(!disposed&&current===generation)render(successMessage)}
  catch{if(!disposed&&current===generation){try{render(errorMessage)}catch{root.replaceChildren(el('p','Información no disponible.','note'))}}}
  finally{if(current===generation)busy=false}
 }
 function onExpiry(){if(disposed||busy)return;try{if((recovery?.state().status==='recovery_ready')!==recoveryShown){render();return}if(session.state().status==='signed_out'&&root.querySelector('input[autocomplete=current-password],input[autocomplete=new-password]')===null)render('La sesión expiró.')}catch{root.replaceChildren(el('p','Información no disponible.','note'))}}
 render();
 const timer=setInterval(onExpiry,1000);d.addEventListener('visibilitychange',onExpiry);
 const unsubscribe=recovery?.subscribe(()=>{if(!disposed&&!busy)try{render()}catch{root.replaceChildren(el('p','Información no disponible.','note'))}});
 return {dispose(){disposed=true;generation++;clearInterval(timer);unsubscribe?.();d.removeEventListener('visibilitychange',onExpiry);root.replaceChildren();if(!managedRuntime)void Promise.resolve(session.signOut()).catch(()=>{})}};
}
