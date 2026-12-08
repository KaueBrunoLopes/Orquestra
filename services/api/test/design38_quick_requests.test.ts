import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DEFAULT_QUICK_ITEMS,normalizeQuickCatalog,parseQuickCatalog,publicQuickItems,quickPriority,sortedOperationalRequests} from '../src/quickCatalog.ts';
import {applyRestaurantEvent,type Dashboard} from '../../../apps/web/src/restaurante/live.ts';

const api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
const client=readFileSync(new URL('../../../apps/web/src/cliente/Cliente.tsx',import.meta.url),'utf8');
const restaurant=readFileSync(new URL('../../../apps/web/src/restaurante/Restaurante.tsx',import.meta.url),'utf8');
const editor=readFileSync(new URL('../../../apps/web/src/restaurante/QuickCatalogEditor.tsx',import.meta.url),'utf8');
const sheet=readFileSync(new URL('../../../apps/web/src/cliente/QuickRequestSheet.tsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../../../apps/web/src/style.css',import.meta.url),'utf8');

test('3.8-B: catálogo inicial não publica itens; valida nomes, IDs, ativação e limites',()=>{
 assert.equal(DEFAULT_QUICK_ITEMS.length,5); // 06/12/2026: modelo "Pedir mais uma bebida" (desligado)
 assert.equal(publicQuickItems(DEFAULT_QUICK_ITEMS).length,0);
 const ok=normalizeQuickCatalog(DEFAULT_QUICK_ITEMS.map((i,j)=>({...i,enabled:j===0})));
 assert.ok(ok);
 assert.deepEqual(publicQuickItems(ok),[{id:'qi_water',label:'Água'}]);
 assert.equal(normalizeQuickCatalog([{id:'qi_water',label:'Água',enabled:true},{id:'qi_ice',label:'Água',enabled:true}]),null);
 assert.equal(normalizeQuickCatalog([{id:'qi_water',label:'Água',enabled:true},{id:'qi_water',label:'Gelo',enabled:true}]),null);
 assert.equal(normalizeQuickCatalog([{id:'qi_water',label:'a',enabled:true}]),null);
 assert.equal(normalizeQuickCatalog([{id:'qi_water',label:'Água<teste>',enabled:true}]),null);
 assert.equal(normalizeQuickCatalog([{id:'bad',label:'Água',enabled:true}]),null);
 assert.equal(normalizeQuickCatalog(Array.from({length:13},(_,i)=>({id:'qi_item'+i,label:'Item '+i,enabled:true}))),null);
 assert.equal(normalizeQuickCatalog({}),null);
 assert.deepEqual(parseQuickCatalog('invalid-json'),DEFAULT_QUICK_ITEMS);
});
test('3.8-B: prioridade operacional conta > garçom > rápido',()=>{
 assert.equal(quickPriority('BILL'),0);assert.equal(quickPriority('WAITER'),1);assert.equal(quickPriority('QUICK'),2);
 const ordered=sortedOperationalRequests([
  {id:'quick',type:'QUICK',created_at:'2026-11-20T10:00:00Z'},
  {id:'waiter',type:'WAITER',created_at:'2026-11-20T10:01:00Z'},
  {id:'bill',type:'BILL',created_at:'2026-11-20T10:02:00Z'}
 ]);
 assert.deepEqual(ordered.map(x=>x.id),['bill','waiter','quick']);
});
test('3.8-B: evento rápido propaga fila, contador e sinal de alerta sonoro',()=>{
 const snapshot:Dashboard={restaurant:'Teste',tables:[{id:'tbl_one',label:'1',status:'ACTIVE',occupancy_id:'occ_1',opened_at:'2026-11-20T10:00:00Z',pending_count:0}],pendingRequests:[],serverTime:'2026-11-20T10:00:00Z',snapshotVersion:5,expiresAt:'2026-11-21T10:00:00Z'};
 const event={eventId:'evt_1',restaurantId:'rest_1',type:'request.created',version:6,payload:{requestId:'qreq_abc',tableId:'tbl_one',tableLabel:'1',createdAt:'2026-11-20T10:01:00Z',type:'QUICK',itemId:'qi_water',itemLabel:'Água'}};
 const result=applyRestaurantEvent(snapshot,event);
 assert.equal(result.kind,'delta');
 assert.equal(result.newRequest,true);
 assert.equal(result.snapshot?.pendingRequests[0].itemLabel,'Água');
 assert.equal(result.snapshot?.tables[0].pending_count,1);
 assert.equal(applyRestaurantEvent(snapshot,{...event,payload:{...event.payload,itemLabel:undefined}}).kind,'sync');
});
test('3.8-B: API preserva WAITER/BILL e inclui validação de sessão NFC e idempotência',()=>{
 assert.match(api,/type!=='WAITER'&&type!=='BILL'/);
 assert.match(api,/const scopedQuick=p.match/);
 assert.match(api,/clientAuth\(req,db,scopedQuick\[1\]\)/);
 assert.match(api,/throttlePublic\(env,db,'client-requests'/);
 assert.match(api,/scope=`client:\$\{client.id\}:quick`/);
 assert.match(api,/idempotency_records/);
 assert.match(api,/one_pending_quick_per_item|quick_requests\(id,restaurant_id,table_session_id,item_id/);
 assert.match(api,/quick_request_participants/);
 assert.match(api,/json_each\(qc.content_json\)/);
 assert.match(api,/quick_requests WHERE id=\? AND restaurant_id=\?/);
 assert.match(api,/return json\(\{requestId:selected.id,itemId:selected.itemId/);
});
test('3.8-B: cadastro versionado com auditoria sem conteúdo pessoal e isolamento por tenant',()=>{
 assert.match(api,/if\(m==='GET'&&p==='\/api\/v1\/restaurant\/quick-catalog'\)/);
 assert.match(api,/if\(m==='PUT'&&p==='\/api\/v1\/restaurant\/quick-catalog'\)/);
 assert.match(api,/normalizeQuickCatalog\(body.items\)/);
 assert.match(api,/QUICK_CATALOG_CONFLICT/);
 assert.match(api,/WHERE restaurant_quick_catalog.version=\?/);
 assert.match(api,/QUICK_CATALOG_UPDATED/);
 assert.match(api,/SELECT content_json FROM restaurant_quick_catalog WHERE restaurant_id=\?/);
 assert.match(api,/quickItems:publicQuickItems\(parseQuickCatalog\(tag.quick_catalog_json\)\)/);
 assert.match(editor,/onDirtyChange/);
 assert.match(editor,/crypto.randomUUID\(\)/);
 assert.match(editor,/Máximo|no máximo|Até \{LIMIT\}/);
});
test('3.8-B: encerramento conta, suspensões, liberação e retenção também encerram rápidos',()=>{
 assert.match(api,/UPDATE quick_requests SET status='CLOSED',closed_at=\?,close_reason='BILL_COMPLETED'/);
 assert.match(api,/UPDATE quick_requests SET status='CLOSED',closed_at=\?,close_reason='TABLES_BULK_RELEASED'/);
 assert.match(api,/UPDATE quick_requests SET status='CLOSED',closed_at=\?,close_reason='RESTAURANT_SUSPENDED'/);
 assert.match(api,/closeTableStatements/);
 assert.match(api,/DELETE FROM quick_requests WHERE id=\? AND restaurant_id=\? AND status<>'PENDING' AND retention_month<\?/);
 assert.match(api,/const quickRows=await all\(db/);
 assert.match(api,/\['mesa','tipo','criado_em','status','encerrado_em','duracao_segundos','motivo_encerramento','id_chamado','item'\]/);
 assert.match(restaurant,/item\?\.type==='QUICK'\?`\/restaurant\/quick-requests/);
 assert.match(restaurant,/if\(item\?\.type==='BILL'&&!await askConfirm/);
});
test('3.8-B: NFC e painel mantêm botão principal, modal de mesa e feedback',()=>{
 assert.match(client,/quickItems\?:QuickPublicItem\[\]/);
 assert.match(client,/className="service-tile client-action client-action-light"\s+disabled=\{!ready\} onClick=\{\(\)=>setQuickOpen\(true\)\}/);
 assert.match(client,/quickStatusKnown/);
 assert.match(client,/makeIdempotency\(\)/);
 assert.match(client,/onClick=\{\(\)=>request\('WAITER'\)\}/);
 assert.match(client,/onClick=\{toggleBill\}/);
 assert.doesNotMatch(client,/Suas solicitações/);
 assert.match(sheet,/role="dialog" aria-modal="true"/);
 assert.match(sheet,/new Set\(pendingItems\)/);
 assert.match(sheet,/pendingSet.has\(item.id\)/);
 assert.match(sheet,/ownPendingSet.has\(item.id\)/);
 assert.match(sheet,/ownPending/);
 assert.match(restaurant,/\['quick-catalog','Solicitações rápidas',BellRing\]/);
 assert.match(restaurant,/className="restaurant-quick-call-label"/);
 assert.match(restaurant,/Atender chamado/);
 assert.match(css,/ORQUESTRA 3.8-B/);
 assert.match(css,/restaurant-table-tile.quick/);
});

test('3.8-B: solicitações rápidas aparecem como quarto cartão principal com descrição',()=>{
 const start=client.indexOf('<div className="client-experience-actions"');
 const end=client.indexOf('</div>',start);
 assert.ok(start>=0&&end>start);
 const actions=client.slice(start,end);
 assert.match(actions,/buttonOrder\.map\(action=>\{/);
 assert.match(actions,/\{restaurant\.menuUrl&&<a className="menu-link client-action client-action-light"/);
 assert.match(actions,/if\(action==='WAITER'\)return <button/);
 assert.match(actions,/if\(action==='BILL'\)return <button/);
 assert.match(actions,/if\(action==='QUICK'\)return restaurant.quickItems\?\.length\?<button/);
 assert.match(actions,/<ClipboardList size=\{28\} aria-hidden="true"\/>/);
 assert.match(actions,/<strong>Solicitações rápidas<\/strong><small>Peça água, guardanapos e outros itens à equipe\.<\/small>/);
 assert.match(actions,/aria-haspopup="dialog" aria-expanded=\{quickOpen\}/);
 assert.match(client,/className="client-guest-launch" onClick=\{\(\)=>setGuestOpen\(true\)\}/);
 assert.doesNotMatch(client,/client-quick-launch/);
 assert.doesNotMatch(css,/\.client-quick-launch\{/);
});
