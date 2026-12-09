/** P3 persistence: D1 batch is atomic. Recheck tenant, origin, authorization,
 * occupancy, entitlement, configuration, catalog version/price and seats inside
 * the same write batch. No request data is trusted as price or actor identity.
 */
import type {Database,Prepared} from '../platform';
import {digest,randomId} from '../crypto';
import {prepareOrderRound,roundFingerprint,normalizeRound,type RoundInput} from '../domain/verticeOrders';
import {createInitialPrintJobs} from './verticePrint';
import {currentKitchen,DEFAULT_KITCHEN,routeProduct} from './verticeKitchenConfig';
import type {MenuAvailability} from '../verticeCatalog';
import type {StaffPrincipal} from '../verticeStaffRoutes';
import {staffWriteGuard} from '../auth/staffWriteGuard';

export type OrderActor=
 |{origin:'WAITER';restaurantId:string;staffId:string;sessionId:string;deviceId:string;counterPrincipal?:StaffPrincipal}
 |{origin:'NFC';restaurantId:string;clientSessionId:string;tagId:string};
type ContextRow={
 table_session_id:string;table_id:string;restaurant_id:string;seat_count:number;check_id:string|null;
 check_revision:number;check_closed_at:string|null;menu_enabled:number;orders_enabled:number;staff_enabled:number;kds_enabled:number;
 order_mode:'WAITER'|'NFC'|'BOTH'|null;nfc_needs_approval:number|null;
};
type Existing={id:string;check_id:string;origin:string;actor_ref:string;fingerprint:string;result_revision:number;total_cents:number;table_session_id:string};
type ProductRow={id:string;restaurant_id:string;name:string;price_cents:number;availability:MenuAvailability;revision:number;visible:number;option_groups_json:string;offer_json:string};
type EventFactory=(db:Database,rid:string,type:string,payload:unknown,at:string,predicate:string,params:unknown[])=>Prepared[];
export async function orderContext(db:Database,rid:string,tableId:string,counter=false){
 return db.prepare(`SELECT ts.id AS table_session_id,t.id AS table_id,ts.restaurant_id,
 COALESCE(s.seat_count,4) AS seat_count,c.id AS check_id,COALESCE(c.revision,0) AS check_revision,c.closed_at AS check_closed_at,
 COALESCE(v.menu_enabled,0) AS menu_enabled,COALESCE(v.orders_enabled,0) AS orders_enabled,
 COALESCE(v.staff_enabled,0) AS staff_enabled,COALESCE(v.kds_enabled,0) AS kds_enabled,o.order_mode,o.nfc_needs_approval
 FROM table_sessions ts JOIN tables t ON t.restaurant_id=ts.restaurant_id AND t.id=ts.table_id
 JOIN restaurants r ON r.id=ts.restaurant_id
 LEFT JOIN vertice_table_seat_settings s ON s.restaurant_id=t.restaurant_id AND s.table_id=t.id
 LEFT JOIN vertice_checks c ON c.restaurant_id=ts.restaurant_id AND c.table_session_id=ts.id
 LEFT JOIN vertice_restaurant_modules v ON v.restaurant_id=ts.restaurant_id
 LEFT JOIN vertice_order_settings o ON o.restaurant_id=ts.restaurant_id
 WHERE ts.restaurant_id=? AND t.id=? AND ts.closed_at IS NULL AND t.status='ACTIVE' AND r.status='ACTIVE' AND t.service_kind=?
 AND (t.service_kind='TABLE' OR (v.billing_enabled=1 AND v.kds_enabled=1 AND EXISTS(SELECT 1 FROM vertice_counter_config x WHERE x.restaurant_id=ts.restaurant_id AND x.enabled=1)))`)
 .bind(rid,tableId,counter?'COUNTER':'TABLE').first<ContextRow>();
}
function actorGuard(actor:OrderActor,at:string):{sql:string;args:unknown[]}{
 if(actor.origin==='WAITER'&&actor.counterPrincipal){const g=staffWriteGuard(actor.counterPrincipal,'REGISTER_PAYMENT',at),v=staffWriteGuard(actor.counterPrincipal,'VIEW_BILL',at);return {sql:`t.service_kind='COUNTER' AND v.billing_enabled=1 AND v.kds_enabled=1 AND EXISTS(SELECT 1 FROM vertice_counter_config x WHERE x.restaurant_id=ts.restaurant_id AND x.enabled=1) AND (${g.sql}) AND (${v.sql})`,args:[...g.args,...v.args]};}
 if(actor.origin==='WAITER')return {sql:`t.service_kind='TABLE' AND v.staff_enabled=1 AND EXISTS(
 SELECT 1 FROM vertice_staff_sessions ss
 JOIN vertice_staff_members m ON m.restaurant_id=ss.restaurant_id AND m.id=ss.staff_id
 JOIN vertice_staff_devices d ON d.restaurant_id=ss.restaurant_id AND d.id=ss.device_id
 WHERE ss.restaurant_id=ts.restaurant_id AND ss.id=? AND ss.staff_id=? AND ss.device_id=?
 AND ss.revoked_at IS NULL AND ss.expires_at>? AND m.status='ACTIVE' AND d.status='AUTHORIZED'
 AND COALESCE((SELECT allowed FROM vertice_staff_overrides ov WHERE ov.restaurant_id=m.restaurant_id AND ov.staff_id=m.id AND ov.permission='CREATE_ORDER'),
 (SELECT allowed FROM vertice_role_grants g WHERE g.restaurant_id=m.restaurant_id AND g.role=m.role AND g.permission='CREATE_ORDER'),
 CASE WHEN m.role IN ('WAITER','MANAGER') THEN 1 ELSE 0 END)=1)`,args:[actor.sessionId,actor.staffId,actor.deviceId,at]};
 return {sql:`t.service_kind='TABLE' AND EXISTS(SELECT 1 FROM client_sessions cs JOIN nfc_tags n ON n.restaurant_id=cs.restaurant_id AND n.id=cs.nfc_tag_id AND n.table_id=t.id
 WHERE cs.restaurant_id=ts.restaurant_id AND cs.id=? AND cs.table_session_id=ts.id AND n.id=?
 AND cs.revoked_at IS NULL AND cs.access_epoch=t.access_epoch AND cs.tag_access_epoch=n.access_epoch
 AND n.status='ACTIVE' AND n.retired_at IS NULL)`,args:[actor.clientSessionId,actor.tagId]};
}
const fail=(error:string)=>({ok:false as const,error});
export async function submitOrderRound(db:Database,actor:OrderActor,tableId:string,expectedOccupancyId:string,raw:unknown,at:string,newEvent:EventFactory){
 const rid=actor.restaurantId,origin=actor.origin,input=normalizeRound(raw);
 if(!input)return fail('ROUND_INVALID');
 const counter=actor.origin==='WAITER'&&!!actor.counterPrincipal;
 if(counter&&input.items.some(i=>i.seatNumber!==null))return fail('SEAT_INVALID');
 const ctx=await orderContext(db,rid,tableId,counter);
 if(!ctx||ctx.check_closed_at)return fail('OCCUPANCY_CLOSED');
 if(ctx.table_session_id!==expectedOccupancyId)return fail('OCCUPANCY_CHANGED');
 if(!ctx.menu_enabled||!ctx.orders_enabled||!ctx.order_mode||(origin==='WAITER'&&!ctx.staff_enabled))return fail('ORDERS_UNAVAILABLE');
 const occupancy=ctx.table_session_id,actorRef=origin==='WAITER'?actor.staffId:await digest('vertice-order-guest:'+actor.clientSessionId);
 const fingerprint=await digest(roundFingerprint(origin,occupancy,input));
 const auth=actorGuard(actor,at);
 // Even replay requires a still-authorized principal and active occupancy.
 const guardOk=await db.prepare(`SELECT 1 AS ok FROM table_sessions ts
 JOIN tables t ON t.restaurant_id=ts.restaurant_id AND t.id=ts.table_id
 JOIN restaurants r ON r.id=ts.restaurant_id
 JOIN vertice_restaurant_modules v ON v.restaurant_id=ts.restaurant_id
 WHERE ts.restaurant_id=? AND ts.id=? AND t.id=? AND ts.closed_at IS NULL AND t.status='ACTIVE' AND r.status='ACTIVE'
 AND v.orders_enabled=1 AND v.menu_enabled=1 AND (${auth.sql})`).bind(rid,occupancy,tableId,...auth.args).first();
 if(!guardOk)return fail('ORDER_NOT_AUTHORIZED');
 async function replay(){
  const existing=await db.prepare(`SELECT r.id,r.check_id,r.origin,r.actor_ref,r.fingerprint,r.result_revision,r.total_cents,c.table_session_id
  FROM vertice_check_rounds r JOIN vertice_checks c ON c.restaurant_id=r.restaurant_id AND c.id=r.check_id
  JOIN table_sessions ts ON ts.restaurant_id=c.restaurant_id AND ts.id=c.table_session_id
  JOIN tables t ON t.restaurant_id=ts.restaurant_id AND t.id=ts.table_id
  JOIN restaurants tenant ON tenant.id=ts.restaurant_id
  JOIN vertice_restaurant_modules v ON v.restaurant_id=ts.restaurant_id
  WHERE r.restaurant_id=? AND r.idempotency_key=? AND ts.id=? AND t.id=? AND ts.closed_at IS NULL AND c.closed_at IS NULL
   AND t.status='ACTIVE' AND tenant.status='ACTIVE' AND v.menu_enabled=1 AND v.orders_enabled=1 AND (${auth.sql})`).bind(rid,input!.idempotencyKey,occupancy,tableId,...auth.args).first<Existing>();
  if(!existing){const used=await db.prepare('SELECT 1 AS used FROM vertice_check_rounds WHERE restaurant_id=? AND idempotency_key=?').bind(rid,input!.idempotencyKey).first();return used?fail('IDEMPOTENCY_CONFLICT'):null;}
  if(existing.fingerprint!==fingerprint||existing.origin!==origin||existing.actor_ref!==actorRef||existing.table_session_id!==occupancy)return fail('IDEMPOTENCY_CONFLICT');
  return {ok:true as const,reused:true,roundId:existing.id,checkId:existing.check_id,revision:existing.result_revision,totalCents:existing.total_cents};
 }
 const prior=await replay();if(prior)return prior;
 const products=await db.prepare(`SELECT p.id,p.restaurant_id,p.name,p.price_cents,p.availability,p.revision,c.visible,p.option_groups_json,p.offer_json
 FROM vertice_menu_products p JOIN vertice_menu_categories c ON c.restaurant_id=p.restaurant_id AND c.id=p.category_id
 WHERE p.restaurant_id=? AND p.id IN (SELECT value FROM json_each(?))`)
 .bind(rid,JSON.stringify(input.items.map(i=>i.productId))).all<ProductRow>();
 const catalog=new Map(products.results.map(p=>[p.id,{id:p.id,restaurantId:p.restaurant_id,name:p.name,price_cents:p.price_cents,
 availability:p.availability,revision:p.revision,categoryVisible:p.visible===1,stationId:null,optionGroupsJson:p.option_groups_json,offerJson:p.offer_json}]));
 const prepared=prepareOrderRound(input,{restaurantId:rid,origin,mode:counter?'WAITER':ctx.order_mode,ordersEnabled:true,authorized:true,
 occupancyActive:true,seatCount:ctx.seat_count,currentVersion:ctx.check_revision,nfcNeedsApproval:ctx.nfc_needs_approval===1,catalog,at});
 if(!prepared.ok)return prepared;
 const kitchen=ctx.kds_enabled===1?await currentKitchen(db,rid):{revision:0,config:DEFAULT_KITCHEN};
 const itemsJson=JSON.stringify(prepared.items.map(i=>({...i,...routeProduct(kitchen.config,i.productId),id:randomId('voi_'),kdsConfigRevision:kitchen.revision})));
 const checkId=randomId('vck_'),roundId=randomId('vrd_'),next=input.expectedVersion+1;
 // The same complete guard runs for check creation and round insertion. A batch
 // cannot leave an empty check when a stale price, setting or permission rejects a round.
 const eligible=`FROM table_sessions ts JOIN tables t ON t.restaurant_id=ts.restaurant_id AND t.id=ts.table_id
 JOIN restaurants r ON r.id=ts.restaurant_id
 JOIN vertice_restaurant_modules v ON v.restaurant_id=ts.restaurant_id
 JOIN vertice_order_settings o ON o.restaurant_id=ts.restaurant_id
 LEFT JOIN vertice_table_seat_settings s ON s.restaurant_id=t.restaurant_id AND s.table_id=t.id
 WHERE ts.restaurant_id=? AND ts.id=? AND t.id=? AND ts.closed_at IS NULL AND t.status='ACTIVE' AND r.status='ACTIVE'
 AND v.menu_enabled=1 AND v.orders_enabled=1 AND v.kds_enabled=?
 AND (v.kds_enabled=0 OR COALESCE((SELECT MAX(revision) FROM vertice_kds_configs WHERE restaurant_id=ts.restaurant_id),0)=?) AND (t.service_kind='COUNTER' OR o.order_mode IN ('BOTH',?))
 AND (CASE WHEN ?='NFC' AND o.nfc_needs_approval=1 THEN 'AWAITING_APPROVAL' ELSE 'RECEIVED' END)=?
 AND (${auth.sql})
 AND NOT EXISTS(SELECT 1 FROM vertice_check_rounds x WHERE x.restaurant_id=ts.restaurant_id AND x.idempotency_key=?)
 AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE
 (json_extract(j.value,'$.seatNumber') IS NOT NULL AND json_extract(j.value,'$.seatNumber')>COALESCE(s.seat_count,4))
 OR NOT EXISTS(SELECT 1 FROM vertice_menu_products p JOIN vertice_menu_categories c ON c.restaurant_id=p.restaurant_id AND c.id=p.category_id
 WHERE p.restaurant_id=ts.restaurant_id AND p.id=json_extract(j.value,'$.productId')
 AND p.revision=json_extract(j.value,'$.productRevision') AND p.name=json_extract(j.value,'$.name')
 AND p.price_cents=json_extract(j.value,'$.regularUnitPriceCents') AND p.offer_json=json_extract(j.value,'$.offerJson') AND p.option_groups_json=json_extract(j.value,'$.optionGroupsJson') AND p.availability='AVAILABLE' AND c.visible=1))`;
 const eligibleArgs=[rid,occupancy,tableId,ctx.kds_enabled,kitchen.revision,origin,origin,prepared.state,...auth.args,input.idempotencyKey,itemsJson];
 const existsRound='EXISTS(SELECT 1 FROM vertice_check_rounds r WHERE r.restaurant_id=? AND r.id=?)';
 const rs=await db.batch([
  db.prepare(`INSERT INTO vertice_checks(id,restaurant_id,table_session_id,opened_at)
  SELECT ?,ts.restaurant_id,ts.id,? ${eligible} AND ?=0
  ON CONFLICT(restaurant_id,table_session_id) DO NOTHING`).bind(checkId,at,...eligibleArgs,input.expectedVersion),
  db.prepare(`INSERT INTO vertice_check_rounds(id,restaurant_id,check_id,origin,actor_ref,idempotency_key,fingerprint,result_revision,item_count,total_cents,created_at)
  SELECT ?,c.restaurant_id,c.id,?,?,?,?,?,?,?,? FROM vertice_checks c
  WHERE c.restaurant_id=? AND c.table_session_id=? AND c.closed_at IS NULL AND c.revision=?
  AND EXISTS(SELECT 1 ${eligible})`)
  .bind(roundId,origin,actorRef,input.idempotencyKey,fingerprint,next,prepared.items.length,prepared.totalCents,at,rid,occupancy,input.expectedVersion,...eligibleArgs),
  db.prepare(`INSERT INTO vertice_order_items(id,restaurant_id,round_id,current_check_id,product_id,product_revision,product_name,unit_price_cents,quantity,origin,seat_number,note,state,created_at,kds_config_revision,station_id,station_name,production_flow_json,option_snapshot_json,base_unit_price_cents,offer_ref,regular_unit_price_cents)
  SELECT json_extract(j.value,'$.id'),r.restaurant_id,r.id,r.check_id,json_extract(j.value,'$.productId'),json_extract(j.value,'$.productRevision'),
   json_extract(j.value,'$.name'),json_extract(j.value,'$.unitPriceCents'),json_extract(j.value,'$.quantity'),r.origin,
   json_extract(j.value,'$.seatNumber'),json_extract(j.value,'$.note'),?,?,json_extract(j.value,'$.kdsConfigRevision'),json_extract(j.value,'$.stationId'),json_extract(j.value,'$.stationName'),json_extract(j.value,'$.productionFlow'),json_extract(j.value,'$.optionSnapshot'),json_extract(j.value,'$.baseUnitPriceCents'),json_extract(j.value,'$.offerRef'),json_extract(j.value,'$.regularUnitPriceCents')
  FROM vertice_check_rounds r JOIN json_each(?) j WHERE r.restaurant_id=? AND r.id=?`)
  .bind(prepared.state,at,itemsJson,rid,roundId),
  db.prepare(`UPDATE vertice_checks SET revision=? WHERE restaurant_id=? AND table_session_id=? AND revision=? AND ${existsRound}`)
  .bind(next,rid,occupancy,input.expectedVersion,rid,roundId),
  createInitialPrintJobs(db,rid,roundId,at,existsRound,[rid,roundId]),
  ...newEvent(db,rid,'sync.required',{reason:'VERTICE_ROUND_ADDED',tableId},at,existsRound,[rid,roundId])
 ]);
 if(Number(rs[1]?.meta?.changes??0)!==1)return (await replay())??fail('CHECK_VERSION_CONFLICT');
 const round=await db.prepare('SELECT check_id FROM vertice_check_rounds WHERE restaurant_id=? AND id=?').bind(rid,roundId).first<{check_id:string}>();
 if(!round)throw Error('VERTICE_ROUND_PERSISTENCE_INVARIANT');
 return {ok:true as const,reused:false,roundId,checkId:round.check_id,revision:next,totalCents:prepared.totalCents};
}
