import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
const root=fileURLToPath(new URL('../web/',import.meta.url));
const output=fileURLToPath(new URL('../ui-screenshots/',import.meta.url));
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.png':'image/png'};
const server=createServer(async(req,res)=>{
 try{
  const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  const target=resolve(root,path==='/'?'index.html':'.'+path);
  if(!target.startsWith(resolve(root)+sep)){res.writeHead(403).end();return;}
  const bytes=await readFile(target);res.writeHead(200,{'Content-Type':mime[extname(target)]||'application/octet-stream'}).end(bytes);
 }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 await mkdir(output,{recursive:true});
 browser=await chromium.launch({headless:true});
 for(const colorScheme of ['light','dark']){
  const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,colorScheme,timezoneId:'America/Monterrey'});
  const page=await context.newPage(), errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const shot=async(name,title)=>{
   await page.getByRole('heading',{name:title,exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Horizontal overflow: '+name);
   await page.screenshot({path:resolve(output,colorScheme+'-'+name+'.png'),animations:'disabled',fullPage:true});
  };
  await page.addInitScript(theme=>localStorage.setItem('sector6-theme',theme),colorScheme);
  await page.goto('http://127.0.0.1:'+server.address().port+'/#receipts');
  await shot('02-welcome','Sector 6');
  await page.getByRole('button',{name:'Administración'}).click();
  await shot('admin','Administración');
  assert.equal(await page.locator('input').count(),0);
  await page.getByText('Volver').click();
  await page.getByRole('button',{name:'Configurar mi vivienda',exact:true}).click();
  await page.getByLabel('Calle',{exact:true}).selectOption('Orión');
  await page.getByLabel('Número de domicilio').selectOption('DEMO');
  await shot('03-access','Tu vivienda');
  await page.getByRole('button',{name:'Continuar',exact:true}).click();
  await shot('04-verification','Verifica tu acceso');
  await page.getByRole('button',{name:'Entrar a la demostración'}).click();
  await shot('05-home','Hola, residente');
  assert.deepEqual(await page.locator('nav button').allTextContents(),['Vivienda','Pagos','Inicio','Recibos','Perfil']);
  assert.equal(await page.locator('.actions button').count(),4);
  const account=page.locator('.account');
  await page.getByRole('button',{name:'Ocultar importes'}).click();
  await page.getByRole('button',{name:'Mostrar importes'}).waitFor();
  assert.ok(!(await page.locator('main').innerText()).includes('$'));
  await page.getByRole('button',{name:'Mostrar importes'}).click();
  await account.getByText(/\$600/).waitFor();
  await page.getByRole('button',{name:'Siguiente publicación'}).click();
  await page.locator('.post-cover').getByText('Encuentro vecinal').waitFor();
  await page.locator('.post-cover').click();
  await shot('community','Encuentro vecinal');
  await page.locator('.back').click();
  await page.locator('.actions [data-go=status]').click();
  await page.getByText('Reportes mensuales',{exact:true}).click();
  await shot('reports','Reportes mensuales');
  await page.getByRole('navigation').getByRole('button',{name:'Vivienda',exact:true}).click();
  await shot('06-status','Mi vivienda');
  assert.equal(await page.locator('.month').count(),12);
  await page.locator('.month').filter({hasText:'Pago parcial'}).waitFor();
  await page.locator('.month').filter({hasText:'Cobertura histórica'}).waitFor();
  assert.equal(await page.locator('.month-detail').count(),12);
  await page.getByText('No es ingreso actual',{exact:true}).waitFor();
  assert.ok((await page.locator('.month-detail').nth(10).innerText()).includes('260.00'));
  await page.getByRole('navigation').getByRole('button',{name:'Pagos',exact:true}).click();
  await shot('07-payments','Pagos');
  await page.getByRole('button',{name:/Regularización.*1 de 5/}).click();
  await shot('08-regularization','Regularización');
  assert.equal(await page.getByRole('progressbar').getAttribute('aria-valuenow'),'20');
  await page.getByRole('navigation').getByRole('button',{name:'Pagos',exact:true}).click();
  if(await page.getByRole('button',{name:/Anualidad 2027/}).count()){
   await page.getByRole('button',{name:/Anualidad 2027/}).click();
   await shot('09-annual','Anualidad');
  }
  await page.getByRole('navigation').getByRole('button',{name:'Recibos',exact:true}).click();
  await shot('10-receipts','Recibos');
  await page.getByRole('searchbox').fill('regularizacion');
  assert.equal(await page.locator('.list li:visible').count(),1);
  await page.getByRole('searchbox').fill('');
  assert.ok((await page.locator('.list').innerText()).includes('PDF no disponible'));
  await page.getByRole('button',{name:'Regularización',exact:true}).click();
  assert.equal(await page.locator('.list li').count(),1);
  await page.locator('.list button').first().click();
  await page.getByRole('heading',{name:'Detalle del movimiento'}).waitFor();
  await page.getByText(/PDF no disponible. No es un comprobante oficial/).waitFor();
  await page.getByRole('navigation').getByRole('button',{name:'Perfil',exact:true}).click();
  await shot('12-profile','Perfil');
  await page.getByRole('button',{name:/Mis solicitudes/}).click();
  await shot('11-requests','Mis solicitudes');
  await page.getByRole('button',{name:'+ Nueva solicitud'}).click();
  await page.getByRole('button',{name:'Ver solicitud de ejemplo'}).click();
  await page.getByText(/No se ha enviado ninguna solicitud/).waitFor();
  await page.getByRole('navigation').getByRole('button',{name:'Perfil',exact:true}).click();
  await page.getByRole('button',{name:/Apariencia/}).click();
  await page.getByRole('button',{name:'Oscuro',exact:true}).click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  await page.getByRole('navigation').getByRole('button',{name:'Perfil',exact:true}).click();
  await page.getByRole('button',{name:/Cerrar sesión/}).click();
  await page.getByRole('heading',{name:'Sector 6',exact:true}).waitFor();
  assert.equal(await page.getByRole('navigation').count(),0);
  assert.deepEqual(errors,[]);
  await context.close();
 }
 console.log('PASS: Design B navigation, filtering, theme, logout, demo route guard and mobile viewport');
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
