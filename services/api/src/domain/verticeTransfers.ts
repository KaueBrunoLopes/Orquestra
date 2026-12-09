import type {Database,Prepared} from '../platform';
import {digest,randomId} from '../crypto';
import {staffWriteGuard} from '../auth/staffWriteGuard';
import type {StaffPrincipal} from '../verticeStaffRoutes';
type EventFactory=(db:Database,rid:string,type:string,payload:unknown,at:string,predicate:string,params:unknown[])=>Prepared[];
type Transfer={kind:'ITEM'|'SEAT'|'TABLE';sourceCheckId:string;destinationTableId:string;destinationOccupancyId:string|null;sourceRevision:number;destinationRevision:number;sourceSeat:number|null;destinationSeat:number|null;itemId:string|null;idempotencyKey:string;reason:string};
const validId=(v:unknown,prefix:string)=>typeof v==='string'&&v.startsWith(prefix)&&/^[A-Za-z0-9_-]{1,100}$/.test(v);
const seat=(v:unknown)=>v===null||Number.isSafeInteger(v)&&Number(v)>=1&&Number(v)<=60;
function normalize(raw:unknown):Transfer|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const x=raw as Record<string,unknown>;
 if(Object.keys(x).some(k=>!['kind','sourceCheckId','destinationTableId','destinationOccupancyId','sourceRevision','destinationRevision','sourceSeat','destinationSeat','itemId','idempotencyKey','reason'].includes(k)))return null;
 if(!['ITEM','SEAT','TABLE'].includes(String(x.kind))||!validId(x.sourceCheckId,'vck_')||!validId(x.destinationTableId,'tbl_')||
 !(x.kind==='TABLE'?x.destinationOccupancyId===null:validId(x.destinationOccupancyId,'occ_'))||
 !Number.isSafeInteger(x.sourceRevision)||Number(x.sourceRevision)<0||!Number.isSafeInteger(x.destinationRevision)||Number(x.destinationRevision)<0||
 !seat(x.sourceSeat)||!seat(x.destinationSeat)||!(x.itemId===null||validId(x.itemId,'voi_'))||
 typeof x.idempotencyKey!=='string'||! /^[A-Za-z0-9_-]{16,80}$/.test(x.idempotencyKey)||
 typeof x.reason!=='string'||x.reason.trim().length<2||x.reason.trim().length>160||/[\u0000-\u001f\u007f<>]/.test(x.reason))return null;
 if((x.kind==='ITEM')!==(x.itemId!==null)||(x.kind==='SEAT')!==(x.sourceSeat!==null)||
 (x.kind==='SEAT'&&x.destinationSeat===null)||(x.kind==='TABLE'&&(x.destinationSeat!==null||x.destinationRevision!==0)))return null;
 return {...x,reason:x.reason.trim()} as Transfer;
}
const fail=(error:string)=>({ok:false as const,error});
export async function transferOrder(db:Database,p:StaffPrincipal,raw:unknown,at:string,newEvent:EventFactory){
 const input=normalize(raw);if(!input)return fail('TRANSFER_INVALID');
 const rid=p.restaurantId,nonce=randomId('vtf_'),guard=staffWriteGuard(p,'TRANSFER_ITEMS',at);
 const fingerprint=await digest(JSON.stringify([input.kind,input.sourceCheckId,input.destinationTableId,input.destinationOccupancyId,input.sourceRevision,input.destinationRevision,input.sourceSeat,input.destinationSeat,input.itemId,input.reason]));
 async function replay(){
  const row=await db.prepare('SELECT id,actor_staff_id,fingerprint,source_revision,destination_revision FROM vertice_transfer_commands WHERE restaurant_id=? AND idempotency_key=?').bind(rid,input!.idempotencyKey).first<any>();
  if(!row)return null;
  if(row.actor_staff_id!==p.staffId||row.fingerprint!==fingerprint)return fail('IDEMPOTENCY_CONFLICT');
  return {ok:true as const,reused:true,transferId:row.id,sourceRevision:row.source_revision,destinationRevision:row.destination_revision};
 }
 const prior=await replay();if(prior)return prior;
 const whole=input.kind==='TABLE',same=input.kind!=='TABLE'&&input.sourceRevision===input.destinationRevision;
 // Source and destination are resolved from authenticated tenant, never from client identity.
 const source=await db.prepare(`SELECT c.id,c.revision,s.id AS occupancyId,s.table_id AS tableId FROM vertice_checks c
 JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id WHERE c.restaurant_id=? AND c.id=? AND c.closed_at IS NULL AND s.closed_at IS NULL`).bind(rid,input.sourceCheckId).first<any>();
 if(!source||source.revision!==input.sourceRevision)return fail('TRANSFER_CONFLICT');
 const sameTable=source.tableId===input.destinationTableId;
 if(whole&&sameTable||sameTable&&!same)return fail('TRANSFER_INVALID');
 const target=await db.prepare(`SELECT t.id,t.status,t.deleted_at,s.id AS occupancyId,c.id AS checkId,COALESCE(c.revision,0) AS revision,c.closed_at AS checkClosed
 FROM tables t LEFT JOIN table_sessions s ON s.restaurant_id=t.restaurant_id AND s.table_id=t.id AND s.closed_at IS NULL
 LEFT JOIN vertice_checks c ON c.restaurant_id=s.restaurant_id AND c.table_session_id=s.id
 WHERE t.restaurant_id=? AND t.id=? AND t.service_kind='TABLE'`).bind(rid,input.destinationTableId).first<any>();
 if(!target||target.status!=='ACTIVE'||target.deleted_at||target.checkClosed||
 (whole?!!target.occupancyId:target.occupancyId!==input.destinationOccupancyId||target.revision!==input.destinationRevision))return fail('TRANSFER_CONFLICT');
 if(sameTable&&input.kind==='SEAT'&&input.sourceSeat===input.destinationSeat)return fail('TRANSFER_INVALID');
 const destinationOccupancy=whole?source.occupancyId:target.occupancyId;
 const destinationCheck=whole?source.id:target.checkId??randomId('vck_');
 if(!whole){
  const locked=await db.prepare(`SELECT 1 AS locked FROM vertice_financial_effects WHERE restaurant_id=? AND check_id IN (?,?) AND item_id IS NULL GROUP BY check_id,seat_number HAVING SUM(signed_cents)<>0 LIMIT 1`).bind(rid,source.id,destinationCheck).first();
  if(locked)return fail('VERTICE_FINANCIAL_RECONCILIATION');
 }
 const sourceNext=input.sourceRevision+1,destNext=whole||sameTable?sourceNext:input.destinationRevision+1;
 const matches=input.kind==='ITEM'?'i.id=?':input.kind==='SEAT'?'i.seat_number=?':'1=1';
 const matchArgs=input.kind==='ITEM'?[input.itemId]:input.kind==='SEAT'?[input.sourceSeat]:[];
 const exists='EXISTS(SELECT 1 FROM vertice_transfer_commands x WHERE x.restaurant_id=? AND x.id=?)';
 const rs=await db.batch([
  db.prepare(`INSERT INTO vertice_transfer_commands(id,restaurant_id,actor_staff_id,kind,source_check_id,source_occupancy_id,destination_occupancy_id,source_table_id,destination_table_id,source_seat,destination_seat,item_id,reason,idempotency_key,fingerprint,source_revision,destination_revision,occurred_at)
   SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? FROM vertice_checks c
   JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id
   JOIN tables t ON t.restaurant_id=s.restaurant_id AND t.id=s.table_id
   JOIN tables dst ON dst.restaurant_id=t.restaurant_id AND dst.id=?
   JOIN vertice_restaurant_modules v ON v.restaurant_id=c.restaurant_id
   LEFT JOIN vertice_table_seat_settings ds ON ds.restaurant_id=dst.restaurant_id AND ds.table_id=dst.id
   WHERE c.restaurant_id=? AND c.id=? AND c.revision=? AND c.closed_at IS NULL AND s.closed_at IS NULL AND s.id=? AND s.table_id=?
   AND t.service_kind='TABLE' AND dst.service_kind='TABLE' AND t.status='ACTIVE' AND t.deleted_at IS NULL AND dst.status='ACTIVE' AND dst.deleted_at IS NULL
   AND v.orders_enabled=1 AND v.menu_enabled=1 AND ${guard.sql}
   AND NOT EXISTS(SELECT 1 FROM vertice_transfer_commands WHERE restaurant_id=c.restaurant_id AND idempotency_key=?)
   AND ${whole?`NOT EXISTS(SELECT 1 FROM table_sessions d WHERE d.restaurant_id=c.restaurant_id AND d.table_id=dst.id AND d.closed_at IS NULL)
      AND NOT EXISTS(SELECT 1 FROM vertice_order_items i WHERE i.restaurant_id=c.restaurant_id AND i.current_check_id=c.id AND i.seat_number>COALESCE(ds.seat_count,4))`:
    `EXISTS(SELECT 1 FROM table_sessions d LEFT JOIN vertice_checks dc ON dc.restaurant_id=d.restaurant_id AND dc.table_session_id=d.id
      WHERE d.restaurant_id=c.restaurant_id AND d.table_id=dst.id AND d.id=? AND d.closed_at IS NULL AND dc.closed_at IS NULL AND COALESCE(dc.revision,0)=?)
     AND (? IS NULL OR ?<=COALESCE(ds.seat_count,4))
     AND EXISTS(SELECT 1 FROM vertice_order_items i WHERE i.restaurant_id=c.restaurant_id AND i.current_check_id=c.id AND ${matches})
     AND NOT EXISTS(SELECT 1 FROM vertice_order_items i WHERE i.restaurant_id=c.restaurant_id AND i.current_check_id=c.id AND ${matches}
       AND (i.state='AWAITING_APPROVAL' OR (i.origin='NFC' AND ? IS NOT NULL) OR (c.id=? AND i.seat_number IS ?)))`}`)
  .bind(nonce,rid,p.staffId,input.kind,source.id,source.occupancyId,destinationOccupancy,source.tableId,input.destinationTableId,input.sourceSeat,input.destinationSeat,input.itemId,input.reason,input.idempotencyKey,fingerprint,sourceNext,destNext,at,
   input.destinationTableId,rid,source.id,input.sourceRevision,source.occupancyId,source.tableId,...guard.args,input.idempotencyKey,
   ...(whole?[]:[destinationOccupancy,input.destinationRevision,input.destinationSeat,input.destinationSeat,...matchArgs,...matchArgs,input.destinationSeat,destinationCheck,input.destinationSeat])),
  ...(!whole&&!target.checkId?[db.prepare(`INSERT INTO vertice_checks(id,restaurant_id,table_session_id,opened_at) SELECT ?,?,?,? WHERE ${exists}`).bind(destinationCheck,rid,destinationOccupancy,at,rid,nonce)]:[]),
  db.prepare(`INSERT INTO vertice_transfer_lines(restaurant_id,command_id,item_id,source_check_id,destination_check_id,source_seat,destination_seat)
   SELECT i.restaurant_id,?,i.id,i.current_check_id,?,i.seat_number,${whole?'i.seat_number':'?'}
   FROM vertice_order_items i WHERE i.restaurant_id=? AND i.current_check_id=? AND ${matches} AND ${exists}`)
   .bind(nonce,destinationCheck,...(whole?[]:[input.destinationSeat]),rid,source.id,...matchArgs,rid,nonce),
  ...(whole?[
   db.prepare(`UPDATE client_sessions SET revoked_at=? WHERE restaurant_id=? AND table_session_id=? AND revoked_at IS NULL AND ${exists}`).bind(at,rid,source.occupancyId,rid,nonce),
   db.prepare(`UPDATE table_sessions SET table_id=? WHERE restaurant_id=? AND id=? AND table_id=? AND closed_at IS NULL AND ${exists}`).bind(input.destinationTableId,rid,source.occupancyId,source.tableId,rid,nonce)
  ]:[
   db.prepare(`UPDATE vertice_order_items SET current_check_id=?,seat_number=?,revision=revision+1 WHERE restaurant_id=? AND current_check_id=?
    AND EXISTS(SELECT 1 FROM vertice_transfer_lines l WHERE l.restaurant_id=? AND l.command_id=? AND l.item_id=vertice_order_items.id)`)
   .bind(destinationCheck,input.destinationSeat,rid,source.id,rid,nonce)
  ]),
  db.prepare(`UPDATE vertice_checks SET revision=revision+1 WHERE restaurant_id=? AND id IN (?,?) AND ${exists}`).bind(rid,source.id,destinationCheck,rid,nonce),
  ...newEvent(db,rid,'sync.required',{reason:'VERTICE_TRANSFER_COMPLETED',sourceTableId:source.tableId,destinationTableId:input.destinationTableId},at,exists,[rid,nonce])
 ]);
 if(Number(rs[0]?.meta?.changes??0)!==1)return (await replay())??fail('TRANSFER_CONFLICT');
 return {ok:true as const,reused:false,transferId:nonce,sourceRevision:sourceNext,destinationRevision:destNext};
}
export async function transferSnapshot(db:Database,rid:string){
 const tables=await db.prepare(`SELECT t.id,t.label,COALESCE(sc.seat_count,4) AS seatCount,s.id AS occupancyId,c.id AS checkId,COALESCE(c.revision,0) AS revision,
 EXISTS(SELECT 1 FROM vertice_financial_effects e WHERE e.restaurant_id=c.restaurant_id AND e.check_id=c.id AND e.item_id IS NULL GROUP BY e.seat_number HAVING SUM(e.signed_cents)<>0) AS financialLocked
 FROM tables t LEFT JOIN table_sessions s ON s.restaurant_id=t.restaurant_id AND s.table_id=t.id AND s.closed_at IS NULL
 LEFT JOIN vertice_checks c ON c.restaurant_id=s.restaurant_id AND c.table_session_id=s.id AND c.closed_at IS NULL
 LEFT JOIN vertice_table_seat_settings sc ON sc.restaurant_id=t.restaurant_id AND sc.table_id=t.id
 WHERE t.restaurant_id=? AND t.service_kind='TABLE' AND t.status='ACTIVE' AND t.deleted_at IS NULL ORDER BY t.label,t.id`).bind(rid).all();
 const items=await db.prepare(`SELECT i.id,i.current_check_id AS checkId,(i.product_name || COALESCE(' · '||(SELECT group_concat(json_extract(o.value,'$.groupName')||': '||json_extract(o.value,'$.optionName'),', ') FROM json_each(i.option_snapshot_json) o),'')) AS name,i.quantity,i.seat_number AS seatNumber,i.origin,i.state
 FROM vertice_order_items i JOIN vertice_checks c ON c.restaurant_id=i.restaurant_id AND c.id=i.current_check_id
 JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id
 WHERE i.restaurant_id=? AND c.closed_at IS NULL AND s.closed_at IS NULL AND EXISTS(SELECT 1 FROM tables t WHERE t.restaurant_id=s.restaurant_id AND t.id=s.table_id AND t.service_kind='TABLE') ORDER BY i.created_at,i.id LIMIT 750`).bind(rid).all();
 return {tables:tables.results,items:items.results};
}
