import test from 'node:test';
import assert from 'node:assert/strict';
import {mountPrivateResident} from '../web/resident-private-ui.mjs';

test('profile hides prior receipts and payments during a switch and after revocation',async t=>{
 const doc={documentElement:{dataset:{theme:'dark'}},defaultView:{scrollTo(){}},createElementNS(namespaceURI,tag){return {...this.createElement(tag),namespaceURI}},addEventListener(){},removeEventListener(){},createElement(tag){
  return {tag,ownerDocument:doc,children:[],classList:{add(){}},focus(){},
   querySelector(selector){return walk(this).find(n=>n.tag===selector)},append(...nodes){this.children.push(...nodes)},
   replaceChildren(...nodes){this.children=nodes},setAttribute(k,v){this[k]=v},
   addEventListener(k,fn){this[k]=fn}};
 }};
 const root=doc.createElement('div');
 const walk=node=>[node,...node.children.flatMap(walk)];
 const texts=()=>walk(root).map(n=>n.textContent).join(' ');
 const click=name=>{
  const button=walk(root).find(n=>n.tag==='button'&&walk(n).some(child=>child.textContent===name));
  assert.ok(button,name);
  button.click();
 };
 const homes=['A','B'].map(id=>({id,street:'Calle',house_number:id}));
 const publication=id=>({home_id:id,monthly_status:{},published_at:'2026-12-01',
  source_status:'published_not_reconciled',payments:[{concept:'Pago-'+id,amount_cents:100}]});
 const state={status:'authenticated',homes,selected:'A',publication:publication('A')};
 const pending=Promise.withResolvers();
 const session={state:()=>state,async signIn(){},async signOut(){},async downloadReceipt(){},
  async listReceipts(){return [{folio:'Recibo-'+state.selected}]},
  async selectHome(id){
   state.publication=null;
   if(id==='A'){
    state.homes=homes.slice(1);state.selected=null;
    throw Error('HOME_UNAVAILABLE');
   }
   await pending.promise;
   state.selected=id;state.publication=publication(id);
  }};
 const ui=mountPrivateResident(root,{session,year:2026});
 t.after(()=>ui.dispose());
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 click('Consultar comprobantes');await settle();
 assert.match(texts(),/Recibo-A/);
 click('Perfil');
 click('Claro');assert.equal(doc.documentElement.dataset.theme,'light');
 assert.doesNotMatch(texts(),/Pago-A|Recibo-A/);
 click('Cambiar a Calle B');
 assert.match(texts(),/Consultando vivienda/);
 assert.doesNotMatch(texts(),/Pago-A|Recibo-A/);
 pending.resolve();await settle();
 assert.match(texts(),/Pago-B/);
 assert.doesNotMatch(texts(),/Pago-A|Recibo-A/);
 click('Perfil');click('Cambiar a Calle A');await settle();
 assert.match(texts(),/Ya no tienes acceso a esa vivienda. Elige otra vivienda autorizada/);
 assert.match(texts(),/Calle B/);
 assert.doesNotMatch(texts(),/Calle A|Pago-|Recibo-/);
});
