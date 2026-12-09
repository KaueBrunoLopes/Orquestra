import type {Database,Prepared} from '../platform';
import {digest,randomId} from '../crypto';
import type {StaffPrincipal} from '../verticeStaffRoutes';
import {staffWriteGuard} from '../auth/staffWriteGuard';
type EventFactory=(db:Database,rid:string,type:string,payload:unknown,at:string,predicate:string,params:unknown[])=>Prepared[];
const active=`FROM vertice_order_items i JOIN vertice_checks c ON c.restaurant_id=i.restaurant_id AND c.id=i.current_check_id
 JOIN table_sessions ts ON ts.restaurant_id=c.restaurant_id AND ts.id=c.table_session_id
 JOIN tables t ON t.restaurant_id=ts.restaurant_id AND t.id=ts.table_id
 JOIN vertice_restaurant_modules v ON v.restaurant_id=c.restaurant_id
 WHERE c.closed_at IS NULL AND ts.closed_at IS NULL AND t.status='ACTIVE' AND v.kds_enabled=1 AND v.orders_enabled=1`;
export async function kitchenSnapshot(db:Database,rid:string,salon=false){
 const rows=await db.prepare(`SELECT i.id,i.round_id AS roundId,(i.product_name || COALESCE(' · '||(SELECT group_concat(json_extract(o.value,'$.groupName')||': '||json_extract(o.value,'$.optionName'),', ') FROM json_each(i.option_snapshot_json) o),'')) AS name,i.quantity,i.note,i.state,i.revision,i.station_id AS stationId,i.station_name AS stationName,
 i.production_flow_json AS flowJson,i.production_step AS step,t.id AS tableId,CASE WHEN t.service_kind='COUNTER' THEN ts.table_label_snapshot ELSE t.label END AS tableLabel,t.service_kind AS serviceKind,i.seat_number AS seatNumber,
 i.created_at AS createdAt,(SELECT delivery_evidence FROM vertice_delivery_evidence e WHERE e.restaurant_id=i.restaurant_id AND e.item_id=i.id) AS deliveryEvidence
 ${active} AND i.restaurant_id=? AND i.state ${salon?"='READY'":"IN ('RECEIVED','IN_PREPARATION','READY','CANCELLED')"}
 ORDER BY ${salon?'i.created_at DESC':"CASE WHEN i.state IN ('RECEIVED','IN_PREPARATION') THEN 0 WHEN i.state='CANCELLED' THEN 1 ELSE 2 END,i.created_at"},i.id LIMIT 501`).bind(rid).all<any>();
 return {items:rows.results.slice(0,500).map(({flowJson,...row})=>({...row,flow:JSON.parse(flowJson)})),truncated:rows.results.length>500};
}
const fail=(error:string)=>({ok:false as const,error});
export async function advanceKitchen(db:Database,p:StaffPrincipal,itemId:string,raw:unknown,at:string,newEvent:EventFactory){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return fail('KDS_INVALID');
 const x=raw as Record<string,unknown>;
 if(Object.keys(x).some(k=>!['expectedRevision','idempotencyKey'].includes(k))||
 !Number.isSafeInteger(x.expectedRevision)||Number(x.expectedRevision)<1||
 typeof x.idempotencyKey!=='string'||! /^[A-Za-z0-9_-]{16,80}$/.test(x.idempotencyKey))return fail('KDS_INVALID');
 const rid=p.restaurantId,key=x.idempotencyKey,rev=Number(x.expectedRevision),id=randomId('vkt_'),guard=staffWriteGuard(p,'UPDATE_KDS',at);
 const fingerprint=await digest(JSON.stringify([itemId,rev]));
 async function replay(){
  const row=await db.prepare('SELECT id,actor_staff_id,fingerprint,target_state,target_step,result_revision FROM vertice_kds_transitions WHERE restaurant_id=? AND idempotency_key=?').bind(rid,key).first<any>();
  if(!row)return null;
  if(row.actor_staff_id!==p.staffId||row.fingerprint!==fingerprint)return fail('IDEMPOTENCY_CONFLICT');
  return {ok:true as const,reused:true,transitionId:row.id,state:row.target_state,step:row.target_step,revision:row.result_revision};
 }
 const prior=await replay();if(prior)return prior;
 const current=await db.prepare(`SELECT i.production_step AS step,i.state,i.revision,i.production_flow_json AS flow ${active} AND i.restaurant_id=? AND i.id=?`).bind(rid,itemId).first<any>();
 if(!current||current.revision!==rev||!['RECEIVED','IN_PREPARATION'].includes(current.state))return fail('KDS_CONFLICT');
 const flow=JSON.parse(current.flow),next=flow[current.step+1];
 if(!next||!['IN_PREPARATION','READY'].includes(next.state)||flow[current.step]?.state!==current.state)return fail('KDS_CONFLICT');
 const event='EXISTS(SELECT 1 FROM vertice_kds_transitions WHERE restaurant_id=? AND id=?)';
 const rs=await db.batch([
  db.prepare(`INSERT INTO vertice_kds_transitions(id,restaurant_id,item_id,actor_staff_id,source_step,target_step,target_state,result_revision,idempotency_key,fingerprint,occurred_at)
   SELECT ?,i.restaurant_id,i.id,?,i.production_step,i.production_step+1,?,?,?, ?,? ${active}
   AND i.restaurant_id=? AND i.id=? AND i.revision=? AND i.production_step=? AND i.state=?
   AND json_extract(i.production_flow_json,'$['||(i.production_step+1)||'].state')=?
   AND ${guard.sql} AND NOT EXISTS(SELECT 1 FROM vertice_kds_transitions WHERE restaurant_id=i.restaurant_id AND idempotency_key=?)`)
   .bind(id,p.staffId,next.state,rev+1,key,fingerprint,at,rid,itemId,rev,current.step,current.state,next.state,...guard.args,key),
  db.prepare(`UPDATE vertice_order_items SET production_step=production_step+1,state=?,revision=revision+1
   WHERE restaurant_id=? AND id=? AND revision=? AND ${event}`).bind(next.state,rid,itemId,rev,rid,id),
  db.prepare(`INSERT INTO vertice_delivery_evidence(restaurant_id,item_id,transition_id,occurred_at)
   SELECT restaurant_id,item_id,id,occurred_at FROM vertice_kds_transitions WHERE restaurant_id=? AND id=? AND target_state='READY'`).bind(rid,id),
  db.prepare(`UPDATE vertice_checks SET revision=revision+1 WHERE restaurant_id=? AND id=(SELECT current_check_id FROM vertice_order_items WHERE restaurant_id=? AND id=?) AND ${event}`).bind(rid,rid,itemId,rid,id),
  ...newEvent(db,rid,'sync.required',{reason:next.state==='READY'?'VERTICE_ITEM_READY':'VERTICE_KDS_ADVANCED'},at,event,[rid,id])
 ]);
 if(Number(rs[0]?.meta?.changes??0)!==1)return (await replay())??fail('KDS_CONFLICT');
 return {ok:true as const,reused:false,transitionId:id,state:next.state,step:current.step+1,revision:rev+1};
}
