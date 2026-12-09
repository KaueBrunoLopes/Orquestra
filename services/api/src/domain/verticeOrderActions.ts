import type {Database,Prepared} from '../platform';
import {createInitialPrintJobs} from './verticePrint';
import {digest,randomId} from '../crypto';
import type {StaffPrincipal} from '../verticeStaffRoutes';

type Action='APPROVE'|'CANCEL';
type EventFactory=(db:Database,rid:string,type:string,payload:unknown,at:string,predicate:string,params:unknown[])=>Prepared[];
type ActionInput={idempotencyKey:string;expectedRevision:number;reason:string};
const fail=(error:string)=>({ok:false as const,error});
function normalize(action:Action,raw:unknown):ActionInput|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const r=raw as Record<string,unknown>;
 if(Object.keys(r).some(k=>!['idempotencyKey','expectedRevision','reason'].includes(k))||
    typeof r.idempotencyKey!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(r.idempotencyKey)||
    !Number.isSafeInteger(r.expectedRevision)||Number(r.expectedRevision)<1)return null;
 const reason=typeof r.reason==='string'?r.reason.trim():'';
 if(reason.length>160||/[\u0000-\u001f\u007f<>]/.test(reason)||(action==='CANCEL'&&reason.length<2))return null;
 return {idempotencyKey:r.idempotencyKey,expectedRevision:Number(r.expectedRevision),reason};
}
function permissionGuard(action:Action,p:StaffPrincipal,at:string){
 const permission=action==='APPROVE'?'APPROVE_NFC':'CANCEL_PREPARATION';
 // Mirrors canStaffPerform: waiter cancellation cannot be denied by override.
 const defaultAllowed="CASE WHEN m.role IN ('WAITER','MANAGER') THEN 1 ELSE 0 END";
 return {sql:`EXISTS(SELECT 1 FROM vertice_staff_sessions s
 JOIN vertice_staff_members m ON m.restaurant_id=s.restaurant_id AND m.id=s.staff_id
 JOIN vertice_staff_devices d ON d.restaurant_id=s.restaurant_id AND d.id=s.device_id
 WHERE s.restaurant_id=c.restaurant_id AND s.id=? AND s.staff_id=? AND s.device_id=?
 AND s.revoked_at IS NULL AND s.expires_at>? AND m.status='ACTIVE' AND d.status='AUTHORIZED'
 AND (${action==='CANCEL'?"m.role='WAITER' OR ":''}COALESCE(
  (SELECT allowed FROM vertice_staff_overrides WHERE restaurant_id=m.restaurant_id AND staff_id=m.id AND permission=?),
  (SELECT allowed FROM vertice_role_grants WHERE restaurant_id=m.restaurant_id AND role=m.role AND permission=?),
  ${defaultAllowed})=1))`,args:[p.sessionId,p.staffId,p.deviceId,at,permission,permission]};
}
const checkJoin=`JOIN table_sessions ts ON ts.restaurant_id=c.restaurant_id AND ts.id=c.table_session_id
 JOIN tables t ON t.restaurant_id=ts.restaurant_id AND t.id=ts.table_id
 JOIN restaurants rest ON rest.id=c.restaurant_id
 JOIN vertice_restaurant_modules v ON v.restaurant_id=c.restaurant_id`;
const checkActive=`c.closed_at IS NULL AND ts.closed_at IS NULL AND t.status='ACTIVE' AND rest.status='ACTIVE'
 AND v.staff_enabled=1 AND v.orders_enabled=1 AND v.menu_enabled=1`;
type Existing={id:string;actor_staff_id:string;fingerprint:string;result_revision:number;to_state:string};
export async function applyOrderAction(db:Database,p:StaffPrincipal,action:Action,targetId:string,raw:unknown,at:string,newEvent:EventFactory){
 const input=normalize(action,raw);if(!input)return fail('ORDER_ACTION_INVALID');
 const rid=p.restaurantId,nonce=randomId('voe_');
 const fingerprint=await digest(JSON.stringify([action,targetId,input.expectedRevision,input.reason]));
 async function replay(){
  const e=await db.prepare('SELECT id,actor_staff_id,fingerprint,result_revision,to_state FROM vertice_order_events WHERE restaurant_id=? AND idempotency_key=?')
   .bind(rid,input!.idempotencyKey).first<Existing>();
  if(!e)return null;
  if(e.actor_staff_id!==p.staffId||e.fingerprint!==fingerprint)return fail('IDEMPOTENCY_CONFLICT');
  return {ok:true as const,reused:true,eventId:e.id,revision:e.result_revision,state:e.to_state};
 }
 const prior=await replay();if(prior)return prior;
 const guard=permissionGuard(action,p,at),next=input.expectedRevision+1;
 const insert=action==='APPROVE'
 ?db.prepare(`INSERT INTO vertice_order_events(id,restaurant_id,check_id,round_id,item_id,actor_staff_id,event_type,from_state,to_state,reason,idempotency_key,fingerprint,result_revision,occurred_at)
 SELECT ?,c.restaurant_id,c.id,r.id,NULL,?,'ROUND_APPROVED','AWAITING_APPROVAL','RECEIVED',?,?,?,?,?
 FROM vertice_check_rounds r JOIN vertice_checks c ON c.restaurant_id=r.restaurant_id AND c.id=r.check_id
 ${checkJoin}
 WHERE r.restaurant_id=? AND r.id=? AND r.origin='NFC' AND c.revision=? AND ${checkActive}
 AND ${guard.sql}
 AND EXISTS(SELECT 1 FROM vertice_order_items i WHERE i.restaurant_id=r.restaurant_id AND i.round_id=r.id AND i.state='AWAITING_APPROVAL')
 AND NOT EXISTS(SELECT 1 FROM vertice_order_items i WHERE i.restaurant_id=r.restaurant_id AND i.round_id=r.id
   AND (i.state NOT IN ('AWAITING_APPROVAL','CANCELLED') OR i.current_check_id<>r.check_id))
 AND NOT EXISTS(SELECT 1 FROM vertice_order_events e WHERE e.restaurant_id=r.restaurant_id AND e.idempotency_key=?)`)
 .bind(nonce,p.staffId,input.reason,input.idempotencyKey,fingerprint,next,at,rid,targetId,input.expectedRevision,...guard.args,input.idempotencyKey)
 :db.prepare(`INSERT INTO vertice_order_events(id,restaurant_id,check_id,round_id,item_id,actor_staff_id,event_type,from_state,to_state,reason,idempotency_key,fingerprint,result_revision,occurred_at)
 SELECT ?,c.restaurant_id,c.id,i.round_id,i.id,?,'ITEM_CANCELLED',i.state,'CANCELLED',?,?,?,?,?
 FROM vertice_order_items i JOIN vertice_checks c ON c.restaurant_id=i.restaurant_id AND c.id=i.current_check_id
 ${checkJoin}
 WHERE i.restaurant_id=? AND i.id=? AND i.revision=? AND i.state IN ('AWAITING_APPROVAL','RECEIVED','IN_PREPARATION')
 AND ${checkActive} AND ${guard.sql}
 AND NOT EXISTS(SELECT 1 FROM vertice_order_events e WHERE e.restaurant_id=i.restaurant_id AND e.idempotency_key=?)`)
 .bind(nonce,p.staffId,input.reason,input.idempotencyKey,fingerprint,next,at,rid,targetId,input.expectedRevision,...guard.args,input.idempotencyKey);
 const state=action==='APPROVE'?'RECEIVED':'CANCELLED';
 const update=action==='APPROVE'
  ?db.prepare(`UPDATE vertice_order_items SET state='RECEIVED',revision=revision+1 WHERE restaurant_id=? AND round_id=? AND state='AWAITING_APPROVAL'
   AND EXISTS(SELECT 1 FROM vertice_order_events e WHERE e.restaurant_id=? AND e.id=? AND e.round_id=vertice_order_items.round_id)`)
   .bind(rid,targetId,rid,nonce)
  :db.prepare(`UPDATE vertice_order_items SET state='CANCELLED',revision=revision+1 WHERE restaurant_id=? AND id=? AND revision=?
   AND EXISTS(SELECT 1 FROM vertice_order_events e WHERE e.restaurant_id=? AND e.id=? AND e.item_id=vertice_order_items.id)`)
   .bind(rid,targetId,input.expectedRevision,rid,nonce);
 const eventExists='EXISTS(SELECT 1 FROM vertice_order_events e WHERE e.restaurant_id=? AND e.id=?)';
 const results=await db.batch([
  insert,update,
  db.prepare(`UPDATE vertice_checks SET revision=revision+1 WHERE restaurant_id=? AND
   EXISTS(SELECT 1 FROM vertice_order_events e WHERE e.restaurant_id=? AND e.id=? AND e.check_id=vertice_checks.id)`).bind(rid,rid,nonce),
  ...(action==='APPROVE'?[createInitialPrintJobs(db,rid,targetId,at,eventExists,[rid,nonce])]:[]),
  ...newEvent(db,rid,'sync.required',{reason:action==='APPROVE'?'VERTICE_ROUND_APPROVED':'VERTICE_ITEM_CANCELLED'},at,eventExists,[rid,nonce])
 ]);
 if(Number(results[0]?.meta?.changes??0)!==1)return (await replay())??fail('ORDER_STATE_CONFLICT');
 return {ok:true as const,reused:false,eventId:nonce,revision:next,state};
}
export async function readActionQueue(db:Database,rid:string,approve:boolean,cancel:boolean){
 const [rounds,items]=await Promise.all([
  approve?db.prepare(`SELECT r.id,c.revision AS expectedRevision,t.label AS tableLabel,r.created_at AS createdAt
   FROM vertice_check_rounds r JOIN vertice_checks c ON c.restaurant_id=r.restaurant_id AND c.id=r.check_id
   ${checkJoin} WHERE r.restaurant_id=? AND r.origin='NFC' AND ${checkActive}
   AND EXISTS(SELECT 1 FROM vertice_order_items i WHERE i.restaurant_id=r.restaurant_id AND i.round_id=r.id AND i.state='AWAITING_APPROVAL')
   ORDER BY r.created_at,r.id LIMIT 20`).bind(rid).all<Record<string,any>>():Promise.resolve({results:[]}),
  cancel?db.prepare(`SELECT i.id,(i.product_name || COALESCE(' · '||(SELECT group_concat(json_extract(o.value,'$.groupName')||': '||json_extract(o.value,'$.optionName'),', ') FROM json_each(i.option_snapshot_json) o),'')) AS name,i.quantity,i.note,i.state,i.revision AS expectedRevision,t.label AS tableLabel,i.seat_number AS seatNumber
   FROM vertice_order_items i JOIN vertice_checks c ON c.restaurant_id=i.restaurant_id AND c.id=i.current_check_id
   ${checkJoin} WHERE i.restaurant_id=? AND ${checkActive} AND i.state IN ('AWAITING_APPROVAL','RECEIVED','IN_PREPARATION')
   ORDER BY i.created_at,i.id LIMIT 100`).bind(rid).all():Promise.resolve({results:[]})
 ]);
 const lines=rounds.results.length?await db.prepare(`SELECT round_id AS roundId,(product_name || COALESCE(' · '||(SELECT group_concat(json_extract(o.value,'$.groupName')||': '||json_extract(o.value,'$.optionName'),', ') FROM json_each(option_snapshot_json) o),'')) AS name,quantity,note
  FROM vertice_order_items WHERE restaurant_id=? AND state='AWAITING_APPROVAL' AND round_id IN (SELECT value FROM json_each(?))
  ORDER BY round_id,id`).bind(rid,JSON.stringify(rounds.results.map(r=>r.id))).all<Record<string,any>>():{results:[]};
 return {pendingRounds:rounds.results.map(r=>({...r,items:lines.results.filter(l=>l.roundId===r.id).map(({name,quantity,note})=>({name,quantity,note}))})),cancellableItems:items.results};
}
