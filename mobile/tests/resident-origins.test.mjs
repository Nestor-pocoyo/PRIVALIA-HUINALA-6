import test from 'node:test';
import assert from 'node:assert/strict';
import {createResidentHttpHandler} from '../backend/resident-http.mjs';

const base={gateway:{listHomes(){}},readPublication(){}};
test('origin configuration is explicit, bounded and canonical',()=>{
 for(const bad of [null,'*',['*'],['null'],['http://localhost'],['capacitor://elsewhere'],['capacitor://localhost/'],['https://localhost/'],['https://user@localhost'],['https://localhost','https://localhost'],Array(9).fill('https://localhost')]){
  assert.throws(()=>createResidentHttpHandler({...base,allowedOrigins:bad}),/INVALID_CONFIG/);
 }
 assert.throws(()=>createResidentHttpHandler({...base,allowedOrigin:'https://localhost',allowedOrigins:[]}),/INVALID_CONFIG/);
 assert.doesNotThrow(()=>createResidentHttpHandler({...base,allowedOrigins:['capacitor://localhost','https://localhost']}));
 assert.doesNotThrow(()=>createResidentHttpHandler({...base,allowedOrigin:'https://pilot.example.invalid'}));
});
