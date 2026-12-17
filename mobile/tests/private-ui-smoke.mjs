// Browser smoke test for the private component with synthetic session state, no remote calls.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const root=new URL('../web/',import.meta.url);
const modules=new Set(['/resident-private-ui.mjs','/resident-private-view.mjs','/monthly-detail.mjs']);
const server=createServer(async(req,res)=>{
 if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'}).end('<!doctype html><html lang="es" data-theme="dark"><meta charset="utf-8"><link rel="stylesheet" href="/app.css"><div id="app" class="app"></div>');return}
 if(req.method==='GET'&&['/assets/logotipo_oficial_original.png','/assets/sector.png'].includes(req.url)){
  res.writeHead(200,{'Content-Type':'image/png'}).end(await readFile(new URL('../web'+req.url,import.meta.url)));return;
 }
 if(req.url==='/app.css'){res.writeHead(200,{'Content-Type':'text/css'}).end(await readFile(new URL('app.css',root)));return}
 if(!modules.has(req.url)){res.writeHead(404).end();return}
 res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'}).end(await readFile(new URL(req.url.slice(1),root)));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
try{
 browser=await chromium.launch({headless:true});const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port);
 await page.evaluate(async()=>{
  const {mountPrivateResident}=await import('/resident-private-ui.mjs');
  const empty=()=>({status:'signed_out',homes:[],selected:null,publication:null});let s=empty(),release;
  const home={id:'A',street:'Ficticia',house_number:'A'};
  const publication={home_id:'A',source_status:'published_not_reconciled',published_at:'2026-12-10T00:00:00Z',monthly_status:{'2026-01':'Pagado','2026-02':'Pendiente'},monthly_details:[
   {home_id:'A',period:'2026-02-01',amount_cents:34000,applied_cents:8000,historical_coverage_cents:0,outstanding_cents:26000,coverage_status:'partial_payment'}
  ],payments:[{amount_cents:8000,concept:'<img src=x onerror=alert(1)>',status:'Aplicado',receipt_availability:'unchecked'}]};
  const session={state:()=>structuredClone(s),async signIn(email,password){if(password!=='synthetic-only')throw Error('AUTH_REQUIRED');s={...empty(),status:'authenticated',homes:[home,{...home,id:'B',house_number:'B'}]}},async selectHome(id){if(!['A','B'].includes(id))throw Error('HOME_UNAVAILABLE');await new Promise(r=>{release=r;setTimeout(r,30)});if(s.status!=='authenticated')throw Error('SESSION_CHANGED');s.selected=id;s.publication=id==='A'?publication:{...publication,programs:null,home_id:'B',monthly_total:null,monthly_details:[],monthly_status:{'2026-01':'Pendiente'},payments:[]}},
   async refreshHomes(){s={...s,selected:null,publication:null,homes:s.homes.filter(h=>h.id==='B')}},
   async listReceipts(){return [{id:'1',folio:'LAB-'+s.selected,date:'2026-02-01'}]},
   async downloadReceipt(id){
    if(window.revokeOnDownload){
     s={...s,homes:s.homes.filter(h=>h.id!==s.selected),selected:null,publication:null};
     throw Error('HOME_UNAVAILABLE');
    }
    if(s.selected!=='A'||id!=='1')throw Error('UNAVAILABLE');
    return new TextEncoder().encode('%PDF-1.4 LAB-A');
   },async signOut(){s=empty()}};
  window.confirmMonthly=()=>{
   publication.programs={home_id:'A',published_at:publication.published_at,today:'2026-12-12',
    posts:[{kind:'improvement',title:'Iluminación del acceso',description:'Mantenimiento de prueba',published_at:'2026-12-10T00:00:00Z'}],
    notices:[{kind:'installment',due:'2026-12-15'}],
    annual:{year:2027,status:'eligible',amount_cents:350000,due:'2027-01-15'},
    installments:[{number:1,due:'2026-11-15',amount_cents:34000,status:'paid'},{number:2,due:'2026-12-15',amount_cents:34000,status:'pending'}],
    requests:[{kind:'extension',folio:'SOL-A',status:'reviewing'}]};
   publication.monthly_total={home_id:'A',count:2,covered:1,outstanding_cents:26000};
   publication.monthly_details.unshift({home_id:'A',period:'2026-01-01',amount_cents:34000,applied_cents:0,historical_coverage_cents:34000,outstanding_cents:0,coverage_status:'historical'});
   Object.assign(publication.payments[0],{concept:'Mensualidad',payment_date:'2026-02-02',folio:'1',cover_year:2026,cover_month:2});
  };
  window.privatePilot=mountPrivateResident(document.getElementById('app'),{session,year:2026});
 });
 page.setDefaultTimeout(5000);
 await page.getByRole('button',{name:'Mostrar contraseña'}).click();
 await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 assert.equal(await page.getByLabel('Contraseña',{exact:true}).getAttribute('type'),'text');
 await page.getByRole('button',{name:'Ocultar contraseña'}).click();
 assert.equal(await page.getByLabel('Contraseña',{exact:true}).getAttribute('type'),'password');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.getByLabel('Correo electrónico').fill('synthetic@example.invalid');await page.getByLabel('Contraseña').fill('wrong');await page.getByRole('button',{name:'Iniciar sesión'}).click();
 await page.getByText('No fue posible iniciar sesión.').waitFor();
 await page.getByLabel('Correo electrónico').fill('synthetic@example.invalid');await page.getByLabel('Contraseña').fill('synthetic-only');await page.getByRole('button',{name:'Iniciar sesión'}).click();
 await page.getByRole('button',{name:'Ficticia A'}).click();
 await page.locator('nav').waitFor();
 const click=name=>page.getByRole('button',{name,exact:true}).click();
 assert.deepEqual(await page.locator('nav button').allTextContents(),['Vivienda','Pagos','Inicio','Recibos','Perfil']);
 for(const width of [320,390,430]){
  await page.setViewportSize({width,height:780});
  for(const label of ['Vivienda','Pagos','Recibos','Perfil','Inicio']){
   await click(label);
   if(label==='Inicio')assert.ok(await page.locator('.resident-link').evaluateAll(links=>links.every(link=>link.scrollWidth<=link.clientWidth)),'shortcut width '+width);
   assert.equal(await page.locator('nav [aria-current=page]').textContent(),label);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label+' '+width);
  }
 }
 assert.equal(await page.locator('.resident-link svg').count(),4);
 assert.deepEqual(await page.locator('.resident-link').allTextContents(),['Mi vivienda','Regularización','Recibos','Mis solicitudes']);
 await click('Abrir Recibos');
 assert.equal(await page.locator('h1:focus').textContent(),'Recibos');
 await click('Inicio');
 await click('Abrir Mi vivienda');
 assert.equal(await page.locator('h1:focus').textContent(),'Vivienda');
 assert.equal(await page.locator('.resident-ring').count(),0);
 await page.getByText('Enero · Pagado').waitFor();
 assert.equal(await page.locator('.month').count(),12);
 await page.locator('summary').last().click();
 await page.locator('.monthly-breakdown').getByText('$260.00',{exact:true}).waitFor();
 assert.equal(await page.locator('details').count(),1);
 await click('Inicio');
 await page.getByText(/<img src=x onerror=alert/).waitFor();assert.equal(await page.locator('img').count(),1);
 const brand=page.getByRole('img',{name:'Privalia Huinalá'});
 assert.equal(await brand.getAttribute('src'),'assets/logotipo_oficial_original.png');
 await brand.evaluate(img=>img.decode());
 assert.equal(await page.locator('[onerror]').count(),0);
 await click('Ver avisos');
 await page.getByText('No hay avisos publicados para esta vivienda.').waitFor();
 await page.getByText(/No se muestra un saldo calculado/).waitFor();await page.getByText(/pendiente de validación/).waitFor();
 await page.evaluate(()=>window.confirmMonthly());
 await click('Actualizar información');
 await page.locator('.account').getByText('$260.00',{exact:true}).waitFor();
 assert.equal(await page.locator('.account progress').getAttribute('value'),'1');
 await page.getByText(/Pago de convenio · Vence/).waitFor();
 await click('Ver avisos');
 assert.equal(await page.locator('.program-notices:focus').count(),1);
 assert.equal(await page.locator('.coverage-caption b').textContent(),'50%');
 await page.getByText('Iluminación del acceso').click();
 await page.getByText('Mantenimiento de prueba').waitFor();
 const openShortcut=async(name,tab)=>{
  await click('Abrir '+name);
  assert.equal(await page.locator('nav [aria-current=page]').textContent(),tab);
  const panel=page.locator('.program-card[open]');
  assert.equal(await panel.count(),1);
  assert.ok((await panel.locator('summary:focus').textContent()).startsWith(name));
  return panel;
 };
 const requests=await openShortcut('Mis solicitudes','Perfil');
 await requests.getByText('Prórroga · SOL-A').waitFor();
 await click('Inicio');
 await click('Ocultar importes');
 assert.ok(!(await page.locator('.account').textContent()).includes('$'));
 await click('Vivienda');
 assert.equal(await page.locator('.resident-ring b').textContent(),'50%');
 await page.locator('summary').last().click();
 assert.ok(!(await page.locator('main').textContent()).includes('$'));
 await click('Inicio');
 const plan=await openShortcut('Regularización','Pagos');
 await plan.getByText(/Pago 2 ·/).waitFor();
 assert.ok(!(await page.locator('main').textContent()).includes('$'));
 assert.equal(await page.getByText(/80\.00/).count(),0);
 await click('Inicio');
 await click('Mostrar importes');
 await click('Ver pagos');
 await page.locator('.account').getByText('$260.00',{exact:true}).waitFor();
 await page.getByText(/80\.00/).waitFor();
 assert.equal(await page.locator('.resident-ring b').textContent(),'50%');
 await page.getByText('Anualidad 2027').click();
 await page.getByText('$3,500.00',{exact:true}).waitFor();
 await page.getByText('Regularización · 1 de 2 pagos confirmados').click();
 await page.getByText(/Pago 2 ·/).waitFor();
 await page.getByText('Mis solicitudes').click();
 await page.getByText('Prórroga · SOL-A').waitFor();
 const findPayment=page.getByRole('searchbox');
 await findPayment.fill('enero');
 await page.getByText('Sin coincidencias').waitFor();
 assert.equal(await page.locator('.private-payments section.card:visible').count(),0);
 await findPayment.fill('FEBRERO mensualidad');
 assert.equal(await page.locator('.private-payments section.card:visible').count(),1);
 await findPayment.fill('');
 await page.getByText(/80\.00/).waitFor();
 await click('Recibos');
 await click('Consultar comprobantes');
 await page.getByText('Folio LAB-A').waitFor();
 const search=page.getByRole('searchbox');
 for(const term of ['lab-a','01/02/2026','febrero','2026-02-01']){
  await search.fill(term);
  assert.ok(await page.getByText('Folio LAB-A').isVisible());
 }
 await search.fill('otra fecha');
 await page.getByText('Sin coincidencias').waitFor();
 assert.equal(await page.getByText('Folio LAB-A').isVisible(),false);
 await search.fill('');
 const [download]=await Promise.all([page.waitForEvent('download'),click('Descargar PDF · LAB-A')]);
 assert.equal(await readFile(await download.path(),'utf8'),'%PDF-1.4 LAB-A');
 await download.delete();
 await click('Perfil');
 await page.getByText('Viviendas autorizadas').waitFor();
 for(const [label,theme] of [['Claro','light'],['Sistema',null],['Oscuro','dark']]){
  await click(label);
  assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
  assert.equal(await page.locator('[aria-pressed=true]').textContent(),label);
 }
 assert.equal(await page.locator('[aria-current=true]').textContent(),'Volver a Ficticia A');
 const assertCleared=async()=>{
  assert.equal(await page.getByText(/LAB-A|Enero · Pagado|<img src=x/).count(),0);
 };
 await assertCleared();
 await click('Cambiar a Ficticia B');
 await page.getByText('Saldo pendiente de conciliación').waitFor();
 assert.equal(await page.locator('.program-notices').count(),0);
 assert.equal(await page.getByText('Iluminación del acceso').count(),0);
 await openShortcut('Mis solicitudes','Perfil');
 await page.getByText(/No hay solicitudes de regularización/).waitFor();
 assert.doesNotMatch(await page.locator('main').textContent(),/SOL-A/);
 await click('Inicio');
 await openShortcut('Regularización','Pagos');
 await page.getByText(/Sin calendario publicado/).waitFor();
 assert.doesNotMatch(await page.locator('main').textContent(),/SOL-A|Anualidad 2027|Pago 2 ·/);
 await click('Inicio');
 assert.equal(await page.getByText('$260.00',{exact:true}).count(),0);
 await click('Vivienda');
 await page.getByText('Enero · Pendiente').waitFor();
 assert.equal(await page.locator('details').count(),0);
 await click('Inicio');
 await page.getByText('No hay movimientos publicados.').waitFor();
 await click('Consultar comprobantes');
 await page.getByText('Folio LAB-B').waitFor();
 assert.equal(await search.inputValue(),'');
 await click('Descargar PDF · LAB-B');
 await page.getByText(/El comprobante no está disponible/).waitFor();
 assert.equal(await page.getByText('Folio LAB-B').count(),0);
 await assertCleared();
 await click('Perfil');
 await click('Cambiar a Ficticia A');
 await click('Vivienda');
 await page.locator('.month').getByText('Enero · Cobertura histórica').waitFor();
 assert.equal(await page.getByText(/LAB-B|Enero · Pendiente/).count(),0);
 await click('Perfil');
 await click('Recibos');
 await click('Consultar comprobantes');
 await page.evaluate(()=>{window.revokeOnDownload=true});
 await click('Descargar PDF · LAB-A');
 await page.getByText(/Ya no tienes acceso a esa vivienda/).waitFor();
 assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('role')),'status');
 assert.doesNotMatch(await page.locator('main').textContent(),/Ficticia A|SOL-A|LAB-A|260\.00/);
 await click('Actualizar viviendas');
 await page.getByRole('button',{name:'Ficticia B',exact:true}).waitFor();
 assert.doesNotMatch(await page.locator('main').textContent(),/Ficticia A|SOL-A|LAB-A/);
 await page.getByRole('button',{name:'Cerrar sesión'}).click();await page.getByLabel('Contraseña').waitFor();assert.equal(await page.getByText('Enero · Pagado').count(),0);
 assert.deepEqual(errors,[]);await page.evaluate(()=>window.privatePilot.dispose());
 console.log('PASS: private UI login, authorized household, text-only rendering, no fabricated balance, logout');
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
