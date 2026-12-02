import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const file=decodeURIComponent(new URL('../src/domain/verticeOrders.ts',import.meta.url).pathname).replace(/^\/([A-Za-z]:)/,'$1');
const out=await build({entryPoints:[file],bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent'});
const {normalizeRound,prepareOrderRound,roundFingerprint}=await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64')) as typeof import('../src/domain/verticeOrders.ts');

const productId='vmp_11111111-1111-4111-8111-111111111111';
const p={id:productId,restaurantId:'A',name:'Prato',price_cents:1299,availability:'AVAILABLE' as const,revision:3,categoryVisible:true,stationId:null};
const input={idempotencyKey:'a1111111-1111-4111-8111-111111111111',expectedVersion:0,items:[{productId,productRevision:3,quantity:2,seatNumber:1,note:'Sem cebola'}]};
const ctx={restaurantId:'A',origin:'WAITER' as const,mode:'BOTH' as const,ordersEnabled:true,authorized:true,occupancyActive:true,seatCount:4,currentVersion:0,nfcNeedsApproval:true,catalog:new Map([[productId,p]])};
test('P3: preço congelado no servidor e cadeira válida, sem editar histórico',()=>{
 const result=prepareOrderRound(input,ctx);
 assert.equal(result.ok,true);if(!result.ok)return;
 assert.equal(result.totalCents,2598);assert.equal(result.state,'RECEIVED');
 assert.equal(result.items[0].seatNumber,1);assert.equal(result.items[0].allocation,'SEAT');
 assert.equal(Object.isFrozen(result.items[0]),true);
 assert.equal(Object.isFrozen(result.items),true);
 assert.equal(result.items[0].unitPriceCents,1299);
});
test('P3: NFC exclusivamente coletivo, aprovação configurável',()=>{
 const nfc={...input,items:[{...input.items[0],seatNumber:null}]};
 const result=prepareOrderRound(nfc,{...ctx,origin:'NFC'});
 assert.equal(result.ok,true);if(!result.ok)return;
 assert.equal(result.state,'AWAITING_APPROVAL');
 assert.equal(result.items[0].allocation,'SHARED');
 assert.equal(result.items[0].seatNumber,null);
 const auto=prepareOrderRound(nfc,{...ctx,origin:'NFC',nfcNeedsApproval:false});
 assert.equal(auto.ok&&auto.state,'RECEIVED');
 assert.deepEqual(prepareOrderRound(input,{...ctx,origin:'NFC'}),{ok:false,error:'SEAT_INVALID'});
});
test('P3: módulos, autorização, ocupação, tenant, esgotado e revisão falham fechados',()=>{
 const cases=[
  [{...ctx,ordersEnabled:false},'ORDERS_UNAVAILABLE'],
  [{...ctx,authorized:false},'ORDER_NOT_AUTHORIZED'],
  [{...ctx,mode:'NFC' as const},'ORDER_ORIGIN_DISABLED'],
  [{...ctx,occupancyActive:false},'OCCUPANCY_CLOSED'],
  [{...ctx,currentVersion:1},'CHECK_VERSION_CONFLICT'],
  [{...ctx,catalog:new Map([[productId,{...p,restaurantId:'B'}]])},'PRODUCT_UNAVAILABLE'],
  [{...ctx,catalog:new Map([[productId,{...p,availability:'SOLD_OUT' as const}]])},'PRODUCT_UNAVAILABLE'],
  [{...ctx,catalog:new Map([[productId,{...p,categoryVisible:false}]])},'PRODUCT_UNAVAILABLE'],
  [{...ctx,catalog:new Map([[productId,{...p,revision:4,price_cents:2000}]])},'PRODUCT_CHANGED']
 ] as const;
 for(const [c,error] of cases)assert.deepEqual(prepareOrderRound(input,c),{ok:false,error});
 assert.deepEqual(prepareOrderRound({...input,items:[{...input.items[0],seatNumber:5}]},ctx),{ok:false,error:'SEAT_INVALID'});
});
test('P3: comandos inválidos e injeção de preço/estado não aceitos',()=>{
 for(const item of [{...input.items[0],quantity:0},{...input.items[0],quantity:1.5},{...input.items[0],productRevision:0},{...input.items[0],note:'<b>teste</b>'},{...input.items[0],priceCents:1},{...input.items[0],state:'READY'}])
  assert.equal(normalizeRound({...input,items:[item]}),null);
 assert.equal(normalizeRound({...input,items:[]}),null);
 assert.equal(normalizeRound({...input,idempotencyKey:'short'}),null);
});
test('P3: identidade canônica de comando distingue ocupação, origem e conteúdo; persistência ainda pendente',()=>{
 const a=normalizeRound(input)!;
 assert.equal(roundFingerprint('WAITER','session-a',a),roundFingerprint('WAITER','session-a',normalizeRound(input)!));
 assert.notEqual(roundFingerprint('WAITER','session-a',a),roundFingerprint('WAITER','session-b',a));
 assert.notEqual(roundFingerprint('WAITER','session-a',a),roundFingerprint('NFC','session-a',a));
 assert.notEqual(roundFingerprint('WAITER','session-a',a),roundFingerprint('WAITER','session-a',normalizeRound({...input,items:[{...input.items[0],quantity:3}]})!));
});
