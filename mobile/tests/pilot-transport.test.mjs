import test from 'node:test';
import assert from 'node:assert/strict';
import {createPilotTransport} from '../web/pilot-transport.mjs';
const auth={method:'GET',headers:{Authorization:'Bearer synthetic.header.signature'}};
test('HTTPS pilot transport restricts paths, headers, methods and redirects',async()=>{
 const calls=[],r=createPilotTransport({apiOrigin:'https://pilot.example.invalid',fetchImpl:async(...args)=>{calls.push(args);return Response.json({homes:[]})}});
 await r('/v1/resident/homes',{...auth,headers:{...auth.headers,'X-Unsafe':'no'}});
 assert.equal(calls[0][0],'https://pilot.example.invalid/v1/resident/homes');
 assert.deepEqual(calls[0][1].headers,auth.headers);assert.equal(calls[0][1].redirect,'error');assert.equal(calls[0][1].credentials,'omit');
 for(const path of ['https://wrong.example.invalid/v1/resident/homes','//wrong.example.invalid','/v1/resident/homes?x=1','/v1/resident/homes/../homes'])await assert.rejects(r(path,auth),/INVALID_REQUEST/);
 await assert.rejects(r('/v1/resident/homes',{...auth,method:'POST'}),/INVALID_REQUEST/);
 assert.throws(()=>createPilotTransport({apiOrigin:'http://pilot.example.invalid'}),/INVALID_CONFIG/);
});
