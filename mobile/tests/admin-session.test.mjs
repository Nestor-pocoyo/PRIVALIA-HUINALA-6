import test from 'node:test';
import assert from 'node:assert/strict';
import {adminSession} from '../backend/admin-session.mjs';

function fixture() {
  const s={role:true,id:'A',closed:0};
  s.auth=adminSession(options=>{
    s.options=options;
    return {
      auth:{
        signInWithPassword:async()=>({data:{user:{id:'A'},session:{access_token:'synthetic'}},error:null}),
        getUser:async()=>({data:{user:{id:s.id}},error:null}),
        signOut:async()=>{s.closed++;return {error:null}}
      },
      rpc:async name=>{
        s.call=name;
        if(s.offline)throw Error('offline');
        return {data:await s.role,error:null};
      }
    };
  });
  s.login=()=>s.auth.signIn('demo@example.invalid','synthetic');
  return s;
}
test('admin needs password and current authorization',async()=>{
 const s=fixture();
 assert.equal(await s.auth.signIn('demo@example.invalid',''),false);
 assert.equal(await s.login(),true);
 assert.equal(s.options.auth.persistSession,false);
 assert.equal(s.call,'is_tesoreria_admin');
 assert.equal(await s.auth.authorized(),true);
 s.role=false;
 assert.equal(await s.auth.authorized(),false);
 assert.equal(s.closed,1);
});
test('deny role coercion, mismatched identity and unavailable service',async()=>{
 for(const changes of [{role:'true'},{role:false},{id:'B'},{offline:true}]){
  const s=Object.assign(fixture(),changes);
  assert.equal(await s.login(),false);
  assert.equal(await s.auth.authorized(),false);
  assert.equal(s.closed,1);
 }
});
test('logout invalidates an outstanding login',async()=>{
 const s=fixture();
 const pending=Promise.withResolvers();
 s.role=pending.promise;
 const login=s.login();
 await new Promise(resolve=>setImmediate(resolve));
 await s.auth.signOut();
 pending.resolve(true);
 assert.equal(await login,false);
 assert.equal(await s.auth.authorized(),false);
 assert.equal(s.closed,1);
});
