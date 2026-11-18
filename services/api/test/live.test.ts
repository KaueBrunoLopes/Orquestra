import test from 'node:test';
import assert from 'node:assert/strict';
import {applyRestaurantEvent,parseStreamEvent,shouldRefreshSnapshot,type Dashboard,type StreamEvent} from '../../../apps/web/src/restaurante/live.ts';
const table={id:'tbl_1',label:'05',status:'ACTIVE',occupancy_id:null,opened_at:null,pending_count:0};
const base=():Dashboard=>({restaurant:'Demo',tables:[{...table}],pendingRequests:[],serverTime:'2026-11-18T12:00:00Z',snapshotVersion:7,expiresAt:'2026-11-19T12:00:00Z'});
const evt=(version:number,type:string,payload:Record<string,unknown>):StreamEvent=>({eventId:'evt_'+version,restaurantId:'rst_1',version,type,payload});
test('evento consecutivo ocupa a mesa sem nova leitura ao D1',()=>{
 const r=applyRestaurantEvent(base(),evt(8,'table.occupied',{tableId:'tbl_1',occupancyId:'occ_1',openedAt:'2026-11-18T12:00:00Z'}));
 assert.equal(r.kind,'delta');assert.equal(r.snapshot?.tables[0].occupancy_id,'occ_1');assert.equal(r.snapshot?.snapshotVersion,8);
});
test('chamado incremental aumenta contador e ordena conta primeiro',()=>{
 const occupied=base();occupied.tables[0].occupancy_id='occ_1';
 const r=applyRestaurantEvent(occupied,evt(8,'request.created',{requestId:'req_w',tableId:'tbl_1',tableLabel:'05',createdAt:'2026-11-18T12:00:00Z',type:'WAITER'}));
 assert.equal(r.kind,'delta');assert.equal(r.newRequest,true);
 const r2=applyRestaurantEvent(r.snapshot!,evt(9,'request.created',{requestId:'req_b',tableId:'tbl_1',tableLabel:'05',createdAt:'2026-11-18T12:01:00Z',type:'BILL'}));
 assert.deepEqual(r2.snapshot?.pendingRequests.map(x=>x.id),['req_b','req_w']);
 assert.equal(r2.snapshot?.tables[0].pending_count,2);
});
test('eventos antigos ou repetidos são ignorados, sem tocar som ou consultar D1',()=>{
 assert.equal(applyRestaurantEvent(base(),evt(7,'request.created',{})).kind,'ignored');
 assert.equal(applyRestaurantEvent(base(),evt(6,'sync.required',{})).kind,'ignored');
});
test('lacuna de versão, payload incompleto e operações múltiplas exigem snapshot',()=>{
 assert.equal(applyRestaurantEvent(base(),evt(9,'request.created',{})).kind,'sync');
 assert.equal(applyRestaurantEvent(base(),evt(8,'request.created',{requestId:'req_1'})).kind,'sync');
 assert.equal(applyRestaurantEvent(base(),evt(8,'sync.required',{tableId:'tbl_1'})).kind,'sync');
});
test('não aplica chamado em mesa sem ocupação ou de outro identificador',()=>{
 const payload={requestId:'req_1',tableId:'tbl_1',tableLabel:'05',createdAt:'2026-11-18T12:00:00Z',type:'WAITER'};
 assert.equal(applyRestaurantEvent(base(),evt(8,'request.created',payload)).kind,'sync');
 assert.equal(applyRestaurantEvent(base(),evt(8,'request.created',{...payload,tableId:'tbl_2'})).kind,'sync');
});
test('rejeita eventos malformados e versões inválidas',()=>{
 assert.equal(parseStreamEvent({version:4,type:'request.created',payload:{}}),null);
 assert.equal(parseStreamEvent({eventId:'e',restaurantId:'r',version:1.5,type:'request.created',payload:{}}),null);
 assert.equal(parseStreamEvent({eventId:'e',restaurantId:'r',version:8,type:'request.created',payload:[]} ),null);
 assert.ok(parseStreamEvent(evt(8,'sync.required',{})));
});
test('sem polling 15s; política conectada 5min e desconectada 60s',()=>{
 assert.equal(shouldRefreshSnapshot(true,true,15_000),false);
 assert.equal(shouldRefreshSnapshot(true,true,299_999),false);
 assert.equal(shouldRefreshSnapshot(true,true,300_000),true);
 assert.equal(shouldRefreshSnapshot(false,true,60_000),true);
 assert.equal(shouldRefreshSnapshot(false,false,999_999),false);
});
