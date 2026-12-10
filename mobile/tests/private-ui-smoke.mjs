// Browser smoke test for the private component with synthetic session state, no remote calls.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const root=new URL('../web/',import.meta.url);
const modules=new Set(['/resident-private-ui.mjs','/resident-private-view.mjs']);
const server=createServer(async(req,res)=>{
 if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'}).end('<!doctype html><meta charset="utf-8"><div id="app"></div>');return}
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
  const publication={home_id:'A',source_status:'published_not_reconciled',published_at:'2026-12-10T00:00:00Z',monthly_status:{'2026-01':'Pagado'},payments:[{amount_cents:8000,concept:'<img src=x onerror=alert(1)>',status:'Aplicado',receipt_availability:'unchecked'}]};
  const session={state:()=>structuredClone(s),async signIn(email,password){if(password!=='synthetic-only')throw Error('AUTH_REQUIRED');s={...empty(),status:'authenticated',homes:[home]}},async selectHome(id){if(id!=='A')throw Error('HOME_UNAVAILABLE');await new Promise(r=>{release=r;setTimeout(r,30)});if(s.status!=='authenticated')throw Error('SESSION_CHANGED');s.selected=id;s.publication=publication},async signOut(){s=empty()}};
  window.privatePilot=mountPrivateResident(document.getElementById('app'),{session,year:2026});
 });
 await page.getByLabel('Correo electrónico').fill('synthetic@example.invalid');await page.getByLabel('Contraseña').fill('wrong');await page.getByRole('button',{name:'Iniciar sesión'}).click();
 await page.getByText('No fue posible iniciar sesión.').waitFor();
 await page.getByLabel('Correo electrónico').fill('synthetic@example.invalid');await page.getByLabel('Contraseña').fill('synthetic-only');await page.getByRole('button',{name:'Iniciar sesión'}).click();
 await page.getByRole('button',{name:'Ficticia A'}).click();await page.getByText('Enero · Pagado').waitFor();
 await page.getByText(/<img src=x onerror=alert/).waitFor();assert.equal(await page.locator('img').count(),0);
 await page.getByText(/No se muestra un saldo calculado/).waitFor();await page.getByText(/pendiente de validación/).waitFor();
 await page.getByRole('button',{name:'Cerrar sesión'}).click();await page.getByLabel('Contraseña').waitFor();assert.equal(await page.getByText('Enero · Pagado').count(),0);
 assert.deepEqual(errors,[]);await page.evaluate(()=>window.privatePilot.dispose());
 console.log('PASS: private UI login, authorized household, text-only rendering, no fabricated balance, logout');
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
