import test from 'node:test';
import assert from 'node:assert/strict';
import {createTlsPoolConfig} from '../backend/tls-pool-config.mjs';
const base={host:'db.example.invalid',user:'pilot',password:'synthetic',database:'synthetic',ca:'-----BEGIN CERTIFICATE-----\nsynthetic\n-----END CERTIFICATE-----'};
test('requires certificate verification, TLS, read-only sessions and a bounded pool',()=>{
 const config=createTlsPoolConfig(base);
 assert.deepEqual(config.ssl,{ca:base.ca,rejectUnauthorized:true,minVersion:'TLSv1.2'});
 assert.equal(config.max,5);assert.equal(config.options,'-c default_transaction_read_only=on');
});
test('rejects incomplete credentials, insecure hostnames and unbounded pools',()=>{
 for(const change of [{host:'127.0.0.1'},{host:'https://example.com'},{host:'db.example.invalid?sslmode=disable'},{ca:''},{password:''},{max:21},{max:0},{connectionTimeoutMillis:0}])
  assert.throws(()=>createTlsPoolConfig({...base,...change}),{message:'INVALID_CONFIG'});
});
