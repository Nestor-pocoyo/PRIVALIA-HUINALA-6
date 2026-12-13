// Optional disposable synthetic lab: Auth is simulated; PostgreSQL is embedded.
// PGLITE_ENTRY points to an already installed @electric-sql/pglite@0.3.14 index.js.
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createServer} from 'node:http';
import assert from 'node:assert/strict';
import {createSqlSessionChecker} from '../backend/sql-session-checker.mjs';
import {createPilotReadService} from '../backend/pilot-read-service.mjs';
import {createReadOnlyPool} from '../backend/readonly-pool.mjs';
if(!process.env.PGLITE_ENTRY)throw Error('PGLITE_ENTRY required');
const {PGlite}=await import(pathToFileURL(process.env.PGLITE_ENTRY));
const root=new URL('../backend/',import.meta.url),db=new PGlite();
async function script(url){
 let text=await readFile(url,'utf8');
 const includes=[...text.matchAll(/^\\ir\s+([^\r\n]+)\s*$/gm)];
 for(const match of includes){const included=await script(new URL(match[1].trim(),url));text=text.replace(match[0],()=>included)}
 return text.replace(/^\\set\s+[^\r\n]+$/gm,'');
}
try{
 for(const file of ['tests/bootstrap.sql','001_resident_schema.sql','002_import_batches.sql','003_initial_import_v2.sql','tests/portal-bridge.sql','tests/pilot-publication.sql','tests/session-check.sql','tests/pilot-multi-scope.sql']){
  await db.exec(await script(new URL(file,root)));console.log('PASS',file);
 }
 const a='00000000-0000-4000-8000-000000000601',b='00000000-0000-4000-8000-000000000602',h='10000000-0000-4000-8000-000000000601',s='20000000-0000-4000-8000-000000000601';
 await db.query('insert into auth.users(id) values ($1),($2)',[a,b]);
 await db.query('insert into auth.sessions(id,user_id,not_after) values ($1,$2,null)',[s,a]);
 await db.query('insert into sector6.homes(id,street,house_number) values ($1,$2,$3)',[h,'Synthetic','A']);
 await db.query('insert into sector6.memberships values ($1,$2,true),($1,$3,true)',[h,a,b]);
 await db.query('insert into sector6.home_source_refs values ($1,$2)',['LAB-PHASE1',h]);
 await db.query('insert into public.dwellings(home_code,monthly_status,updated_at) values ($1,$2,now())',['LAB-PHASE1',{}]);
 await db.query('insert into public.payment_records(source_key,home_code,folio,payment_date,cover_year,cover_month,concept,amount,status,receipt_path,notes) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',['SYNTHETIC-P1','LAB-PHASE1','LAB','2026-12-02',2026,12,'Mensualidad',80,'Aplicado',null,'PRIVATE']);
 await db.query('insert into sector6_pilot_private.pilot_home(home_id) values ($1)',[h]);
 await db.query('insert into sector6_pilot_private.scope(home_id,user_id) values ($1,$2)',[h,a]);
 await db.exec('set role sector6_pilot_server');
 const readonly=createReadOnlyPool({pool:{async connect(){return {query:(...args)=>db.query(...args),release(){}}}}});
 await assert.rejects(readonly.query('delete from public.payment_records',[]),/INVALID_QUERY/);
 const checkSession=createSqlSessionChecker({db:readonly,policy:'confirmed-no-extra-session-policies'});
 const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
 const token=enc({alg:'HS256'})+'.'+enc({sub:a,session_id:s,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})+'.synthetic';
 const server=createServer(createPilotReadService({projectUrl:'https://localci.supabase.co',publishableKey:'sb_publishable_synthetic123',db:readonly,checkSession,
  fetchImpl:async()=>Response.json({id:a,role:'authenticated',is_anonymous:false})}));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const base='http://127.0.0.1:'+server.address().port,request=path=>fetch(base+path,{headers:{Authorization:'Bearer '+token}});
  assert.equal((await (await request('/v1/resident/homes')).json()).homes.length,1);
  const publication=await request('/v1/resident/homes/'+h+'/publication');assert.equal(publication.status,200);
  const result=await publication.json();
  assert.equal(result.source_status,'published_not_reconciled');assert.equal(result.payments[0].amount_cents,8000);
  assert.equal(result.payments[0].source_key,undefined);assert.equal(JSON.stringify(result).includes('PRIVATE'),false);
  await db.exec('reset role');await db.query('delete from auth.sessions where id=$1',[s]);await db.exec('set role sector6_pilot_server');
  assert.equal((await request('/v1/resident/homes')).status,401);
  console.log('PASS HTTP + restricted session checker + synthetic publication + revocation');
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
}finally{await db.close()}
