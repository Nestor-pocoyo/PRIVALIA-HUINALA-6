// Explicitly invoked only by the local-stack workflow. Real GoTrue/PostgREST/Postgres.
// No production credentials or remote URL accepted. All accounts and records synthetic.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {createResidentGateway} from '../backend/resident-gateway.mjs';
import {createPortalPublicationReader} from '../backend/portal-publication-reader.mjs';
import {createResidentHttpHandler} from '../backend/resident-http.mjs';
import {createResidentSession} from '../web/resident-session.mjs';
import {privateResidentView} from '../web/resident-private-view.mjs';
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
const server=createServer(createResidentHttpHandler({gateway,readPublication}));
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
 await assert.rejects(sa.signIn(u.email,'wrong-password'));
 assert.equal((await request('/v1/resident/homes')).status,401);
 assert.deepEqual((await sa.signIn(u.email,pw)).homes.map(h=>h.id),[A]);
 assert.deepEqual((await sb.signIn(v.email,pw)).homes.map(h=>h.id),[B]);
 assert.equal((await sa.selectHome(A)).publication.payments[0].amount_cents,8000);
 assert.equal((await sb.selectHome(B)).publication.payments[0].amount_cents,34000);
 const viewA=privateResidentView(sa.state(),2026),viewB=privateResidentView(sb.state(),2026);
 assert.equal(viewA.home.id,A);assert.equal(viewB.home.id,B);
 assert.equal(viewA.payments[0].amount,'$80.00');assert.equal(viewB.payments[0].amount,'$340.00');
 assert.equal(viewA.balance,null);assert.equal(viewB.balance,null);
 assert.match(viewA.payments[0].receipt,/pendiente de validación/);
 const accessA=authA.getToken();
 const opts={headers:{Authorization:'Bearer '+accessA}};
 assert.equal((await request('/v1/resident/homes/'+B+'/publication',opts)).status,404);
 assert.equal((await request('/v1/resident/homes/'+A+'/publication',{headers:{Authorization:'Bearer '+authB.getToken()}})).status,404);
 const direct=await fetch(restBase+'homes?select=id&id=eq.'+B,{headers:{apikey:publicKey,Authorization:'Bearer '+accessA,'Accept-Profile':'sector6'}});
 assert.ok(direct.ok,'PostgREST response '+direct.status);assert.deepEqual(await direct.json(),[]);
 assert.equal((await request('/v1/resident/homes',{headers:{Authorization:'Bearer '+accessA.slice(0,-8)+'invalidx'}})).status,401);
 psql(`update sector6.memberships set active=false where user_id='${u.id}';`);
 assert.equal((await request('/v1/resident/homes/'+A+'/publication',opts)).status,404);
 await assert.rejects(sa.selectHome(A),{message:'HOME_UNAVAILABLE'});
 assert.equal(sa.state().publication,null);
 assert.deepEqual(privateResidentView(sa.state(),2026).payments,[]);
 await sa.signOut();assert.equal(sa.state().status,'signed_out');
 assert.equal(sa.state().publication,null);
 await sb.signOut();
 console.log('PASS: actual local Supabase Auth, JWT, PostgREST RLS, SQL bridge, two isolated dwellings, revocation and logout');
}finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
