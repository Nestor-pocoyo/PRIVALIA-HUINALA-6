// Trusted server projection only. No amounts or approvals inferred from portal text.
import {pendingReminders,reminderDates} from './reminders.mjs';
const fail=()=>{throw Error('INVALID_PROGRAMS')};
const requireRow=(r,id)=>{if(!r||r.home_id!==id)fail()};
const validAmount=n=>Number.isSafeInteger(n)&&n>0&&n<=1000000000;
const localDate=instant=>{
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Monterrey',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(instant);
 return ['year','month','day'].map(k=>parts.find(p=>p.type===k).value).join('-');
};
export function projectPrograms(source,{homeId,userId,publishedAt,instant=new Date()}){
 requireRow(source,homeId);
 if(!homeId||!userId||!publishedAt||source.published_at!==publishedAt)fail();
 const today=localDate(instant),year=Number(today.slice(0,4)),month=Number(today.slice(5,7));
 const obligations=[];
 const due=(r,id,kind,date)=>{
  reminderDates(date);
  if(r.approved_extension!=null){
   reminderDates(r.approved_extension);
   if(r.approved_extension<=date)fail();
  }
  if(r.status==='pending')obligations.push({homeId,id,kind,period:date.slice(0,7),dueDate:date,approvedExtension:r.approved_extension,status:r.status});
  return r.approved_extension??date;
 };
 let annual=null;
 if(source.annual!=null){
  const a=source.annual;
  requireRow(a,homeId);
  if(!Number.isInteger(a.year)||a.year<2000||a.year>2099||!validAmount(a.amount_cents)||
   !['eligible','ineligible','review','paid','pending'].includes(a.status))fail();
  if((month===12&&a.year===year+1)||(month===1&&a.year===year)){
   if(a.status==='pending'&&!a.due_date)fail();
   annual={year:a.year,status:a.status,amount_cents:a.amount_cents,due:a.due_date?due(a,'annual','annual',a.due_date):null};
  }
 }
 const rows=source.installments??[];
 if(!Array.isArray(rows)||rows.length>12)fail();
 const installments=rows.map((r,i)=>{
  requireRow(r,homeId);
  if(r.number!==i+1||!validAmount(r.amount_cents)||!['paid','pending','review'].includes(r.status)||
   (i&&r.due_date<=rows[i-1].due_date))fail();
  return {number:r.number,status:r.status,amount_cents:r.amount_cents,due:due(r,'plan-'+r.number,'installment',r.due_date)};
 });
 const monthly=source.monthly??[],periods=new Set();
 if(!Array.isArray(monthly)||monthly.length>120)fail();
 for(const r of monthly){
  requireRow(r,homeId);
  if(typeof r.period!=='string'||!/^20\d\d-(0[1-9]|1[0-2])$/.test(r.period)||periods.has(r.period)||!['paid','pending','review'].includes(r.status))fail();
  periods.add(r.period);due(r,r.period,'monthly',r.period+'-07');
 }
 const requests=source.requests??[],seen=new Set();
 if(!Array.isArray(requests)||requests.length>100)fail();
 const own=requests.map(r=>{
  requireRow(r,homeId);
  if(r.user_id!==userId||typeof r.folio!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(r.folio)||seen.has(r.folio)||
   !['regularization','extension'].includes(r.kind)||!['pending','reviewing','in_progress','resolved','rejected'].includes(r.status))fail();
  seen.add(r.folio);
  return {folio:r.folio,kind:r.kind,status:r.status};
 });
 // Input is the current, authorized sector feed. Never select an older revision.
 const feed=source.posts??[],ids=new Set(),posts=[];
 if(!Array.isArray(feed)||feed.length>100)fail();
 for(const post of feed){
  if(typeof post?.id!=='string'||!post.id||ids.has(post.id))fail();
  ids.add(post.id);
  if(post.state!=='published'||typeof post.published_at!=='string'||!Number.isFinite(Date.parse(post.published_at))||
    Date.parse(post.published_at)>instant.getTime())continue;
  if(!['notice','improvement'].includes(post.kind)||typeof post.title!=='string'||!post.title.trim()||post.title.length>120||
     typeof post.description!=='string'||!post.description.trim()||post.description.length>4000)fail();
  posts.push({kind:post.kind,title:post.title,description:post.description,published_at:post.published_at});
 }
 posts.sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at));
 const notices=pendingReminders(obligations,instant).map(({kind,due})=>({kind,due}));
 return {home_id:homeId,published_at:publishedAt,today,annual,installments,requests:own,notices,posts:posts.slice(0,10)};
}
