import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readdir,writeFile,symlink,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createLocalPrivateImageStore} from '../backend/local-private-image-store.mjs';
import {createCommunityImageService} from '../backend/community-image-service.mjs';
const U='00000000-0000-4000-8000-000000000001',V='00000000-0000-4000-8000-000000000002',P='10000000-0000-4000-8000-000000000001',I='20000000-0000-4000-8000-000000000001';
const target={kind:'request',parentId:P,imageId:I,purpose:'attachment'};
const mime='image/png';
// Synthetic codec seam, not a test of decoding or stripping EXIF.
const png=Buffer.from('89504e470d0a1a0a00010203','hex');
test('POSIX disk adapter refuses Windows rather than relaxing filesystem protections',{skip:process.platform!=='win32'?'Windows-specific guard':false},async()=>{
 await assert.rejects(createLocalPrivateImageStore(tmpdir()),/INVALID_LAB_ROOT/);
});
async function fixture(t){
 // On macOS tmpdir() may resolve through /var -> /private/var. Canonicalize
 // before creating the private directory; the store still rejects symlink roots.
 const root=await mkdtemp(join(await realpath(tmpdir()),'s6-images-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const store=await createLocalPrivateImageStore(root);let meta=null,active=true,allowed=true,readCalls=0,revocation=false;
 const service=createCommunityImageService({store:{putImmutable:store.putImmutable,async read(...args){readCalls++;const result=await store.read(...args);if(revocation)active=false;return result}},
  verifySession:async token=>active?{id:token==='a'?U:V}:null,
  authorizeUpload:async(a,p)=>allowed&&a===U&&p.parentId===P,
  sanitizeImage:async bytes=>({bytes,mime,width:2,height:2}),
  registerImage:async(a,t,m)=>{assert.equal(a,U);assert.equal(t.parentId,P);meta={...m};return m.id},
  authorizeRead:async(a,i)=>allowed&&a===U&&meta?.id===i?meta:null});
 return {root,store,service,meta:()=>meta,deny:()=>{allowed=false},revokeDuringRead:()=>{revocation=true},reads:()=>readCalls};
}
test('write and read actual private bytes, immutable retry, reject other user before disk',{skip:process.platform==='win32'?'POSIX private filesystem required':false},async t=>{
 const f=await fixture(t);
 const response=await f.service.upload('a',target,png,mime);
 assert.deepEqual(response,{id:I,mime_type:mime,byte_length:png.length});
 await f.service.upload('a',target,png,mime);
 assert.equal((await readdir(f.root)).length,1);
 await assert.rejects(f.service.download('b',I),/IMAGE_UNAVAILABLE/);
 assert.equal(f.reads(),0);
 const result=await f.service.download('a',I);assert.deepEqual(result.bytes,png);
 f.deny();await assert.rejects(f.service.upload('a',target,png,mime),/IMAGE_ACCESS_DENIED/);
});
test('deny malformed target, unsupported bytes and session revocation during read',{skip:process.platform==='win32'?'POSIX private filesystem required':false},async t=>{
 const f=await fixture(t);
 await assert.rejects(f.service.upload('a',{...target,imageId:'../escape'},png,mime),/INVALID_IMAGE/);
 await assert.rejects(f.service.upload('a',target,png,'image/svg+xml'),/INVALID_IMAGE/);
 await assert.rejects(f.service.upload('a',target,Buffer.alloc(5*1024*1024+1),mime),/INVALID_IMAGE/);
 await f.service.upload('a',target,png,mime);
 f.revokeDuringRead();await assert.rejects(f.service.download('a',I),/ACCESS_DENIED/);
});
test('disk adapter rejects corrupt content, traversal and symlink targets',{skip:process.platform==='win32'?'POSIX private filesystem required':false},async t=>{
 const f=await fixture(t);
 await f.service.upload('a',target,png,mime);
 const k=I+'-'+f.meta().sha256;
 await writeFile(join(f.root,k),Buffer.alloc(png.length,1),{mode:0o600});
 await assert.rejects(f.service.download('a',I),/OBJECT_INTEGRITY/);
 await assert.rejects(f.store.read('../escape',12),/INVALID_OBJECT_KEY/);
 const other=P+'-'+createHash('sha256').update(png).digest('hex');
 await symlink(join(f.root,k),join(f.root,other));
 await assert.rejects(f.store.read(other,png.length));
 const linkedRoot=join(f.root,'linked-root');await symlink(f.root,linkedRoot);
 await assert.rejects(createLocalPrivateImageStore(linkedRoot),/INVALID_LAB_ROOT/);
});
