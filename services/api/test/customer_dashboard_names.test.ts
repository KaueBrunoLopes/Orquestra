import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';

const bundle=async file=>{
 const compiled=await build({entryPoints:[new URL(file,import.meta.url).pathname],
  platform:'node',target:'node22',format:'esm',bundle:true,write:false,logLevel:'silent'});
 return import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
};
const {loadDashboardCustomerNames,emptyDashboardCustomerNames}=await bundle('../src/customerDashboardNames.ts') as typeof import('../src/customerDashboardNames.ts');
const {protectIdentity}=await bundle('../src/customerIdentity.ts') as typeof import('../src/customerIdentity.ts');
const {operationalCustomerLabel}=await bundle('../../../apps/web/src/restaurante/customerNames.ts') as typeof import('../../../apps/web/src/restaurante/customerNames.ts');
const secret=Buffer.alloc(32,73).toString('base64url');

function fakeDb(identities:any[],participants:any[]){
 let queries:string[]=[];
 let bindings:unknown[][]=[];
 const db={
  prepare:(sql:string)=>({
   bind:(...args:unknown[])=>({
    all:async()=>{
     queries.push(sql);bindings.push(args);
     const tenant=String(args[0]);
     return {results:sql.includes('FROM customer_identifications ci')
      ?identities.filter(x=>x.restaurant_id===tenant)
      :participants.filter(x=>x.restaurant_id===tenant)};
    }
   })
  })
 };
 return {db,queries,bindings};
}

test('3.9: cards mostram identificados da mesa; lista atribui somente participantes do chamado',async()=>{
 const ana=await protectIdentity(secret,'rst_a',{name:'Ana Martins',phone:'+5511999999999'});
 const bruno=await protectIdentity(secret,'rst_a',{name:'Bruno Souza',phone:'+5511988888888'});
 const other=await protectIdentity(secret,'rst_b',{name:'Outra Unidade',phone:'+5511977777777'});
 const identities=[
  {restaurant_id:'rst_a',table_session_id:'occ_a',client_session_id:'cli_a',customer_id:'cust_a',name_cipher:ana.nameCipher},
  {restaurant_id:'rst_a',table_session_id:'occ_a',client_session_id:'cli_b',customer_id:'cust_b',name_cipher:bruno.nameCipher},
  {restaurant_id:'rst_b',table_session_id:'occ_b',client_session_id:'cli_c',customer_id:'cust_c',name_cipher:other.nameCipher}
 ];
 const participants=[
  {restaurant_id:'rst_a',request_id:'req_a',client_session_id:'cli_a'},
  {restaurant_id:'rst_a',request_id:'req_a',client_session_id:'cli_b'},
  {restaurant_id:'rst_a',request_id:'qreq_a',client_session_id:'cli_b'},
  {restaurant_id:'rst_a',request_id:'req_unknown',client_session_id:'cli_skipped'},
  {restaurant_id:'rst_b',request_id:'req_b',client_session_id:'cli_c'}
 ];
 const fixture=fakeDb(identities,participants);
 const result=await loadDashboardCustomerNames(fixture.db as any,'rst_a',secret,true);
 assert.deepEqual(result.byVisit.get('occ_a'),['Ana Martins','Bruno Souza']);
 assert.deepEqual(result.byRequest.get('req_a'),['Ana Martins','Bruno Souza']);
 assert.deepEqual(result.byRequest.get('qreq_a'),['Bruno Souza']);
 assert.equal(result.byRequest.has('req_unknown'),false);
 assert.equal(result.byRequest.has('req_b'),false);
 assert.equal(JSON.stringify([...result.byVisit,...result.byRequest]).includes('1199999999'),false);
 assert.equal(fixture.queries.length,2);
 assert.ok(fixture.queries.every(q=>q.includes('restaurant_id')));
 assert.deepEqual(fixture.bindings,[['rst_a'],['rst_a','rst_a']]);
 const unitB=await loadDashboardCustomerNames(fixture.db as any,'rst_b',secret,true);
 assert.deepEqual(unitB.byRequest.get('req_b'),['Outra Unidade']);
 assert.equal(unitB.byRequest.has('req_a'),false);
});

test('3.9: feature desligada, chave ausente, cifra danificada não impedem operação',async()=>{
 const fixture=fakeDb([],[]);
 assert.deepEqual(await loadDashboardCustomerNames(fixture.db as any,'rst_a',secret,false),emptyDashboardCustomerNames());
 assert.deepEqual(await loadDashboardCustomerNames(fixture.db as any,'rst_a',undefined,true),emptyDashboardCustomerNames());
 assert.equal(fixture.queries.length,0);
 const bad=fakeDb([{restaurant_id:'rst_a',table_session_id:'occ_a',client_session_id:'cli_a',customer_id:'cust_a',name_cipher:'broken'}],[]);
 const result=await loadDashboardCustomerNames(bad.db as any,'rst_a',secret,true);
 assert.deepEqual(result.byVisit.get('occ_a'),undefined);
 assert.equal(bad.queries.length,1);
});

test('3.9: labels discretos e sem atribuição incorreta para múltiplos celulares',()=>{
 assert.equal(operationalCustomerLabel(undefined),'');
 assert.equal(operationalCustomerLabel([]),'');
 assert.equal(operationalCustomerLabel(['Ana']),'Ana');
 assert.equal(operationalCustomerLabel(['Ana','Bruno']),'Ana e Bruno');
 assert.equal(operationalCustomerLabel(['Ana','Bruno','Carlos']),'Ana, Bruno e mais 1');
 assert.equal(operationalCustomerLabel(['Ana','Bruno','Carlos','Dora']),'Ana, Bruno e mais 2');
});

test('3.9: fluxo operacional não injeta PII em WebSocket nem endpoint público',()=>{
 const api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
 const routes=readFileSync(new URL('../src/customerRoutes.ts',import.meta.url),'utf8');
 const ui=readFileSync(new URL('../../../apps/web/src/restaurante/Restaurante.tsx',import.meta.url),'utf8');
 const live=readFileSync(new URL('../../../apps/web/src/restaurante/live.ts',import.meta.url),'utf8');
 assert.match(api,/loadDashboardCustomerNames\(db,auth\.restaurant_id,env\.CUSTOMER_DATA_KEY,customerCollectionReady\(env\)\)/);
 assert.match(api,/newEvent\(db,restaurantId,'sync.required',\{reason:'customer.visibility'\},at\)/);
 assert.match(api,/const auth=await restaurantAuth\(req,db\)/);
 assert.match(routes,/notifyDashboardRefresh\?\.\(client\.restaurant_id\)/);
 assert.match(routes,/notifyDashboardRefresh\?\.\(auth\.restaurant_id\)/);
 assert.match(ui,/restaurant-tile-customer/);
 assert.match(ui,/restaurant-compact-customer/);
 assert.match(ui,/restaurant-call-customer/);
 assert.match(ui,/restaurant-modal-customer/);
 assert.match(ui,/if\(result\.newRequest\)\{notifyNewRequest\(\);scheduleSync\(\);\}/);
 assert.match(live,/customerNames:\[\]/);
 assert.doesNotMatch(live,/phone|name_cipher|customer_id/);
 // Eventos publicados e dados públicos não contêm nomes/contatos.
 assert.doesNotMatch(api,/newEvent\([^\n]*customerName/);
 assert.doesNotMatch(routes,/newEvent\(/);
 assert.doesNotMatch(routes,/phoneCipher.*newEvent/);
});
