// Explicitly invoked only by the local-stack workflow. Real GoTrue/PostgREST/Postgres.
// No production credentials or remote URL accepted. All accounts and records synthetic.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomBytes,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {setDefaultResultOrder} from 'node:dns';
import pg from 'pg';
import {createResidentGateway} from '../backend/resident-gateway.mjs';
import {createPortalPublicationReader} from '../backend/portal-publication-reader.mjs';
import {createResidentHttpHandler} from '../backend/resident-http.mjs';
import {createPilotReadService} from '../backend/pilot-read-service.mjs';
import {createPilotRuntime} from '../backend/pilot-runtime.mjs';
import {createSqlSessionChecker} from '../backend/sql-session-checker.mjs';
import {createResidentSession} from '../web/resident-session.mjs';
import {createNativeResidentRuntime} from '../web/native-resident-runtime.mjs';
import {createClient} from '@supabase/supabase-js';
import {privateResidentView} from '../web/resident-private-view.mjs';
import {buildMonthlySubset} from '../backend/index-monthly-adapter.mjs';
import {createReceiptDownload} from '../backend/receipt-download.mjs';
import {checkPrivateBrowser} from './private-real-browser.mjs';
const config=JSON.parse(readFileSync(process.argv[2],'utf8'));
const origin=new URL(config.API_URL);
const authOrigin=new URL(config.AUTH_URL??config.API_URL),restOrigin=new URL(config.REST_URL??config.API_URL);
const directMode=config.DIRECT_LOCAL_SERVICES===true;
assert.equal(authOrigin.origin,'http://127.0.0.1:54321');
assert.equal(restOrigin.origin,directMode?'http://127.0.0.1:54323':'http://127.0.0.1:54321');
assert.equal(authOrigin.href,authOrigin.origin+'/');assert.equal(restOrigin.href,restOrigin.origin+'/');
const authBase=authOrigin.origin+(directMode?'/':'/auth/v1/');
const restBase=restOrigin.origin+(directMode?'/':'/rest/v1/');
const dbUrl=new URL(config.DB_URL);
assert.equal(origin.origin,'http://127.0.0.1:54321');
assert.equal(dbUrl.hostname,'127.0.0.1');assert.equal(dbUrl.port,'54322');
const publicKey=config.PUBLISHABLE_KEY;
const adminKey=config.SERVICE_ROLE_KEY;
assert.match(publicKey,/^sb_publishable_/);assert.ok(adminKey,'local service role required for synthetic account creation');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const A='10000000-0000-4000-8000-000000000001',B='10000000-0000-4000-8000-000000000002';
function psql(sql){
 return execFileSync('psql',[dbUrl.href,'-X','-qAt','-v','ON_ERROR_STOP=1'],{input:sql,encoding:'utf8',timeout:20000,stdio:['pipe','pipe','pipe']}).trim();
}
async function auth(path,body,key=publicKey,bearer){
 const res=await fetch(authBase+path,{method:'POST',headers:{apikey:key,...(bearer?{Authorization:'Bearer '+bearer}:{}),'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15000)});
 return res;
}
const pw=randomBytes(24).toString('base64url')+'Aa1!';
async function createAccount(label){
 const email=label+'-'+randomBytes(6).toString('hex')+'@example.invalid';
 const res=await auth('admin/users',{email,password:pw,email_confirm:true},adminKey,adminKey);
 assert.ok(res.ok,'local account creation HTTP '+res.status);
 const user=await res.json();assert.match(user.id,uuid);return {id:user.id,email};
}
const [u,v]=await Promise.all([createAccount('resident-a'),createAccount('resident-b')]);
console.log('PASS: real local Auth account creation');
psql(`
begin;
insert into sector6.homes(id,street,house_number) values ('${A}','Synthetic','A'),('${B}','Synthetic','B');
insert into sector6.memberships values ('${A}','${u.id}',true),('${B}','${v.id}',true);
insert into sector6.home_source_refs values ('DEMO-A','${A}'),('DEMO-B','${B}');
insert into public.dwellings values ('DEMO-A','{"2026-01":"Pagado","2026-02":"Pendiente"}',now()),('DEMO-B','{"2026-01":"En revisión"}',now());
insert into public.payment_records values ('P1','DEMO-A','F1','2026-02-02',2026,2,'Mensualidad',80,'Aplicado','private/a.pdf'),('P2','DEMO-B','F2','2026-02-02',2026,2,'Mensualidad',340,'Aplicado',null);
notify pgrst, 'reload schema';
commit;`);
// Synthetic INDEX-shaped rows: no resident or production data. Explicit period and coverage.
const periods=['2026-01-01','2026-02-01'];
const {snapshot,report}=buildMonthlySubset({
 batchId:'LAB-MONTHLY-A',homeRef:'DEMO-A',sourceHome:'DEMO-A',
 fees:periods.map(period=>({period,amount_cents:34000})),
 expectedCoverage:[{period:periods[0],covered:true},{period:periods[1],covered:false}],
 rows:[
 {home:'DEMO-A',source_ref:'LAB-LEGACY',date:'2026-01-02',coverYear:2026,coverMonth:1,concept:'Mensualidad',status:'Aplicado',amount:0,legacyPreviousBoard:true,originalAmount:340},
 {home:'DEMO-A',source_ref:'LAB-PARTIAL',date:'2026-02-02',coverYear:2026,coverMonth:2,concept:'Mensualidad',status:'Aplicado',amount:80}
 ],
 receiptLinks:[{home:'DEMO-A',source_ref:'LAB-RECEIPT',payment_ref:'LAB-PARTIAL',folio:'LAB-F1',issued_on:'2026-02-02',status:'issued',amount_cents:8000}]
});
assert.equal(report.confirmed_payments_cents,8000);
assert.equal(report.historical_coverage_cents,34000);
assert.equal(report.outstanding_cents,26000);
const serialized=JSON.stringify(snapshot);
// All input above is generated by this test; dollar-quoted JSON and validated digest are local only.
const delimiter='$'+'lab'+'$';
assert.ok(!serialized.includes(delimiter));assert.match(report.digest,/^[a-f0-9]{64}$/);
const importSql='select sector6.import_initial_v2('+delimiter+serialized+delimiter+"::jsonb,'"+report.digest+"');";
assert.equal(psql(importSql),'imported');
assert.equal(psql(importSql),'duplicate');
const receiptId=psql(`select id from sector6.receipts where home_id='${A}' and source_ref='LAB-RECEIPT';`);
assert.match(receiptId,uuid);
// Minimal valid one-page PDF built solely from synthetic text.
const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 120] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
const stream='BT /F1 12 Tf 20 60 Td (LABORATORY ONLY) Tj ET\n';
objects.push('<< /Length '+Buffer.byteLength(stream)+' >>\nstream\n'+stream+'endstream');
let pdfText='%PDF-1.4\n',offsets=[0];
for(const [i,obj] of objects.entries()){offsets.push(Buffer.byteLength(pdfText));pdfText+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'}
const xref=Buffer.byteLength(pdfText);
pdfText+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
const pdfBytes=Buffer.from(pdfText),pdfHash=createHash('sha256').update(pdfBytes).digest('hex'),pdfKey='receipts/'+receiptId+'.pdf';
psql(`insert into sector6.receipt_pdf_manifest(receipt_id,object_key,sha256,byte_length) values ('${receiptId}','${pdfKey}','${pdfHash}',${pdfBytes.length});`);
console.log('PASS: synthetic INDEX-shaped import, partial payment, historical coverage and idempotence');
// Explicitly check real password grant and authenticated query after schema/fixture commit.
const readiness=await auth('token?grant_type=password',{email:u.email,password:pw});
assert.ok(readiness.ok,'Password grant HTTP '+readiness.status);
const readinessToken=(await readiness.json()).access_token;
assert.ok(typeof readinessToken==='string'&&readinessToken.split('.').length===3,'Missing real JWT');
console.log('PASS: real local password grant and JWT');
let ready=false,lastStatus=0,lastCode='';
const deadline=Date.now()+60000;
do {
 try{
  const res=await fetch(restBase+'homes?select=id',{headers:{apikey:publicKey,Authorization:'Bearer '+readinessToken,'Accept-Profile':'sector6'},redirect:'error',signal:AbortSignal.timeout(3000)});
  lastStatus=res.status;
  if(res.ok){
   const rows=await res.json();
   assert.deepEqual(rows,[{id:A}],'Authenticated REST returned an unexpected household');
   ready=true;break;
  }
  const body=await res.json().catch(()=>null);
  lastCode=typeof body?.code==='string'&&/^[A-Z0-9]{1,12}$/.test(body.code)?body.code:'';
 }catch(e){if(e?.code==='ERR_ASSERTION')throw e;}
 await new Promise(r=>setTimeout(r,2000));
}while(Date.now()<deadline);
assert.ok(ready,'Authenticated REST readiness HTTP '+lastStatus+' code '+lastCode);
console.log('PASS: real authenticated REST and own-home RLS');
const logoutProbe=await auth('logout?scope=local',{},publicKey,readinessToken);
assert.ok(logoutProbe.ok,'Local probe logout HTTP '+logoutProbe.status);
const gateway=createResidentGateway({projectUrl:'https://localci.supabase.co',publishableKey:publicKey,fetchImpl:(url,opts)=>{
 const target=new URL(url);assert.equal(target.origin,'https://localci.supabase.co');
 if(target.pathname.startsWith('/auth/v1/'))return fetch(authBase+target.pathname.slice('/auth/v1/'.length)+target.search,opts);
 if(target.pathname.startsWith('/rest/v1/'))return fetch(restBase+target.pathname.slice('/rest/v1/'.length)+target.search,opts);
 throw Error('INVALID_LOCAL_ROUTE');
}});
const readPublication=createPortalPublicationReader({gateway,db:{async query(sql,args){
 assert.equal(sql,'select sector6_internal.read_portal_publication($1::uuid,$2::uuid) as publication');
 assert.ok(args.every(x=>uuid.test(x)));
 const raw=psql(`begin; set local role sector6_bridge_server; select coalesce(sector6_internal.read_portal_publication('${args[0]}'::uuid,'${args[1]}'::uuid),'null'::jsonb); rollback;`);
 return {rows:[{publication:JSON.parse(raw)}]};
}}});
let objectReads=0;
const downloadReceipt=createReceiptDownload({gateway,async lookupManifest(id){
 assert.match(id,uuid);
 const raw=psql(`select coalesce((select json_build_object('receipt_id',receipt_id,'object_key',object_key,'sha256',sha256,'byte_length',byte_length) from sector6.receipt_pdf_manifest where receipt_id='${id}'),'null'::json);`);
 return JSON.parse(raw);
},async readPrivateObject(key,size){
 objectReads++;assert.equal(key,pdfKey);assert.equal(size,pdfBytes.length);return pdfBytes;
}});
const server=createServer(createResidentHttpHandler({gateway,readPublication,downloadReceipt}));
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const request=(path,opts)=>fetch('http://127.0.0.1:'+server.address().port+path,opts);
function authClient(){
 let access=null;
 return {async signInWithPassword({email,password}){
  const res=await auth('token?grant_type=password',{email,password});
  if(!res.ok)return {error:'AUTH_REQUIRED'};
  const data=await res.json();access=data.access_token;
  return {data:{session:{access_token:access,expires_at:data.expires_at??Math.floor(Date.now()/1000)+data.expires_in}}};
 },async signOut(){
  if(!access)return {error:null};
  const res=await auth('logout?scope=local',{},publicKey,access);access=null;return {error:res.ok?null:'SIGNOUT_FAILED'};
 },getToken:()=>access};
}
const authA=authClient(),authB=authClient();
const sa=createResidentSession({auth:authA,request}),sb=createResidentSession({auth:authB,request});
try{
 await checkPrivateBrowser({auth,request,users:[u,v],password:pw,pdfBytes});
 assert.equal(objectReads,1);objectReads=0;
 // A real GoTrue session created while sign-out is pending must be revoked,
 // even if delivery of the login response to the client is delayed.
 const realRace=authClient(),created=Promise.withResolvers(),deliver=Promise.withResolvers();
 const raceSession=createResidentSession({auth:{async signInWithPassword(credentials){const result=await realRace.signInWithPassword(credentials);created.resolve();await deliver.promise;return result},signOut:options=>realRace.signOut(options)},request});
 const pendingRace=raceSession.signIn(u.email,pw),raceFailure=assert.rejects(pendingRace,{message:'SESSION_CHANGED'});
 await created.promise;
 const racedToken=realRace.getToken(),sessionId=JSON.parse(Buffer.from(racedToken.split('.')[1],'base64url').toString('utf8')).session_id;
 assert.match(sessionId,uuid);
 const raceLogout=raceSession.signOut();deliver.resolve();await raceFailure;await raceLogout;
 assert.equal(psql(`select count(*) from auth.sessions where id='${sessionId}'::uuid`),'0');
 console.log('PASS: real GoTrue late login revoked after concurrent sign-out');
 // Exercise the actual SDK and native composition against this isolated local
 // provider. The transport rewrites only these fixed synthetic hostnames.
 let nativeToken;
 const nativeFetch=(input,opts={})=>{
  const target=new URL(typeof input==='string'?input:input.url);
  if(target.origin==='https://localci.supabase.co'&&target.pathname.startsWith('/auth/v1/'))return fetch(authBase+target.pathname.slice('/auth/v1/'.length)+target.search,opts);
  if(target.origin==='https://pilot.example.invalid'){
   nativeToken=opts.headers?.Authorization?.slice('Bearer '.length);
   return fetch('http://127.0.0.1:'+server.address().port+target.pathname+target.search,opts);
  }
  throw Error('UNEXPECTED_LOCAL_NATIVE_ROUTE');
 };
 const native=createNativeResidentRuntime({capacitor:{isNativePlatform:()=>true,getPlatform:()=> 'android'},createClient,projectUrl:'https://localci.supabase.co',publishableKey:publicKey,apiOrigin:'https://pilot.example.invalid',fetchImpl:nativeFetch});
 try{assert.deepEqual((await native.session.signIn(u.email,pw)).homes.map(h=>h.id),[A])}finally{await native.close()}
 const nativeSession=JSON.parse(Buffer.from(nativeToken.split('.')[1],'base64url').toString('utf8')).session_id;
 assert.match(nativeSession,uuid);assert.equal(psql(`select count(*) from auth.sessions where id='${nativeSession}'::uuid`),'0');
 console.log('PASS: real SDK native resident composition, real local Auth and session revocation');
 await assert.rejects(sa.signIn(u.email,'wrong-password'));
 assert.equal((await request('/v1/resident/homes')).status,401);
 assert.deepEqual((await sa.signIn(u.email,pw)).homes.map(h=>h.id),[A]);
 assert.deepEqual((await sb.signIn(v.email,pw)).homes.map(h=>h.id),[B]);
 assert.equal((await sa.selectHome(A)).publication.payments[0].amount_cents,8000);
 assert.equal((await sb.selectHome(B)).publication.payments[0].amount_cents,34000);
 const viewA=privateResidentView(sa.state(),2026),viewB=privateResidentView(sb.state(),2026);
 assert.equal(viewA.home.id,A);assert.equal(viewB.home.id,B);
 assert.equal(viewA.payments[0].amount,'$80.00');assert.equal(viewB.payments[0].amount,'$340.00');
 assert.equal(viewA.months[0].detail.historical,'$340.00');
 assert.equal(viewA.months[1].detail.remaining,'$260.00');
 assert.equal(viewA.months[2].detail,undefined);
 assert.ok(viewB.months.every(m=>!m.detail));
 assert.equal(viewA.monthlyTotal.amount,'$260.00');
 assert.equal(viewB.monthlyTotal,null);
 assert.equal(viewA.balance,null);assert.equal(viewB.balance,null);
 assert.match(viewA.payments[0].receipt,/pendiente de validación/);
 const accessA=authA.getToken();
 const opts={headers:{Authorization:'Bearer '+accessA}};
 const balance=await gateway.getBalance(accessA,A);
 assert.equal(balance.outstanding_cents,report.outstanding_cents);
 assert.equal(balance.historical_coverage_cents,report.historical_coverage_cents);
 assert.equal(balance.confirmed_payments_cents,report.confirmed_payments_cents);
 const detail=await gateway.listMonthlyDetails(accessA,A);
 assert.equal(detail.length,2);assert.equal(detail[0].coverage_status,'historical');assert.equal(detail[1].coverage_status,'partial_payment');assert.equal(detail[1].outstanding_cents,26000);
 await assert.rejects(gateway.getBalance(authB.getToken(),A),{message:'HOME_UNAVAILABLE'});
 assert.deepEqual((await gateway.listEligibleReceipts(accessA,A)).map(r=>r.receipt_id),[receiptId]);
 const pdfPath='/v1/resident/homes/'+A+'/receipts/'+receiptId+'/pdf';
 const otherOpts={headers:{Authorization:'Bearer '+authB.getToken()}};
 assert.equal((await request(pdfPath,otherOpts)).status,404);assert.equal(objectReads,0);
 const downloaded=await request(pdfPath,opts);
 assert.equal(downloaded.status,200);assert.equal(downloaded.headers.get('content-type'),'application/pdf');
 assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()),pdfBytes);
 assert.match(downloaded.headers.get('cache-control'),/no-store/);
 assert.equal(objectReads,1);
 console.log('PASS: reconciled synthetic monthly subset, actual JWT/RLS balance, authorized PDF bytes and cross-home denial');
 assert.equal((await request('/v1/resident/homes/'+B+'/publication',opts)).status,404);
 assert.equal((await request('/v1/resident/homes/'+A+'/publication',{headers:{Authorization:'Bearer '+authB.getToken()}})).status,404);
 const direct=await fetch(restBase+'homes?select=id&id=eq.'+B,{headers:{apikey:publicKey,Authorization:'Bearer '+accessA,'Accept-Profile':'sector6'}});
 assert.ok(direct.ok,'PostgREST response '+direct.status);assert.deepEqual(await direct.json(),[]);
 assert.equal((await request('/v1/resident/homes',{headers:{Authorization:'Bearer '+accessA.slice(0,-8)+'invalidx'}})).status,401);
 psql(`update sector6.memberships set active=false where user_id='${u.id}';`);
 assert.equal((await request(pdfPath,opts)).status,404);assert.equal(objectReads,1);
 assert.equal((await request('/v1/resident/homes/'+A+'/publication',opts)).status,404);
 await assert.rejects(sa.selectHome(A),{message:'HOME_UNAVAILABLE'});
 assert.equal(sa.state().publication,null);
 assert.deepEqual(privateResidentView(sa.state(),2026).payments,[]);
 await sa.signOut();assert.equal(sa.state().status,'signed_out');
 assert.equal(sa.state().publication,null);
 await sb.signOut();
 // Exercise the actual pilot server adapter with real Auth and the restricted SQL role.
 // This session-state adapter is LOCAL LAB ONLY; the privileged psql fixture is not
 // a proposed hosted server credential or production authorization mechanism.
 psql(`update sector6.memberships set active=true where user_id='${u.id}';
 insert into sector6.memberships values ('${A}','${v.id}',true);
 insert into sector6_pilot_private.pilot_home(home_id) values ('${A}');
 insert into sector6_pilot_private.scope(home_id,user_id) values ('${A}','${u.id}');`);
 // Complete restricted runtime: verified TLS, real PostgreSQL login and real
 // GoTrue. No privileged psql adapter is used for the runtime's reads.
 assert.ok(process.env.S6_LAB_CA&&process.env.S6_LAB_PASSWORD);
 setDefaultResultOrder('ipv4first');
 const secureRuntime=await createPilotRuntime({maxHomes:2,Pool:pg.Pool,dbConfig:{host:'localhost',port:54322,user:'s6_ci_runtime',password:process.env.S6_LAB_PASSWORD,database:'postgres',ca:readFileSync(process.env.S6_LAB_CA,'utf8'),max:2},
  policy:'confirmed-no-extra-session-policies',projectUrl:'https://localci.supabase.co',publishableKey:publicKey,allowedOrigins:['capacitor://localhost','https://localhost'],
  fetchImpl:(url,opts)=>{assert.equal(url,'https://localci.supabase.co/auth/v1/user');return fetch(authBase+'user',opts)}});
 const secureServer=createServer(secureRuntime.handle);await new Promise(r=>secureServer.listen(0,'127.0.0.1',r));
 const secureRequest=(path,token)=>fetch('http://127.0.0.1:'+secureServer.address().port+path,{headers:{Authorization:'Bearer '+token,Origin:'capacitor://localhost'}});
 try{
  const first=authClient(),second=authClient();
  await first.signInWithPassword({email:u.email,password:pw});await second.signInWithPassword({email:v.email,password:pw});
  const firstToken=first.getToken(),secondToken=second.getToken(),path='/v1/resident/homes';
  assert.deepEqual((await (await secureRequest(path,firstToken)).json()).homes.map(h=>h.id),[A]);
  assert.deepEqual((await (await secureRequest(path,secondToken)).json()).homes,[]);
  assert.equal((await secureRequest(path+'/'+A+'/publication',secondToken)).status,404);
  const published=await (await secureRequest(path+'/'+A+'/publication',firstToken)).json();assert.equal(published.payments[0].amount_cents,8000);
  psql(`update sector6.memberships set active=false where home_id='${A}' and user_id='${u.id}';`);
  assert.equal((await secureRequest(path+'/'+A+'/publication',firstToken)).status,404);
  psql(`update sector6.memberships set active=true where home_id='${A}' and user_id='${u.id}';`);
  // Expand only the disposable test fixture. B already belongs to the second
  // account, but membership alone must not override the pilot allowlist.
  const limits=readFileSync(new URL('../backend/014_membership_limits_lab.sql',import.meta.url),'utf8');
  const dual=readFileSync(new URL('./pilot-two-homes.sql',import.meta.url),'utf8');
  psql(`begin;
   ${limits}
   ${dual}
   insert into sector6.memberships(home_id,user_id,active,home_slot,user_slot)
    values ('${B}','${u.id}',true,2,2);
   insert into sector6_pilot_private.pilot_home(home_id,slot) values ('${B}',2);
   insert into sector6_pilot_private.scope(home_id,user_id) values ('${B}','${u.id}');
   commit;`);
  const ids=async token=>(await (await secureRequest(path,token)).json()).homes.map(h=>h.id);
  const publicationFor=(id,token)=>secureRequest(path+'/'+id+'/publication',token);
  assert.deepEqual(await ids(firstToken),[A,B]);
  assert.deepEqual(await ids(secondToken),[]);
  assert.equal((await publicationFor(B,secondToken)).status,404);
  for(const [id,amount] of [[B,34000],[A,8000]]){
   const result=await (await publicationFor(id,firstToken)).json();
   assert.equal(result.home_id,id);
   assert.deepEqual(result.payments.map(row=>row.amount_cents),[amount]);
  }
  psql(`update sector6.memberships set active=false where home_id='${A}' and user_id='${u.id}';`);
  assert.deepEqual(await ids(firstToken),[B]);
  assert.equal((await publicationFor(A,firstToken)).status,404);
  assert.equal((await (await publicationFor(B,firstToken)).json()).payments[0].amount_cents,34000);
  psql(`begin;
   delete from sector6_pilot_private.scope where home_id='${B}' and user_id='${u.id}';
   update sector6.memberships set active=true where home_id='${A}' and user_id='${u.id}';
   commit;`);
  assert.equal((await publicationFor(B,firstToken)).status,404);
  assert.deepEqual(await ids(firstToken),[A]);
  console.log('PASS: real local Auth over TLS, two homes, membership and scope independently revoked');
  await first.signOut();assert.equal((await secureRequest(path,firstToken)).status,401);await second.signOut();
  console.log('PASS: real GoTrue, TLS PostgreSQL and restricted pilot runtime with account isolation and revocation');
  // Full chain in one synthetic lab: native SDK -> GoTrue -> restricted TLS
  // runtime -> authorized publication -> provider session revocation.
  let nativeBearer;
  const fullFetch=(input,opts={})=>{
   const target=new URL(typeof input==='string'?input:input.url);
   if(target.origin==='https://localci.supabase.co'&&target.pathname.startsWith('/auth/v1/'))return fetch(authBase+target.pathname.slice('/auth/v1/'.length)+target.search,opts);
   if(target.origin==='https://pilot.example.invalid'){
    nativeBearer=opts.headers.Authorization.slice('Bearer '.length);
    return fetch('http://127.0.0.1:'+secureServer.address().port+target.pathname+target.search,{...opts,headers:{...opts.headers,Origin:'capacitor://localhost'}});
   }
   throw Error('UNEXPECTED_LOCAL_NATIVE_ROUTE');
  };
  const fullNative=createNativeResidentRuntime({capacitor:{isNativePlatform:()=>true,getPlatform:()=> 'ios'},createClient,projectUrl:'https://localci.supabase.co',publishableKey:publicKey,apiOrigin:'https://pilot.example.invalid',fetchImpl:fullFetch});
  try{
   assert.deepEqual((await fullNative.session.signIn(u.email,pw)).homes.map(h=>h.id),[A]);
   assert.equal((await fullNative.session.selectHome(A)).publication.payments[0].amount_cents,8000);
  }finally{await fullNative.close()}
  assert.equal((await secureRequest(path,nativeBearer)).status,401);
  console.log('PASS: real SDK to GoTrue to restricted TLS pilot publication and logout');
 }finally{secureServer.closeAllConnections();await new Promise(r=>secureServer.close(r));await secureRuntime.close()}
 const checkSession=createSqlSessionChecker({policy:'confirmed-no-extra-session-policies',db:{async query(sql,args){
  assert.equal(sql,'select sector6_session_private.session_exists($1::uuid,$2::uuid) as active');
  assert.ok(args.every(x=>uuid.test(x)));
  // psql administration is a disposable CI fixture; the SELECT runs as the restricted server role.
  const active=psql("begin;set local role sector6_pilot_server;select sector6_session_private.session_exists('"+args[0]+"','"+args[1]+"');rollback;");
  assert.ok(active==='t'||active==='f');return {rows:[{active:active==='t'}]};
 }}});
 const pilot=createPilotReadService({
  projectUrl:'https://localci.supabase.co',publishableKey:publicKey,
  fetchImpl:(url,opts)=>{assert.equal(url,'https://localci.supabase.co/auth/v1/user');return fetch(authBase+'user',opts)},
  checkSession,
  db:{async query(sql,args){
   assert.ok(args.every(x=>uuid.test(x)));
   if(sql==='select sector6_pilot_private.list_homes($1::uuid) as homes'){
    return {rows:[{homes:JSON.parse(psql(`begin;set local role sector6_pilot_server;select sector6_pilot_private.list_homes('${args[0]}');rollback;`))}]};
   }
   assert.equal(sql,'select sector6_pilot_private.read_publication($1::uuid,$2::uuid) as publication');
   return {rows:[{publication:JSON.parse(psql(`begin;set local role sector6_pilot_server;select coalesce(sector6_pilot_private.read_publication('${args[0]}','${args[1]}'),'null'::jsonb);rollback;`))}]};
  }}
 });
 const pilotServer=createServer(pilot);await new Promise(r=>pilotServer.listen(0,'127.0.0.1',r));
 const pilotRequest=(path,token)=>fetch('http://127.0.0.1:'+pilotServer.address().port+path,{headers:{Authorization:'Bearer '+token}});
 try{
  const a=authClient(),b=authClient();
  assert.ok((await a.signInWithPassword({email:u.email,password:pw})).data);
  assert.ok((await b.signInWithPassword({email:v.email,password:pw})).data);
  const ta=a.getToken(),tb=b.getToken(),home='/v1/resident/homes';
  assert.deepEqual((await (await pilotRequest(home,ta)).json()).homes.map(h=>h.id),[A]);
  assert.deepEqual((await (await pilotRequest(home,tb)).json()).homes,[]);
  assert.equal((await pilotRequest(home+'/'+A+'/publication',tb)).status,404);
  psql(`insert into sector6_pilot_private.scope(home_id,user_id) values ('${A}','${v.id}');`);
  assert.deepEqual((await (await pilotRequest(home,tb)).json()).homes.map(h=>h.id),[A]);
  psql(`delete from sector6_pilot_private.scope where home_id='${A}' and user_id='${v.id}';`);
  assert.equal((await pilotRequest(home+'/'+A+'/publication',tb)).status,404);
  assert.equal((await pilotRequest(home+'/'+B+'/publication',ta)).status,404);
  const publication=await (await pilotRequest(home+'/'+A+'/publication',ta)).json();
  assert.equal(publication.payments[0].amount_cents,8000);
  assert.equal(publication.payments[0].source_key,undefined);
  assert.equal((await pilotRequest(home+'/'+A+'/receipts',ta)).status,404);
  psql(`update sector6.memberships set active=false where home_id='${A}' and user_id='${u.id}';`);
  assert.equal((await pilotRequest(home+'/'+A+'/publication',ta)).status,404);
  psql(`update sector6.memberships set active=true where home_id='${A}' and user_id='${u.id}';`);
  await a.signOut();
  assert.equal((await pilotRequest(home,ta)).status,401);
  assert.equal((await pilotRequest(home+'/'+A+'/publication',ta)).status,401);
  await b.signOut();
  console.log('PASS: real local pilot Auth, single account even with shared membership, restricted reader, membership and session revocation');
 }finally{pilotServer.closeAllConnections();await new Promise(r=>pilotServer.close(r))}
 console.log('PASS: actual local Supabase Auth, JWT, PostgREST RLS, SQL bridge, two isolated dwellings, revocation and logout');
}finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
