import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {
 DISABLED_MODULES,readVerticeModules,enabledModule,
 normalizeCategory,normalizeProduct,normalizedPhotoUrl,
 snapshotOrderItem,splitCollectiveCents,mayAdjustMoney
} from '../src/verticeCatalog.ts';

const categoryId='vmc_11111111-1111-4111-8111-111111111111';
const productId='vmp_22222222-2222-4222-8222-222222222222';
const product={categoryId,name:' Prato do dia ',description:'Frango com arroz',
 priceCents:2890,photoUrl:null,availability:'AVAILABLE',position:1};
const modules={menu_enabled:1,orders_enabled:0,staff_enabled:0,
 kds_enabled:0,billing_enabled:0,manual_print_enabled:0};
test('Vértice P0: módulos são OFF sem registro/estado inconsistente',()=>{
 assert.deepEqual(readVerticeModules(null),DISABLED_MODULES);
 assert.deepEqual(readVerticeModules(undefined),DISABLED_MODULES);
 assert.equal(readVerticeModules(modules).menu,true);
 assert.equal(readVerticeModules(modules).orders,false);
 assert.equal(enabledModule(readVerticeModules(modules),'menu'),true);
 assert.deepEqual(readVerticeModules({...modules,orders_enabled:1,menu_enabled:0}),DISABLED_MODULES);
 assert.deepEqual(readVerticeModules({...modules,kds_enabled:1}),DISABLED_MODULES);
 assert.deepEqual(readVerticeModules({...modules,billing_enabled:1}),DISABLED_MODULES);
 assert.deepEqual(readVerticeModules({...modules,manual_print_enabled:1}),DISABLED_MODULES);
 assert.equal(readVerticeModules({...modules,menu_enabled:2}).menu,false);
});
test('Vértice P1: categoria somente textos e estrutura seguros',()=>{
 assert.deepEqual(normalizeCategory({name:'  Porções  ',position:1,visible:true}),
  {name:'Porções',position:1,visible:true});
 for(const bad of [
  {name:'<script>',position:1,visible:true},
  {name:'a',position:1,visible:true},
  {name:'Carnes',position:-1,visible:true},
  {name:'Carnes',position:10000,visible:true},
  {name:'Carnes',position:1.5,visible:true},
  {name:'Carnes',position:1,visible:'true'},
  null,[{name:'Pizza'}]
 ])assert.equal(normalizeCategory(bad),null);
});
test('Vértice P1: produto, preço inteiro e URL HTTPS sem credenciais',()=>{
 assert.deepEqual(normalizeProduct(product),{...product,name:'Prato do dia'});
 assert.equal(normalizeProduct({...product,priceCents:45.5}),null);
 assert.equal(normalizeProduct({...product,priceCents:-1}),null);
 assert.equal(normalizeProduct({...product,priceCents:100000001}),null);
 assert.equal(normalizeProduct({...product,categoryId:'vmc_other'}),null);
 assert.equal(normalizeProduct({...product,name:'<script>'}),null);
 assert.equal(normalizeProduct({...product,description:'camarao\nexpresso'}),null);
 assert.equal(normalizeProduct({...product,availability:'UNKNOWN'}),null);
 assert.equal(normalizeProduct({...product,photoUrl:'javascript:alert(1)'}),null);
 assert.equal(normalizeProduct({...product,photoUrl:'https://admin:secret@example.com/img.png'}),null);
 assert.equal(normalizedPhotoUrl('http://site.example/img.png'),undefined);
 assert.equal(normalizedPhotoUrl('https://localhost/images/test.jpg'),undefined);
 assert.equal(normalizedPhotoUrl('https://127.0.0.1/logo.png'),undefined);
 assert.equal(normalizedPhotoUrl('https://storage.example.com/images/food.jpg'),
  'https://storage.example.com/images/food.jpg');
});
test('Vértice P1: snapshot congela preço/nome e recusa esgotado/arquivado',()=>{
 const p={id:productId,name:'Prato do dia',price_cents:2890,availability:'AVAILABLE' as const};
 const snap=snapshotOrderItem(p,2);
 assert.deepEqual(snap,{productId,name:'Prato do dia',unitPriceCents:2890,quantity:2,totalCents:5780});
 assert.equal(Object.isFrozen(snap),true);
 assert.equal(snapshotOrderItem({...p,availability:'SOLD_OUT'},1),null);
 assert.equal(snapshotOrderItem({...p,availability:'ARCHIVED'},1),null);
 assert.equal(snapshotOrderItem(p,0),null);
 assert.equal(snapshotOrderItem(p,100),null);
});
test('Vértice: rateio coletivo em N participantes indicado pelo caixa, sem perda de centavos',()=>{
 assert.deepEqual(splitCollectiveCents(1000,3),[334,333,333]);
 assert.deepEqual(splitCollectiveCents(199,2),[100,99]);
 assert.deepEqual(splitCollectiveCents(0,4),[0,0,0,0]);
 assert.equal(splitCollectiveCents(100,0),null);
 assert.equal(splitCollectiveCents(100,-1),null);
 assert.equal(splitCollectiveCents(100,2.5),null);
 assert.equal(splitCollectiveCents(-1,3),null);
 assert.equal(splitCollectiveCents(10,201),null);
 assert.equal(splitCollectiveCents(100,5)?.reduce((a,b)=>a+b,0),100);
});
test('Vértice: garçons cancelam produção, mas não ganham direito financeiro por override',()=>{
 assert.equal(mayAdjustMoney('WAITER'),false);
 assert.equal(mayAdjustMoney('KITCHEN'),false);
 assert.equal(mayAdjustMoney('CASHIER'),true);
 assert.equal(mayAdjustMoney('MANAGER'),true);
});

const workerModule=await build({entryPoints:[new URL('../src/index.ts',import.meta.url).pathname],
 bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent'});
const worker=(await import('data:text/javascript;base64,'+
 Buffer.from(workerModule.outputFiles[0].text).toString('base64'))).default as
 {fetch:(req:Request,env:unknown,ctx:{waitUntil(p:Promise<unknown>):void})=>Promise<Response>};
let dbReads=0;
const env={
 DB:{prepare:()=>{dbReads++;throw Error('UNAUTHORIZED_DB_ACCESS');},
 batch:async()=>{dbReads++;throw Error('UNAUTHORIZED_DB_WRITE');}},
 ROOMS:{idFromName:()=>{throw Error('ROOM_LEAK');},get:()=>{throw Error('ROOM_LEAK');}},
 APP_ORIGIN:'https://orquestra-homolog.test',ENVIRONMENT:'homologation'
};
const ctx={waitUntil:()=>{}};
test('Vértice P0: backoffice não lê D1 sem sessão, não interfere em saúde pública',async()=>{
 for(const path of ['/api/v1/restaurant/vertice/modules','/api/v1/restaurant/vertice/menu',
  '/api/v1/restaurant/vertice/menu/categories','/api/v1/restaurant/vertice/menu/products']){
  const r=await worker.fetch(new Request(env.APP_ORIGIN+path),env,ctx);
  assert.equal(r.status,401,path);
  const b=await r.json() as {error:{code:string}};
  assert.equal(b.error.code,'AUTH_REQUIRED');
 }
 assert.equal(dbReads,0);
 const h=await worker.fetch(new Request(env.APP_ORIGIN+'/api/v1/health'),env,ctx);
 assert.equal(h.status,200);
 assert.equal(dbReads,0);
});
test('Vértice P0: POST origem externa é bloqueado antes de D1',async()=>{
 const r=await worker.fetch(new Request(env.APP_ORIGIN+'/api/v1/restaurant/vertice/menu/products',
  {method:'POST',headers:{origin:'https://evil.invalid'},body:'{}'}),env,ctx);
 assert.equal(r.status,403);
 assert.equal(dbReads,0);
});
