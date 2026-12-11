// Server-side file service; no public listener, credentials or storage URL.
// All authorization, codec and registration adapters are trusted server dependencies.
// The codec MUST decode, enforce pixel limits and re-encode without metadata.
import {createHash} from 'node:crypto';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHA=/^[a-f0-9]{64}$/;
const MAX=5*1024*1024,PIXELS=16000000;
const fail=code=>{throw Error(code)};
const id=x=>typeof x==='string'&&UUID.test(x);
const hash=x=>createHash('sha256').update(x).digest('hex');
const mime=x=>x==='image/jpeg'||x==='image/png';
const key=m=>m.id+'-'+m.sha256;
function bytesOk(bytes,type){
 if(!(bytes instanceof Uint8Array)||bytes.length<8||bytes.length>MAX||!mime(type))return false;
 const b=Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 return type==='image/png'?b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):b[0]===255&&b[1]===216&&b[2]===255&&b[b.length-2]===255&&b[b.length-1]===217;
}
function target(t){
 if(!t||!id(t.parentId)||!id(t.imageId))fail('INVALID_IMAGE');
 if(t.kind==='request'&&t.purpose==='attachment'&&t.revision===undefined)return {kind:t.kind,parentId:t.parentId,imageId:t.imageId,purpose:t.purpose};
 if(t.kind==='improvement'&&['before','after'].includes(t.purpose)&&Number.isSafeInteger(t.revision)&&t.revision>0)return {kind:t.kind,parentId:t.parentId,imageId:t.imageId,purpose:t.purpose,revision:t.revision};
 fail('INVALID_IMAGE');
}
function validateManifest(m,imageId){
 if(!m||m.id!==imageId||!id(m.id)||typeof m.sha256!=='string'||!SHA.test(m.sha256)||!mime(m.mime_type)||!Number.isSafeInteger(m.byte_length)||m.byte_length<8||m.byte_length>MAX)fail('IMAGE_UNAVAILABLE');
 return {id:m.id,sha256:m.sha256,mime_type:m.mime_type,byte_length:m.byte_length};
}
export function createCommunityImageService({verifySession,authorizeUpload,registerImage,authorizeRead,sanitizeImage,store}={}){
 if([verifySession,authorizeUpload,registerImage,authorizeRead,sanitizeImage,store?.putImmutable,store?.read].some(x=>typeof x!=='function'))fail('INVALID_CONFIG');
 async function identity(token){
  const actor=await verifySession(token);
  if(!id(actor?.id))fail('ACCESS_DENIED');
  return actor.id;
 }
 return Object.freeze({
  async upload(token,rawTarget,input,inputMime){
   const t=target(rawTarget);
   const actor=await identity(token);
   if(await authorizeUpload(actor,t)!==true)fail('IMAGE_ACCESS_DENIED');
   if(!bytesOk(input,inputMime))fail('INVALID_IMAGE');
   const decoded=await sanitizeImage(Buffer.from(input),{mime:inputMime,maxBytes:MAX,maxPixels:PIXELS});
   if(!decoded||!Number.isSafeInteger(decoded.width)||!Number.isSafeInteger(decoded.height)||decoded.width<1||decoded.height<1||decoded.width>PIXELS||decoded.height>Math.floor(PIXELS/decoded.width)||!bytesOk(decoded.bytes,decoded.mime))fail('INVALID_IMAGE');
   const bytes=Buffer.from(decoded.bytes);
   const meta={id:t.imageId,mime_type:decoded.mime,byte_length:bytes.length,sha256:hash(bytes)};
   // Revalidate identity and eligibility after decoding; registrar must also enforce
   // ownership, draft revision, quota and live authorization transactionally.
   if(await identity(token)!==actor||await authorizeUpload(actor,t)!==true)fail('IMAGE_ACCESS_DENIED');
   await store.putImmutable(key(meta),bytes);
   if(await identity(token)!==actor)fail('ACCESS_DENIED');
   if(await registerImage(actor,t,meta)!==t.imageId)fail('IMAGE_REGISTRATION_FAILED');
   // Failed registration may leave an unreachable immutable object. Never delete
   // synchronously: concurrent successful registration could reference it.
   return {id:meta.id,mime_type:meta.mime_type,byte_length:meta.byte_length};
  },
  async download(token,imageId){
   if(!id(imageId))fail('IMAGE_UNAVAILABLE');
   const actor=await identity(token);
   const meta=validateManifest(await authorizeRead(actor,imageId),imageId);
   const raw=await store.read(key(meta),meta.byte_length);
   if(!(raw instanceof Uint8Array)||raw.length!==meta.byte_length)fail('IMAGE_UNAVAILABLE');
   const bytes=Buffer.from(raw);
   if(!bytesOk(bytes,meta.mime_type)||hash(bytes)!==meta.sha256)fail('IMAGE_UNAVAILABLE');
   if(await identity(token)!==actor)fail('ACCESS_DENIED');
   const current=validateManifest(await authorizeRead(actor,imageId),imageId);
   if(current.sha256!==meta.sha256||current.byte_length!==meta.byte_length||current.mime_type!==meta.mime_type)fail('IMAGE_UNAVAILABLE');
   return {bytes,mime_type:meta.mime_type};
  }
 });
}
