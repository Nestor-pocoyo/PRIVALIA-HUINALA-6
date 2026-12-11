// Server-side, read-only reconciliation of an explicitly declared inventory.
// Inputs are private operator projections, not client-supplied financial truth.
// A missing/incomplete snapshot is not a zero balance or a cancellation.
import {reconcileHomePublication,reviewMonthlyEvidence} from './reconcile-publication.mjs';
const fail=code=>{throw Error(code)};
const validHome=h=>typeof h==='string'&&h.length>0&&h.length<=120&&h.trim()===h;
const MAX_HOMES=10000,MAX_ROWS=100000;
function inventory(expected){
 if(!Array.isArray(expected)||!expected.length||expected.length>MAX_HOMES||expected.some(h=>!validHome(h)))fail('INVALID_INVENTORY');
 const set=new Set(expected);
 if(set.size!==expected.length)fail('DUPLICATE_HOME');
 return set;
}
function snapshots(entries,expected){
 if(!Array.isArray(entries)||entries.length>MAX_HOMES)fail('INVALID_SNAPSHOTS');
 const map=new Map();
 let count=0;
 for(const e of entries){
  if(!e||!validHome(e.home)||!expected.has(e.home)||typeof e.complete!=='boolean'||!Array.isArray(e.rows))fail('INVALID_SNAPSHOT');
  if(map.has(e.home))fail('DUPLICATE_HOME');
  count+=e.rows.length;
  if(count>MAX_ROWS)fail('ROW_LIMIT');
  // Validate rows, including incomplete snapshots, without interpreting absence.
  reconcileHomePublication({home:e.home,sourceRows:e.rows,publishedRows:[]});
  map.set(e.home,e);
 }
 return map;
}
export function reconcileSectorPublication({expectedHomes,sourceHomes,publishedHomes}={}){
 const expected=inventory(expectedHomes),source=snapshots(sourceHomes,expected),published=snapshots(publishedHomes,expected);
 const results=[];
 let comparable=0,matched=0,review=0,incomplete=0,sourceCents=0,publishedCents=0;
 for(const home of expected){
  const s=source.get(home),p=published.get(home);
  if(!s?.complete||!p?.complete){
   incomplete++;
   results.push({home,status:'incomplete_evidence',source_status:!s?'missing':s.complete?'complete':'partial',publication_status:!p?'missing':p.complete?'complete':'partial',reconciliation:null});
   continue;
  }
  const r=reconcileHomePublication({home,sourceRows:s.rows,publishedRows:p.rows});
  comparable++;sourceCents+=r.source_applied_cents;publishedCents+=r.published_applied_cents;
  if(r.record_status==='matched')matched++;else review++;
  results.push({home,status:r.record_status,reconciliation:r});
 }
 const totals={scope:'comparable_homes_only',source_applied_cents:sourceCents,published_applied_cents:publishedCents,difference_cents:sourceCents-publishedCents};
 return {status:incomplete?'incomplete_evidence':review?'requires_review':'records_matched',expected_homes:expected.size,comparable_homes:comparable,matched_homes:matched,review_homes:review,incomplete_homes:incomplete,totals,homes:results,balances_verified:false};
}
// Independent monthly evidence. Matched transaction totals do not establish that
// annual coverage is correct or that outstanding charges have been reconciled.
export function assessHomeReconciliation({home,sourceRows,publishedRows,year,control,publishedMonths,confirmedFullMonths=[]}={}){
 const records=reconcileHomePublication({home,sourceRows,publishedRows});
 const months=reviewMonthlyEvidence({year,control,published:publishedMonths,confirmedFullMonths});
 const unresolved=months.filter(m=>!['matched_covered','matched_pending'].includes(m.status)).length;
 return {home,year,records,months,unresolved_months:unresolved,status:records.record_status==='matched'&&unresolved===0?'evidence_matched':'requires_review',balance_cents:null,balances_verified:false};
}
