// POSIX local laboratory ONLY. Root is operator-created, private, and never web-served.
// Immutable content-addressed keys; no caller-controlled paths or public URL.
// Hosted object storage adapter and retention/GC remain separate deployment work.
import {open,link,unlink,lstat,realpath} from 'node:fs/promises';
import {constants} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
const KEY=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}-[a-f0-9]{64}$/;
const MAX=5*1024*1024;
const digest=b=>createHash('sha256').update(b).digest('hex');
const fail=code=>{throw Error(code)};
export async function createLocalPrivateImageStore(root){
 if(typeof root!=='string'||!root||process.platform==='win32')fail('INVALID_LAB_ROOT');
 const dir=resolve(root),stat=await lstat(dir);
 if(!stat.isDirectory()||stat.isSymbolicLink()||(stat.mode&0o077)!==0||await realpath(dir)!==dir||stat.uid!==process.getuid())fail('INVALID_LAB_ROOT');
 function path(k){if(typeof k!=='string'||!KEY.test(k))fail('INVALID_OBJECT_KEY');return join(dir,k)}
 function size(n){return Number.isSafeInteger(n)&&n>=8&&n<=MAX}
 async function read(k,n){
  const p=path(k);if(!size(n))fail('INVALID_OBJECT_SIZE');
  let f;try{f=await open(p,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)}catch(e){if(e.code==='ENOENT')return null;throw e}
  try{
   const st=await f.stat();
   if(!st.isFile()||st.size!==n||(st.mode&0o077)!==0)fail('OBJECT_SIZE_MISMATCH');
   const out=Buffer.alloc(n);let offset=0;
   while(offset<n){const {bytesRead}=await f.read(out,offset,n-offset,offset);if(!bytesRead)fail('OBJECT_SIZE_MISMATCH');offset+=bytesRead}
   const extra=Buffer.alloc(1);if((await f.read(extra,0,1,n)).bytesRead||digest(out)!==k.slice(-64))fail('OBJECT_INTEGRITY');
   return out;
  }finally{await f.close()}
 }
 async function putImmutable(k,input){
  const p=path(k);
  if(!(input instanceof Uint8Array)||!size(input.length))fail('INVALID_OBJECT_SIZE');
  const bytes=Buffer.from(input);
  if(digest(bytes)!==k.slice(-64))fail('OBJECT_INTEGRITY');
  const temp=join(dir,'.stage-'+randomUUID());let f;
  try{
   f=await open(temp,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
   await f.writeFile(bytes);await f.sync();await f.close();f=null;
   try{await link(temp,p)}catch(e){if(e.code!=='EEXIST')throw e;const old=await read(k,bytes.length);if(!old||!old.equals(bytes))fail('OBJECT_CONFLICT')}
  }finally{if(f)await f.close();await unlink(temp).catch(e=>{if(e.code!=='ENOENT')throw e})}
 }
 return Object.freeze({read,putImmutable});
}
