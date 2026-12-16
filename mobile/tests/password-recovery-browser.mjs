// Optional browser smoke test. Synthetic data only; no external requests.
// PLAYWRIGHT_ENTRY and CHROME_PATH must point to approved local installations.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
if(!process.env.PLAYWRIGHT_ENTRY||!process.env.CHROME_PATH)throw Error('BROWSER_CONFIG_REQUIRED');
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_ENTRY));
const web=new URL('../web/',import.meta.url),files=new Set(['/resident-private-ui.mjs','/resident-private-view.mjs','/monthly-detail.mjs','/password-recovery.mjs']);
const server=createServer(async(req,res)=>{
 if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}).end('<!doctype html><html lang="es"><div id="app"></div></html>');return}
 if(!files.has(req.url)){res.writeHead(404).end();return}
 res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'}).end(await readFile(new URL(req.url.slice(1),web)));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
 const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port);
 await page.evaluate(async()=>{
  const {mountPrivateResident}=await import('/resident-private-ui.mjs'),{createPasswordRecovery}=await import('/password-recovery.mjs');
  const home={id:'A',street:'Synthetic',house_number:'A'},empty=()=>({status:'signed_out',homes:[],selected:null,publication:null});
  let state=empty(),callback;window.resetRequests=0;window.passwordUpdates=0;
  const session={state:()=>structuredClone(state),async signIn(){state={...empty(),status:'authenticated',homes:[home]}},
   async selectHome(){state.selected='A';state.publication={home_id:'A',source_status:'published_not_reconciled',published_at:'2026-12-10T00:00:00Z',monthly_status:{},payments:[]}},
   async signOut(){state=empty()}};
  const auth={onAuthStateChange(fn){callback=fn;return {data:{subscription:{unsubscribe(){}}}}},async resetPasswordForEmail(){window.resetRequests++;return {error:null}},async signOut(){callback('SIGNED_OUT',null);return {error:null}}};
  const recovery=createPasswordRecovery({auth,projectUrl:'https://localci.supabase.co',publishableKey:'sb_publishable_synthetic123',redirectUrl:'https://recovery.example.invalid/return',
   async fetchImpl(url,opts){if(opts.method==='PUT')window.passwordUpdates++;return Response.json({id:'00000000-0000-4000-8000-000000000701',role:'authenticated'})}});
  window.emitRecovery=()=>callback('PASSWORD_RECOVERY',{access_token:'header.payload.signature',expires_at:Math.floor(Date.now()/1000)+300});
  window.privatePilot=mountPrivateResident(document.getElementById('app'),{session,recovery,year:2026});
 });
 await page.getByLabel('Correo electrónico').fill('synthetic@example.invalid');
 await page.getByRole('button',{name:'Recuperar contraseña'}).click();
 await page.getByText('Si existe una cuenta, recibirás instrucciones.').waitFor();
 await page.getByLabel('Correo electrónico').fill('synthetic@example.invalid');
 await page.getByLabel('Contraseña',{exact:true}).fill('synthetic-password');
 await page.getByRole('button',{name:'Iniciar sesión'}).click();
 await page.getByRole('button',{name:'Synthetic A'}).click();
 await page.getByRole('heading',{name:'Movimientos publicados'}).waitFor();
 await page.evaluate(()=>window.emitRecovery());
 await page.getByLabel('Nueva contraseña').waitFor();
 assert.equal(await page.getByRole('heading',{name:'Movimientos publicados'}).count(),0);
 await page.getByLabel('Nueva contraseña').fill('synthetic-new-password');
 await page.getByRole('button',{name:'Actualizar contraseña'}).click();
 await page.getByText('Contraseña actualizada. Inicia sesión de nuevo.').waitFor();
 assert.equal(await page.getByRole('heading',{name:'Movimientos publicados'}).count(),0);
 assert.equal(await page.evaluate(()=>window.resetRequests),1);assert.equal(await page.evaluate(()=>window.passwordUpdates),1);
 assert.deepEqual(errors,[]);await page.evaluate(()=>window.privatePilot.dispose());
 console.log('PASS private recovery UI hides previous data and requires login after update');
}finally{if(browser)await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r))}
