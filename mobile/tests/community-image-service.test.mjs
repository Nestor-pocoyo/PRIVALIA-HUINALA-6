import test from 'node:test';
import assert from 'node:assert/strict';
import {createCommunityImageService} from '../backend/community-image-service.mjs';

const U='00000000-0000-4000-8000-000000000001',V='00000000-0000-4000-8000-000000000002',P='10000000-0000-4000-8000-000000000001',I='20000000-0000-4000-8000-000000000001';
const target={kind:'request',parentId:P,imageId:I,purpose:'attachment'};
const png=Buffer.from('89504e470d0a1a0a00010203','hex');

function fixture(){
 const objects=new Map();let metadata,active=true,allowed=true,revoke=false,reads=0;
 const service=createCommunityImageService({
  verifySession:async token=>active?{id:token==='a'?U:V}:null,
  authorizeUpload:async actor=>allowed&&actor===U,
  sanitizeImage:async bytes=>({bytes,mime:'image/png',width:2,height:2}),
  registerImage:async(actor,t,m)=>{metadata=m;return m.id},
  authorizeRead:async(actor,id)=>allowed&&actor===U&&metadata?.id===id?metadata:null,
  store:{async putImmutable(key,bytes){objects.set(key,Buffer.from(bytes))},async read(key){reads++;if(revoke)active=false;return objects.get(key)}}
 });
 return {service,deny:()=>{allowed=false},revoke:()=>{revoke=true},reads:()=>reads};
}

test('image service enforces access and returns only authorized bytes',async()=>{
 const f=fixture();
 assert.deepEqual(await f.service.upload('a',target,png,'image/png'),{id:I,mime_type:'image/png',byte_length:png.length});
 await assert.rejects(f.service.download('b',I),/IMAGE_UNAVAILABLE/);
 assert.equal(f.reads(),0);
 assert.deepEqual((await f.service.download('a',I)).bytes,png);
 f.deny();await assert.rejects(f.service.upload('a',target,png,'image/png'),/IMAGE_ACCESS_DENIED/);
});

test('image service rejects malformed uploads and revocation during a read',async()=>{
 const f=fixture();
 await assert.rejects(f.service.upload('a',{...target,imageId:'../escape'},png,'image/png'),/INVALID_IMAGE/);
 await assert.rejects(f.service.upload('a',target,png,'image/svg+xml'),/INVALID_IMAGE/);
 await assert.rejects(f.service.upload('a',target,Buffer.alloc(5*1024*1024+1),'image/png'),/INVALID_IMAGE/);
 await f.service.upload('a',target,png,'image/png');
 f.revoke();await assert.rejects(f.service.download('a',I),/ACCESS_DENIED/);
});
