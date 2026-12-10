import test from 'node:test';
import assert from 'node:assert/strict';
import {demoAddress,routeFor,demoMonths,outstanding,annualVisible,planOptions,ANNUAL_CENTS,money} from '../web/model.mjs';
test('selección exclusivamente ficticia',()=>{assert.deepEqual(demoAddress('Orión','DEMO'),{street:'Orión',number:'DEMO'});assert.equal(demoAddress('Orión','124'),null);assert.equal(demoAddress('Desconocida','DEMO'),null);});
test('rutas protegidas por contexto demo, no autenticación real',()=>{assert.equal(routeFor('#receipts',null),'access');assert.equal(routeFor('#receipts',{}),'receipts');assert.equal(routeFor('#bad',{}),'home');});
test('doce meses y saldo de ejemplo',()=>{assert.equal(demoMonths().length,12);assert.equal(outstanding(demoMonths()),68000);assert.equal(outstanding([{dueCents:34000,paidCents:8000}]),26000);assert.throws(()=>outstanding([{dueCents:1.5,paidCents:0}]));});
test('anualidad y opciones de regularización',()=>{assert.equal(ANNUAL_CENTS,350000);assert.equal(annualVisible(12),true);assert.equal(annualVisible(1),true);assert.equal(annualVisible(2),false);assert.deepEqual(planOptions(),[1,2,3,4,5,6,7,8,9,10,11,12]);assert.throws(()=>money(NaN));});
