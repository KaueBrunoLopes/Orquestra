/** Eventos do painel: mudança pontual somente com versões consecutivas e payload completo.
 * Em qualquer dúvida, o servidor D1 continua sendo a fonte da verdade. */
export type Table = {id:string;label:string;status:string;occupancy_id:string|null;opened_at:string|null;menu_viewed_at?:string|null;pending_count:number;customerNames?:string[]};
import {routingFromPayload,type CallRouting} from '../shared/calls.ts';
export type Pending = {id:string;table_id:string;table_label:string;type:'BILL'|'WAITER'|'QUICK';created_at:string;itemId?:string;itemLabel?:string;customerNames?:string[]}&Partial<CallRouting>;
export function pendingPriority(type:Pending['type']):number{return type==='BILL'?0:type==='WAITER'?1:2;}
export type Dashboard = {restaurant:string;logoUrl?:string|null;primaryColor?:string;accentColor?:string;tables:Table[];pendingRequests:Pending[];serverTime:string;snapshotVersion:number;expiresAt:string};
export type StreamEvent = {eventId:string;restaurantId:string;type:string;version:number;payload:Record<string,unknown>};
export type EventResult = {kind:'ignored'|'delta'|'sync';snapshot?:Dashboard;newRequest?:boolean};

/** Reconciliacao de chamados que chegaram enquanto o WS caiu/aba dormiu.
 * Nao toca no primeiro carregamento nem em snapshots atrasados ou repetidos. */
export function hasNewPendingRequests(previous:Dashboard|null,next:Dashboard):boolean{
 if(!previous||next.snapshotVersion<=previous.snapshotVersion)return false;
 const known=new Set(previous.pendingRequests.map(request=>request.id));
 return next.pendingRequests.some(request=>!known.has(request.id));
}

export function parseStreamEvent(raw:unknown):StreamEvent|null {
 if(!raw||typeof raw!=='object')return null;
 const e=raw as Record<string,unknown>;
 if(typeof e.eventId!=='string'||typeof e.restaurantId!=='string'||typeof e.type!=='string'||!Number.isSafeInteger(e.version)||typeof e.payload!=='object'||!e.payload||Array.isArray(e.payload))return null;
 return e as StreamEvent;
}
export function applyRestaurantEvent(current:Dashboard|null,event:StreamEvent):EventResult {
 if(!current)return {kind:'sync'};
 if(event.version<=current.snapshotVersion)return {kind:'ignored'};
 if(event.version!==current.snapshotVersion+1)return {kind:'sync'};
 const p=event.payload;
 if(event.type==='table.occupied'){
  if(typeof p.tableId!=='string'||typeof p.occupancyId!=='string'||typeof p.openedAt!=='string')return {kind:'sync'};
  const table=current.tables.find(t=>t.id===p.tableId);
  if(!table||table.occupancy_id&&table.occupancy_id!==p.occupancyId)return {kind:'sync'};
  return {kind:'delta',snapshot:{...current,snapshotVersion:event.version,tables:current.tables.map(t=>t.id===p.tableId?{...t,occupancy_id:p.occupancyId as string,opened_at:p.openedAt as string,menu_viewed_at:null}:t)}};
 }
 if(event.type==='menu.viewed'){
  if(typeof p.tableId!=='string'||typeof p.occupancyId!=='string'||typeof p.viewedAt!=='string'||!Number.isFinite(Date.parse(p.viewedAt)))return {kind:'sync'};
  const table=current.tables.find(t=>t.id===p.tableId);
  if(!table||table.occupancy_id!==p.occupancyId)return {kind:'sync'};
  return {kind:'delta',snapshot:{...current,snapshotVersion:event.version,tables:current.tables.map(t=>
   t.id===p.tableId?{...t,menu_viewed_at:p.viewedAt as string}:t)}};
 }
 if(event.type==='request.created'){
  if(typeof p.requestId!=='string'||typeof p.tableId!=='string'||typeof p.tableLabel!=='string'||typeof p.createdAt!=='string'||(p.type!=='BILL'&&p.type!=='WAITER'&&p.type!=='QUICK'))return {kind:'sync'};
  if(p.type==='QUICK'&&(typeof p.itemId!=='string'||typeof p.itemLabel!=='string'))return {kind:'sync'};
  const table=current.tables.find(t=>t.id===p.tableId);
  if(!table||!table.occupancy_id)return {kind:'sync'};
  if(current.pendingRequests.some(r=>r.id===p.requestId))return {kind:'delta',snapshot:{...current,snapshotVersion:event.version}};
  const item:Pending={id:p.requestId,table_id:p.tableId,table_label:p.tableLabel,type:p.type,created_at:p.createdAt,
   customerNames:[],...routingFromPayload(p.type,p),...(p.type==='QUICK'?{itemId:p.itemId as string,itemLabel:p.itemLabel as string}:{})};
  const pending=[...current.pendingRequests,item].sort((a,b)=>pendingPriority(a.type)-pendingPriority(b.type)||a.created_at.localeCompare(b.created_at)).slice(0,250);
  return {kind:'delta',newRequest:true,snapshot:{...current,snapshotVersion:event.version,pendingRequests:pending,tables:current.tables.map(t=>t.id===p.tableId?{...t,pending_count:t.pending_count+1,menu_viewed_at:null}:t)}};
 }
 // Conclusão/liberação/bloqueio podem alterar diversas linhas: sincronizar com D1.
 return {kind:'sync'};
}

/** Tráfego de segurança: 5 min conectado, 60 s durante falha; somente com a aba visível. */
export function shouldRefreshSnapshot(connected:boolean,visible:boolean,elapsedMs:number):boolean {
 return visible && elapsedMs >= (connected?300_000:60_000);
}
