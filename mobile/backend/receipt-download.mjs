// Server only. Return verified original bytes, not a public URL. All dependencies trusted.
import {createHash} from 'node:crypto';
const MAX=20*1024*1024,UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const fail=()=>{throw Error('RECEIPT_UNAVAILABLE')};
export function createReceiptDownload({gateway,lookupManifest,readPrivateObject}={}){
 if(typeof gateway?.getEligibleReceipt!=='function'||typeof lookupManifest!=='function'||typeof readPrivateObject!=='function')throw Error('INVALID_CONFIG');
 return async function download(token,homeId,receiptId){
  if(!UUID.test(homeId??'')||!UUID.test(receiptId??''))fail();
  const authorized=await gateway.getEligibleReceipt(token,homeId,receiptId);
  if(authorized?.home_id!==homeId||authorized?.receipt_id!==receiptId)fail();
  const manifest=await lookupManifest(receiptId),key='receipts/'+receiptId+'.pdf';
  if(!manifest||manifest.receipt_id!==receiptId||manifest.object_key!==key||!Number.isSafeInteger(manifest.byte_length)||manifest.byte_length<5||manifest.byte_length>MAX||!/^[a-f0-9]{64}$/.test(manifest.sha256??''))fail();
  const raw=await readPrivateObject(key,manifest.byte_length);
  if(!(raw instanceof Uint8Array)||raw.byteLength!==manifest.byte_length)fail();
  // Copy the bounded bytes to prevent subsequent mutation by a storage adapter.
  const bytes=Buffer.from(raw);
  if(bytes.subarray(0,5).toString('ascii')!=='%PDF-'||createHash('sha256').update(bytes).digest('hex')!==manifest.sha256)fail();
  const latest=await lookupManifest(receiptId);
  if(!latest||latest.receipt_id!==receiptId||latest.object_key!==key||latest.sha256!==manifest.sha256||latest.byte_length!==manifest.byte_length)fail();
  const current=await gateway.getEligibleReceipt(token,homeId,receiptId);
  if(current?.home_id!==homeId||current?.receipt_id!==receiptId||current.folio!==authorized.folio||current.issued_on!==authorized.issued_on||current.issued_at!==authorized.issued_at)fail();
  return bytes;
 };
}
