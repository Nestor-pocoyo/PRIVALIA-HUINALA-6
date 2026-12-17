// Disposable laboratory only. Real Auth and private API via exact allowlisted test transport.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {chromium} from 'playwright';
const web=new URL('../web/',import.meta.url);
const files=new Set(['resident-private-runtime.mjs','resident-private-ui.mjs','resident-private-view.mjs','monthly-detail.mjs','resident-session.mjs','app.css']);
export async function checkPrivateBrowser({auth,request,users,password,pdfBytes}){
 const server=createServer(async(req,res)=>{
  try{
   const path=req.url;
   if(req.method==='GET'&&path==='/'){
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'none'; object-src 'none'; base-uri 'none'"});
    res.end('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="app" class="app"></div><script type="module" src="/lab-entry.mjs"></script></html>');return;
   }
   if(req.method==='GET'&&path==='/lab-entry.mjs'){
    res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'}).end(await readFile(new URL('./private-browser-entry.mjs',import.meta.url)));return;
   }
 if(req.method==='GET'&&['/assets/logotipo_oficial_original.png','/assets/sector.png'].includes(req.url)){
  res.writeHead(200,{'Content-Type':'image/png'}).end(await readFile(new URL('../web'+req.url,import.meta.url)));return;
 }
   if(req.method==='GET'&&files.has(path?.slice(1))){
    res.writeHead(200,{'Content-Type':path.endsWith('.css')?'text/css':'text/javascript','Cache-Control':'no-store'}).end(await readFile(new URL(path.slice(1),web)));return;
   }
   if(req.method==='POST'&&['/lab/sign-in','/lab/sign-out'].includes(path)){
    // No remote host, key or arbitrary URL can be chosen by the browser.
    if(req.headers.origin!=='http://127.0.0.1:'+server.address().port){res.writeHead(403).end();return}
    let chunks=[],size=0;for await(const chunk of req){size+=chunk.length;if(size>4096){res.writeHead(413).end();return}chunks.push(chunk)}
    const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    let upstream;
    if(path==='/lab/sign-in'){
     if(typeof data.email!=='string'||typeof data.password!=='string'||data.email.length>254||data.password.length>1024){res.writeHead(400).end();return}
     upstream=await auth('token?grant_type=password',{email:data.email,password:data.password});
     if(!upstream.ok){res.writeHead(401).end();return}
     const session=await upstream.json();
     res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({access_token:session.access_token,expires_at:session.expires_at??Math.floor(Date.now()/1000)+session.expires_in}));return;
    }
    const token=req.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/)?.[1];
    if(!token){res.writeHead(401).end();return}
    upstream=await auth('logout?scope=local',{},undefined,token);
    res.writeHead(upstream.ok?204:401,{'Cache-Control':'no-store'}).end();return;
   }
   if(req.method==='GET'&&(path==='/v1/resident/homes'||/^\/v1\/resident\/homes\/[a-f0-9-]{36}\/(publication|receipts(?:\/[a-f0-9-]{36}\/pdf)?)$/.test(path??''))){
    const upstream=await request(path,{headers:{Authorization:req.headers.authorization??''},redirect:'error',cache:'no-store'});
    if(upstream.ok&&upstream.headers.get('content-type')==='application/pdf'){
     const bytes=Buffer.from(await upstream.arrayBuffer());res.writeHead(200,{'Content-Type':'application/pdf','Content-Length':String(bytes.length),'Cache-Control':'no-store'}).end(bytes);return;
    }
    res.writeHead(upstream.status,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(await upstream.text());return;
   }
   res.writeHead(404).end();
  }catch{if(!res.headersSent)res.writeHead(503);res.end()}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({headless:true});
  for(const [i,user] of users.entries()){
   const context=await browser.newContext({viewport:{width:390,height:844}});const page=await context.newPage(),errors=[];
   page.on('pageerror',()=>errors.push('PAGE_ERROR'));
   await page.goto('http://127.0.0.1:'+server.address().port);
   await page.getByLabel('Correo electrónico').fill(user.email);
   await page.getByLabel('Contraseña').fill(password);
   await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
   await page.getByRole('button',{name:'Synthetic '+(i===0?'A':'B'),exact:true}).click();
   await page.getByRole('heading',{name:'Movimientos publicados'}).waitFor();
   assert.match(await page.locator('main').innerText(),i===0?/80\.00/:/340\.00/);
   assert.equal(await page.getByRole('button',{name:'Synthetic '+(i===0?'B':'A'),exact:true}).count(),0);
   await page.getByRole('button',{name:'Consultar comprobantes'}).click();
   if(i===0){
    const button=page.getByRole('button',{name:'Descargar PDF · LAB-F1'});
    await button.waitFor();
    const event=page.waitForEvent('download');await button.click();const download=await event;
    assert.deepEqual(await readFile(await download.path()),pdfBytes);
   }else{await page.getByText('No hay comprobantes elegibles.').waitFor()}
   await page.getByRole('button',{name:'Cerrar sesión'}).click();
   await page.getByLabel('Contraseña').waitFor();
   assert.equal(await page.getByRole('heading',{name:'Movimientos publicados'}).count(),0);
   assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
   await page.reload();await page.getByLabel('Contraseña').waitFor();
   assert.deepEqual(errors,[]);await context.close();
  }
  console.log('PASS: real browser sign-in, authorized private UI, isolated accounts, logout and no persistent session');
 }finally{if(browser)await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r))}
}
