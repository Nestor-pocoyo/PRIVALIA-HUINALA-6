// Server-only, isolated-environment adapters. No default configuration or credentials.
// A trusted operator must provision a dedicated read-only DB role and Storage identity.
import {createReceiptDownload} from './receipt-download.mjs';
import {createReceiptAvailability} from './receipt-availability.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const KEY=/^receipts\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/;
const MAX_BYTES=20*1024*1024;
const fail=code=>{throw Error(code)};
const validSize=n=>Number.isSafeInteger(n)&&n>=5&&n<=MAX_BYTES;
const manifestSql='select receipt_id::text as receipt_id, object_key, sha256, byte_length::text as byte_length from sector6.receipt_pdf_manifest where receipt_id=$1::uuid limit 2';
async function discard(response){try{await response.body?.cancel()}catch{}}
export function createPrivateReceiptAdapters({projectUrl,publishableKey,bucket,manifestDb,getStorageAccessToken,fetchImpl=globalThis.fetch}={}){
 let origin;
 try{
  const u=new URL(projectUrl);
  if(u.protocol!=='https:'||!/^[a-z0-9]+\.supabase\.co$/.test(u.hostname)||u.port||u.username||u.password||u.pathname!=='/'||u.search||u.hash)fail('INVALID_CONFIG');
  origin=u.origin;
 }catch{fail('INVALID_CONFIG')}
 if(typeof publishableKey!=='string'||!/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(publishableKey)||
    typeof bucket!=='string'||!/^sector6-[a-z0-9-]{1,40}$/.test(bucket)||
    typeof manifestDb?.query!=='function'||typeof getStorageAccessToken!=='function'||typeof fetchImpl!=='function')fail('INVALID_CONFIG');
 async function lookupManifest(id){
  if(typeof id!=='string'||!UUID.test(id))fail('INVALID_RECEIPT');
  let result;
  try{result=await manifestDb.query(manifestSql,[id])}catch{fail('MANIFEST_UNAVAILABLE')}
  if(!Array.isArray(result?.rows)||result.rows.length>1)fail('INVALID_MANIFEST');
  if(result.rows.length===0)return null;
  const r=result.rows[0];
  const length=typeof r?.byte_length==='string'&&/^[1-9][0-9]{0,7}$/.test(r.byte_length)?Number(r.byte_length):r?.byte_length;
  if(r?.receipt_id!==id||r.object_key!=='receipts/'+id+'.pdf'||typeof r.sha256!=='string'||! /^[0-9a-f]{64}$/.test(r.sha256)||!validSize(length))fail('INVALID_MANIFEST');
  return {receipt_id:id,object_key:r.object_key,sha256:r.sha256,byte_length:length};
 }
 async function readPrivateObject(key,expectedBytes){
  if(typeof key!=='string'||!KEY.test(key)||!validSize(expectedBytes))fail('INVALID_OBJECT_REQUEST');
  let storageToken;
  try{storageToken=await getStorageAccessToken()}catch{fail('STORAGE_AUTH_UNAVAILABLE')}
  // Provider must supply a short-lived JWT for the dedicated restricted identity.
  // No secret/service-role API key accepted by the configuration.
  if(typeof storageToken!=='string'||storageToken.length>8192||! /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(storageToken))fail('STORAGE_AUTH_UNAVAILABLE');
  let response;
  const signal=AbortSignal.timeout(15000);
  try{
   response=await fetchImpl(origin+'/storage/v1/object/authenticated/'+bucket+'/'+key,{
    method:'GET',headers:{apikey:publishableKey,Authorization:'Bearer '+storageToken,Accept:'application/pdf, application/octet-stream','Accept-Encoding':'identity'},
    redirect:'error',cache:'no-store',signal
   });
  }catch{fail('STORAGE_UNAVAILABLE')}
  if(response.status===404){await discard(response);return null}
  if(response.status===401||response.status===403){await discard(response);fail('STORAGE_ACCESS_DENIED')}
  if(response.status!==200){await discard(response);fail('STORAGE_UNAVAILABLE')}
  const type=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  const length=response.headers.get('content-length');
  if(!['application/pdf','application/octet-stream'].includes(type)||
     length!==null&&(!/^[0-9]+$/.test(length)||Number(length)!==expectedBytes)){
   await discard(response);fail('OBJECT_METADATA_MISMATCH')
  }
  if(!response.body||typeof response.body.getReader!=='function')fail('STORAGE_UNAVAILABLE');
  const reader=response.body.getReader(),out=new Uint8Array(expectedBytes);
  let offset=0,complete=false;
  try{
   for(;;){
    if(signal.aborted)fail('STORAGE_UNAVAILABLE');
    const {done,value}=await reader.read();
    if(done){complete=true;break}
    if(!(value instanceof Uint8Array)||value.byteLength>expectedBytes-offset)fail('OBJECT_SIZE_MISMATCH');
    out.set(value,offset);offset+=value.byteLength;
   }
   if(offset!==expectedBytes)fail('OBJECT_SIZE_MISMATCH');
   return out;
  }catch(e){
   if(e?.message==='OBJECT_SIZE_MISMATCH')throw e;
   fail('STORAGE_UNAVAILABLE');
  }finally{
   if(!complete)try{await reader.cancel()}catch{}
   reader.releaseLock();
  }
 }
 return Object.freeze({lookupManifest,readPrivateObject});
}
export function createPrivateReceiptCheck({gateway,...config}={}){
 return createReceiptAvailability({gateway,...createPrivateReceiptAdapters(config)});
}

export function createPrivateReceiptDownload({gateway,...config}={}){
 return createReceiptDownload({gateway,...createPrivateReceiptAdapters(config)});
}
