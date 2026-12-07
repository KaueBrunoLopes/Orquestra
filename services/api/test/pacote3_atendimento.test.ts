import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {menuViewActive,MENU_VIEW_TTL_MS} from '../../../apps/web/src/restaurante/menuActivity.ts';
import {applyRestaurantEvent,type Dashboard,type StreamEvent} from '../../../apps/web/src/restaurante/live.ts';

const instant='2026-11-20T13:00:00.000Z';
const table=(id:string)=>({id,label:id,status:'ACTIVE',occupancy_id:id+'_occ',opened_at:instant,menu_viewed_at:null,pending_count:0});
const dashboard=():Dashboard=>({restaurant:'Demo',tables:[table('tbl_a'),table('tbl_b')],pendingRequests:[],serverTime:instant,snapshotVersion:14,expiresAt:instant});
const evt=(payload:Record<string,unknown>,version=15):StreamEvent=>({eventId:'evt_menu',restaurantId:'rst_a',type:'menu.viewed',version,payload});

test('P3.1: visualizando cardápio é evento temporário de clique, sem chamado e sem indicador permanente',()=>{
 assert.equal(MENU_VIEW_TTL_MS,120_000);
 const now=Date.parse(instant);
 for(const age of [0,30_000,119_999]){
  assert.equal(menuViewActive(new Date(now-age).toISOString(),'occ_1','ACTIVE',0,now),true);
 }
 assert.equal(menuViewActive(new Date(now-120_000).toISOString(),'occ_1','ACTIVE',0,now),false);
 assert.equal(menuViewActive(new Date(now+1000).toISOString(),'occ_1','ACTIVE',0,now),false);
 assert.equal(menuViewActive('invalid','occ_1','ACTIVE',0,now),false);
 assert.equal(menuViewActive(null,'occ_1','ACTIVE',0,now),false);
 assert.equal(menuViewActive(instant,null,'ACTIVE',0,now),false);
 assert.equal(menuViewActive(instant,'occ_1','BLOCKED',0,now),false);
 assert.equal(menuViewActive(instant,'occ_1','ACTIVE',1,now),false,'pendência real tem prioridade');
});
test('P3.1: atividade da mesma ocupação é compartilhada e não toca outras mesas nem gera alerta sonoro',()=>{
 const base=dashboard(),payload={tableId:'tbl_a',occupancyId:'tbl_a_occ',viewedAt:instant};
 const result=applyRestaurantEvent(base,evt(payload));
 assert.equal(result.kind,'delta');
 assert.equal(result.newRequest,undefined);
 assert.equal(result.snapshot?.pendingRequests.length,0);
 assert.equal(result.snapshot?.tables[0].menu_viewed_at,instant);
 assert.equal(result.snapshot?.tables[1].menu_viewed_at,null);
 assert.equal(result.snapshot?.snapshotVersion,15);
 assert.equal(applyRestaurantEvent(base,evt({...payload,occupancyId:'other_occupancy'})).kind,'sync');
 assert.equal(applyRestaurantEvent(base,evt({...payload,tableId:'tbl_other'})).kind,'sync');
 assert.equal(applyRestaurantEvent(base,evt({...payload,viewedAt:'invalid'})).kind,'sync');
 assert.equal(applyRestaurantEvent(base,evt(payload,16)).kind,'sync','versão faltante força snapshot');
 assert.equal(applyRestaurantEvent(base,evt(payload,14)).kind,'ignored');
});
test('P3: quando surge chamado, limpa imediatamente o indicador no snapshot, inclusive antes de atendê-lo',()=>{
 const current=dashboard();
 current.tables[0]={...current.tables[0],menu_viewed_at:instant};
 current.tables[1]={...current.tables[1],menu_viewed_at:instant};
 const result=applyRestaurantEvent(current,{eventId:'evt_request',restaurantId:'rst_a',type:'request.created',version:15,
  payload:{requestId:'req_w',tableId:'tbl_a',tableLabel:'01',createdAt:instant,type:'WAITER'}});
 assert.equal(result.kind,'delta');
 assert.equal(result.snapshot?.tables[0].pending_count,1);
 assert.equal(result.snapshot?.tables[0].menu_viewed_at,null,'atividade do menu some assim que o garçom é chamado');
 assert.equal(result.snapshot?.tables[1].menu_viewed_at,instant,'outra mesa não é afetada');
 assert.equal(result.snapshot?.pendingRequests.length,1);
 assert.equal(result.newRequest,true,'alerta real de garçom continua normal');
 assert.equal(applyRestaurantEvent(result.snapshot!,{eventId:'evt_complete',restaurantId:'rst_a',type:'sync.required',version:16,
  payload:{requestId:'req_w',tableId:'tbl_a'}}).kind,'sync','conclusão exige consultar D1 sem ressuscitar indicador');
});
test('P3.1: clique só é capturado no link do cardápio já existente e não substitui solicitações',()=>{
 const client=readFileSync(new URL('../../../apps/web/src/cliente/Cliente.tsx',import.meta.url),'utf8');
 const api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
 const rest=readFileSync(new URL('../../../apps/web/src/restaurante/Restaurante.tsx',import.meta.url),'utf8');
 assert.match(client,/if\(action==='MENU'\)return restaurant.menuUrl\?<a key=\{action\} className="menu-link client-action client-action-light"/);
 assert.match(client,/target="_blank" rel="noopener noreferrer"\s+onClick=/);
 assert.match(client,/post\(`\/public\/tags\/\$\{encodeURIComponent\(publicTagId\)\}\/menu-view`,\{\}\)/);
 assert.match(api,/matched=p\.match\(\/\^\\\/api\\\/v1\\\/public\\\/tags\\\/\(\[A-Za-z0-9_-\]\{20,100\}\)\\\/menu-view\$\/\)/);
 assert.match(api,/await clientAuth\(req,db,matched\[1\]\)/);
 assert.match(api,/await throttle\(db,'menu-view',client\.id,8,60_000\)/);
 assert.match(api,/event_type|menu\.viewed/);
 assert.match(rest,/menuViewActive\(t\.menu_viewed_at,t\.occupancy_id,t\.status,t\.pending_count,clockMs\+serverOffsetMs\.current\)/);
 assert.match(rest,/t\.pending_count\?'Chamado pendente':menuViewActive\(/);
 assert.match(rest,/Visualizando cardápio/);
});
test('P3.2: encerrar conta exige confirmação e fecha pendências registrando CLOSED sem perder ATTENDED',()=>{
 const api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
 const rest=readFileSync(new URL('../../../apps/web/src/restaurante/Restaurante.tsx',import.meta.url),'utf8');
 assert.match(rest,/item\?\.type==='BILL'&&!await askConfirm\(/);
 assert.match(rest,/conta libera a mesa, encerra os outros chamados pendentes e invalida os acessos NFC anteriores/);
 assert.match(rest,/Conta atendida\. Mesa liberada e demais pendências encerradas/);
 assert.match(api,/INSERT INTO request_events\(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref\)/);
 assert.match(api,/status='CLOSED'[\s\S]*?closed_at=\? AND close_reason='BILL_COMPLETED'/);
 assert.match(api,/if\(bill&&!financialMode\)/);
 assert.match(api,/return json\(\{status:'ATTENDED',tableReleased:bill&&!financialMode\}\)/);
 assert.match(rest,/A mesa permanece ocupada até o fechamento financeiro/);
 assert.match(api,/closeTableStatements\(db,auth\.restaurant_id,matched\[1\],'TABLE_MANUALLY_RELEASED',auth\.id,at\)/);
});
