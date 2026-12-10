// Server-only PDF availability check. No download URL, no credentials in client.
// All dependencies must be configured by the trusted server, not by resident requests.
import {createHash} from 'node:crypto';
export function createReceiptAvailability({gateway,lookupManifest,readPrivateObject}={}){
 if(typeof gateway?.getEligibleReceipt!=='function'||typeof lookupManifest!=='function'||typeof readPrivateObject!=='function')throw Error('INVALID_CONFIG');
 return async function check(token,homeId,receiptId){
  // Authorize BEFORE reading manifest or storage. RLS with resident token.
  const meta=await gateway.getEligibleReceipt(token,homeId,receiptId);
  if(meta?.receipt_id!==receiptId||meta?.home_id!==homeId)throw Error('RECEIPT_UNAVAILABLE');
  const manifest=await lookupManifest(receiptId);
  const result={receipt_id:receiptId,folio:meta.folio,availability:'unavailable'};
  if(!manifest)return result;
  const key='receipts/'+receiptId+'.pdf';
  if(manifest.receipt_id!==receiptId||manifest.object_key!==key||
   !/^[a-f0-9]{64}$/.test(manifest.sha256??'')||
   !Number.isSafeInteger(manifest.byte_length)||manifest.byte_length<5||manifest.byte_length>20971520)throw Error('INVALID_MANIFEST');
  // Adapter must read from a private fixed bucket, enforce byte limit while streaming,
  // return null for missing objects, and throw on network/authorization errors.
  const bytes=await readPrivateObject(key,manifest.byte_length);
  if(bytes===null)return result;
  if(!(bytes instanceof Uint8Array)||bytes.byteLength!==manifest.byte_length)return result;
  const pdf=Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(pdf.subarray(0,5).toString('ascii')!=='%PDF-'||createHash('sha256').update(pdf).digest('hex')!==manifest.sha256)return result;
  // Recheck after storage read, to reject a cancellation/membership revocation in flight.
  const latest=await gateway.getEligibleReceipt(token,homeId,receiptId);
  if(latest?.receipt_id!==receiptId||latest?.home_id!==homeId||latest?.folio!==meta.folio)throw Error('RECEIPT_UNAVAILABLE');
  return {...result,availability:'verified'};
 };
}
