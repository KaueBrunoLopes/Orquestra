import {publicMenuPricing} from '../domain/verticeMenuOffers';
import type {Database,Prepared} from '../platform';
import {csrfAllowed,sessionCsrfToken,equalCsrfToken} from '../auth/requestSecurity';
import {verticeStaffAuth,staffMay,STAFF_SESSION_COOKIE,type StaffHelpers} from '../verticeStaffRoutes';
import {transferOrder,transferSnapshot} from '../domain/verticeTransfers';
import {applyOrderAction,readActionQueue} from '../domain/verticeOrderActions';
import {orderContext,submitOrderRound,type OrderActor} from '../domain/verticeOrderRepository';
type Helpers=StaffHelpers&{
 clientAuth:(req:Request,db:Database,publicTagId?:string)=>Promise<Record<string,any>>;
 newEvent:(db:Database,rid:string,type:string,payload:unknown,at:string,predicate?:string,params?:unknown[])=>Prepared[];
 notify:(rid:string)=>void;
};
const staffPath=/^\/api\/v1\/vertice\/orders\/tables\/(tbl_[A-Za-z0-9_-]{1,80})\/(context|rounds|consumption)$/;
const publicPath=/^\/api\/v1\/public\/tags\/([A-Za-z0-9_-]{20,100})\/vertice\/orders\/(context|rounds|status)$/;
export async function handleVerticeOrderRoute(req:Request,url:URL,db:Database,h:Helpers):Promise<Response|null>{
 if(url.pathname==='/api/v1/vertice/orders/transfers'){
  const p=await verticeStaffAuth(req,db,h);
  if(!staffMay(p,'TRANSFER_ITEMS'))h.fail(403,'ORDER_NOT_AUTHORIZED');
  const flags=await h.one(db,'SELECT menu_enabled,orders_enabled FROM vertice_restaurant_modules WHERE restaurant_id=?',p.restaurantId);
  if(!flags||flags.menu_enabled!==1||flags.orders_enabled!==1)h.fail(404,'ORDERS_UNAVAILABLE');
  if(req.method==='GET')return h.json(await transferSnapshot(db,p.restaurantId));
  if(req.method!=='POST')h.fail(405,'METHOD_NOT_ALLOWED');
  const result=await transferOrder(db,p,await h.readBody(req),h.now(),h.newEvent);
  if(!result.ok)h.fail(result.error==='TRANSFER_INVALID'?422:409,result.error);
  if(!result.reused)h.notify(p.restaurantId);
  return h.json(result,result.reused?200:201);
 }
 const queue=url.pathname==='/api/v1/vertice/orders/actions/queue';
 const approval=url.pathname.match(/^\/api\/v1\/vertice\/orders\/rounds\/(vrd_[a-f0-9-]{16,64})\/approve$/);
 const cancellation=url.pathname.match(/^\/api\/v1\/vertice\/orders\/items\/(voi_[a-f0-9-]{16,64})\/cancel$/);
 if(queue||approval||cancellation){
  const p=await verticeStaffAuth(req,db,h),rid=p.restaurantId;
  const canApprove=staffMay(p,'APPROVE_NFC'),canCancel=staffMay(p,'CANCEL_PREPARATION');
  if((queue&&!canApprove&&!canCancel)||(approval&&!canApprove)||(cancellation&&!canCancel))h.fail(403,'ORDER_NOT_AUTHORIZED');
  const flags=await h.one(db,'SELECT menu_enabled,orders_enabled,staff_enabled FROM vertice_restaurant_modules WHERE restaurant_id=?',rid);
  if(!flags||flags.menu_enabled!==1||flags.orders_enabled!==1||flags.staff_enabled!==1)h.fail(404,'ORDERS_UNAVAILABLE');
  if(queue){
   if(req.method!=='GET')h.fail(405,'METHOD_NOT_ALLOWED');
   return h.json(await readActionQueue(db,rid,canApprove,canCancel));
  }
  if(req.method!=='POST')h.fail(405,'METHOD_NOT_ALLOWED');
  const result=await applyOrderAction(db,p,approval?'APPROVE':'CANCEL',(approval??cancellation)![1],await h.readBody(req),h.now(),h.newEvent);
  if(!result.ok)h.fail(result.error==='ORDER_ACTION_INVALID'?422:409,result.error);
  if(!result.reused)h.notify(rid);
  return h.json(result,result.reused?200:201);
 }
 const settings=url.pathname==='/api/v1/vertice/orders/settings';
 const bootstrap=url.pathname==='/api/v1/vertice/orders/bootstrap';
 if(settings||bootstrap){
  const principal=await verticeStaffAuth(req,db,h),rid=principal.restaurantId;
  if(!staffMay(principal,settings?'CONFIGURE_OPERATION':'CREATE_ORDER'))h.fail(403,'ORDER_NOT_AUTHORIZED');
  const modules=await h.one(db,'SELECT menu_enabled,orders_enabled,staff_enabled FROM vertice_restaurant_modules WHERE restaurant_id=?',rid);
  if(!modules||modules.menu_enabled!==1||modules.orders_enabled!==1||modules.staff_enabled!==1)h.fail(404,'ORDERS_UNAVAILABLE');
  const current=await h.one(db,'SELECT order_mode,nfc_needs_approval,revision FROM vertice_order_settings WHERE restaurant_id=?',rid);
  if(bootstrap){
   if(req.method!=='GET')h.fail(405,'METHOD_NOT_ALLOWED');
   if(!current)h.fail(404,'ORDERS_UNAVAILABLE');
   if(current.order_mode==='NFC')h.fail(403,'ORDER_ORIGIN_DISABLED');
   const [tables,products,allTables]=await Promise.all([
    h.all(db,`SELECT t.id,t.label FROM tables t JOIN table_sessions s ON s.restaurant_id=t.restaurant_id AND s.table_id=t.id
     WHERE t.restaurant_id=? AND t.service_kind='TABLE' AND t.status='ACTIVE' AND s.closed_at IS NULL ORDER BY t.label,t.id`,rid),
    h.all(db,`SELECT p.id,p.name,p.price_cents AS priceCents,p.revision,p.availability,c.id AS categoryId,c.name AS categoryName,p.option_groups_json,p.offer_json FROM vertice_menu_products p
     JOIN vertice_menu_categories c ON c.restaurant_id=p.restaurant_id AND c.id=p.category_id
     WHERE p.restaurant_id=? AND c.visible=1 AND p.availability='AVAILABLE' ORDER BY c.position,p.position,p.id LIMIT 750`,rid),
    h.all(db,`SELECT t.id,t.label,t.status,CASE WHEN s.id IS NOT NULL THEN 1 ELSE 0 END AS occupied,
     COALESCE(sc.seat_count,4) AS seatCount,
     COALESCE((SELECT SUM(i.unit_price_cents*i.quantity) FROM vertice_order_items i WHERE i.restaurant_id=t.restaurant_id AND i.current_check_id=c.id AND i.state NOT IN ('CANCELLED','AWAITING_APPROVAL')),0) AS grossCents
     FROM tables t LEFT JOIN table_sessions s ON s.restaurant_id=t.restaurant_id AND s.table_id=t.id AND s.closed_at IS NULL
     LEFT JOIN vertice_checks c ON c.restaurant_id=s.restaurant_id AND c.table_session_id=s.id AND c.closed_at IS NULL
     LEFT JOIN vertice_table_seat_settings sc ON sc.restaurant_id=t.restaurant_id AND sc.table_id=t.id
     WHERE t.restaurant_id=? AND t.service_kind='TABLE' AND t.deleted_at IS NULL ORDER BY t.label,t.id`,rid)
   ]);
   const pricedAt=h.now();
   return h.json({tables,products:products.map(({option_groups_json,offer_json,...p})=>({...p,...publicMenuPricing(p.priceCents,offer_json,pricedAt),...(option_groups_json!=='[]'?{optionGroups:JSON.parse(option_groups_json)}:{})})),allTables});
  }
  const csrfToken=await sessionCsrfToken('staff-session',h.cookies(req)[STAFF_SESSION_COOKIE],h.digest);
  if(req.method==='GET')return h.json({orderMode:current?.order_mode??null,nfcNeedsApproval:current?current.nfc_needs_approval===1:null,revision:current?.revision??0,csrfToken});
  if(req.method!=='PATCH')h.fail(405,'METHOD_NOT_ALLOWED');
  const body=await h.readBody(req);
  if(!['WAITER','NFC','BOTH'].includes(body.orderMode)||typeof body.nfcNeedsApproval!=='boolean'||
     !Number.isSafeInteger(body.revision)||body.revision<0||Object.keys(body).some(k=>!['orderMode','nfcNeedsApproval','revision'].includes(k)))h.fail(422,'ORDER_SETTINGS_INVALID');
  const nonce=crypto.randomUUID(),at=h.now(),next=body.revision+1;
  const predicate='EXISTS(SELECT 1 FROM vertice_order_settings WHERE restaurant_id=? AND mutation_id=?)';
  const changed=await db.batch([
   db.prepare(`INSERT INTO vertice_order_settings(restaurant_id,order_mode,nfc_needs_approval,revision,updated_at,mutation_id)
    SELECT ?,?,?,?,?,? WHERE (?=0 OR EXISTS(SELECT 1 FROM vertice_order_settings WHERE restaurant_id=? AND revision=?))
    AND EXISTS(SELECT 1 FROM vertice_staff_sessions s
      JOIN vertice_staff_members m ON m.restaurant_id=s.restaurant_id AND m.id=s.staff_id
      JOIN vertice_staff_devices d ON d.restaurant_id=s.restaurant_id AND d.id=s.device_id
      JOIN restaurants r ON r.id=s.restaurant_id JOIN vertice_restaurant_modules v ON v.restaurant_id=r.id
      WHERE s.id=? AND s.restaurant_id=? AND s.staff_id=? AND s.device_id=? AND s.revoked_at IS NULL AND s.expires_at>?
      AND m.status='ACTIVE' AND m.role='MANAGER' AND d.status='AUTHORIZED' AND r.status='ACTIVE'
      AND v.menu_enabled=1 AND v.orders_enabled=1 AND v.staff_enabled=1
      AND COALESCE((SELECT allowed FROM vertice_staff_overrides WHERE restaurant_id=m.restaurant_id AND staff_id=m.id AND permission='CONFIGURE_OPERATION'),
       (SELECT allowed FROM vertice_role_grants WHERE restaurant_id=m.restaurant_id AND role=m.role AND permission='CONFIGURE_OPERATION'),1)=1)
    ON CONFLICT(restaurant_id) DO UPDATE SET order_mode=excluded.order_mode,nfc_needs_approval=excluded.nfc_needs_approval,
    revision=excluded.revision,updated_at=excluded.updated_at,mutation_id=excluded.mutation_id WHERE vertice_order_settings.revision=?`)
   .bind(rid,body.orderMode,body.nfcNeedsApproval?1:0,next,at,nonce,body.revision,rid,body.revision,principal.sessionId,rid,principal.staffId,principal.deviceId,at,body.revision),
   db.prepare(`INSERT INTO vertice_staff_audit(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at)
    SELECT ?,?,'STAFF',?,'ORDER_SETTINGS_CHANGED','STAFF',?,? WHERE ${predicate}`)
   .bind('vsa_'+crypto.randomUUID(),rid,principal.staffId,principal.staffId,at,rid,nonce),
   ...h.newEvent(db,rid,'sync.required',{reason:'VERTICE_ORDER_SETTINGS_CHANGED'},at,predicate,[rid,nonce])
  ]);
  if(Number(changed[0]?.meta?.changes??0)!==1)h.fail(409,'ORDER_SETTINGS_CONFLICT');
  h.notify(rid);
  return h.json({orderMode:body.orderMode,nfcNeedsApproval:body.nfcNeedsApproval,revision:next,csrfToken});
 }
 const staff=url.pathname.match(staffPath),guest=url.pathname.match(publicPath);
 if(!staff&&!guest)return null;
 const action=(staff??guest)![2];
 if(((action==='context'||action==='consumption'||action==='status')&&req.method!=='GET')||(action==='rounds'&&req.method!=='POST'))h.fail(405,'METHOD_NOT_ALLOWED');
 let actor:OrderActor,tableId:string,csrfScope:'staff-session'|'client-order',token:string;
 if(staff){
  const p=await verticeStaffAuth(req,db,h);
  if(!staffMay(p,'CREATE_ORDER'))h.fail(403,'ORDER_NOT_AUTHORIZED');
  actor={origin:'WAITER',restaurantId:p.restaurantId,staffId:p.staffId,sessionId:p.sessionId,deviceId:p.deviceId};
  tableId=staff[1];csrfScope='staff-session';token=h.cookies(req)[STAFF_SESSION_COOKIE];
 }else{
  const p=await h.clientAuth(req,db,guest![1]);
  if(!p.nfc_tag_id)h.fail(401,'CLIENT_SESSION_REQUIRED');
  actor={origin:'NFC',restaurantId:p.restaurant_id,clientSessionId:p.id,tagId:p.nfc_tag_id};
  tableId=p.table_id;csrfScope='client-order';token=h.cookies(req).tooru_client;
  if(!await csrfAllowed(req,csrfScope,token,h.digest))h.fail(403,'CSRF_FAILED');
 }
 const current=await orderContext(db,actor.restaurantId,tableId);
 if(!current||current.check_closed_at)h.fail(409,'OCCUPANCY_CLOSED');
 if(!current.menu_enabled||!current.orders_enabled||!current.order_mode||
   (actor.origin==='WAITER'&&!current.staff_enabled))h.fail(404,'ORDERS_UNAVAILABLE');

 if(action==='status'){
  if(actor.origin!=='NFC')h.fail(403,'ORDER_NOT_AUTHORIZED');
  await h.throttle(db,'vertice-order-status',JSON.stringify([actor.restaurantId,actor.clientSessionId]),30,60_000);
  const actorRef=await h.digest('vertice-order-guest:'+actor.clientSessionId);
  const rows=await h.all(db,`SELECT r.id AS roundId,r.created_at AS createdAt,i.id,i.product_name AS name,i.quantity,i.state,
   i.option_snapshot_json AS optionsJson,i.note,i.unit_price_cents*i.quantity AS lineValueCents
   FROM vertice_check_rounds r JOIN vertice_checks c ON c.restaurant_id=r.restaurant_id AND c.id=r.check_id
   JOIN vertice_order_items i ON i.restaurant_id=r.restaurant_id AND i.round_id=r.id AND i.current_check_id=c.id
   JOIN table_sessions ts ON ts.restaurant_id=c.restaurant_id AND ts.id=c.table_session_id
   JOIN tables t ON t.restaurant_id=ts.restaurant_id AND t.id=ts.table_id
   JOIN restaurants tenant ON tenant.id=ts.restaurant_id
   JOIN vertice_restaurant_modules v ON v.restaurant_id=tenant.id
   WHERE r.restaurant_id=? AND ts.id=? AND ts.closed_at IS NULL AND c.closed_at IS NULL AND r.origin='NFC' AND r.actor_ref=?
   AND t.status='ACTIVE' AND tenant.status='ACTIVE' AND v.menu_enabled=1 AND v.orders_enabled=1
   AND EXISTS(SELECT 1 FROM client_sessions cs JOIN nfc_tags n ON n.restaurant_id=cs.restaurant_id AND n.id=cs.nfc_tag_id AND n.table_id=t.id
    WHERE cs.restaurant_id=ts.restaurant_id AND cs.table_session_id=ts.id AND cs.id=? AND n.id=?
    AND cs.revoked_at IS NULL AND cs.access_epoch=t.access_epoch AND cs.tag_access_epoch=n.access_epoch
    AND n.status='ACTIVE' AND n.retired_at IS NULL)
   ORDER BY r.created_at DESC,r.id,i.created_at,i.id LIMIT 201`,actor.restaurantId,current.table_session_id,actorRef,actor.clientSessionId,actor.tagId);
  return h.json({items:rows.slice(0,200).map(({optionsJson,...row})=>({...row,options:optionsJson?JSON.parse(optionsJson).map((o:{groupName:string;optionName:string})=>o.groupName+': '+o.optionName):[]})),truncated:rows.length>200});
 }

 // Consulta apenas da equipe autorizada; valor bruto dos itens ativos, não saldo financeiro.
 if(action==='consumption'){
  if(actor.origin!=='WAITER')h.fail(403,'ORDER_NOT_AUTHORIZED');
  const [items,groups]=await Promise.all([
   h.all(db,`SELECT i.id,(i.product_name || COALESCE(' · '||(SELECT group_concat(json_extract(o.value,'$.groupName')||': '||json_extract(o.value,'$.optionName'),', ') FROM json_each(i.option_snapshot_json) o),'')) AS name,i.quantity,i.seat_number AS seatNumber,i.state,
    i.unit_price_cents*i.quantity AS grossCents FROM vertice_order_items i
    JOIN vertice_checks c ON c.restaurant_id=i.restaurant_id AND c.id=i.current_check_id
    JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id
    WHERE i.restaurant_id=? AND s.id=? AND s.closed_at IS NULL AND c.closed_at IS NULL
    ORDER BY i.created_at,i.id LIMIT 501`,actor.restaurantId,current.table_session_id),
   h.all(db,`SELECT i.seat_number AS seatNumber,SUM(i.unit_price_cents*i.quantity) AS grossCents,SUM(i.quantity) AS quantity
    FROM vertice_order_items i JOIN vertice_checks c ON c.restaurant_id=i.restaurant_id AND c.id=i.current_check_id
    JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id
    WHERE i.restaurant_id=? AND s.id=? AND s.closed_at IS NULL AND c.closed_at IS NULL
    AND i.state NOT IN ('CANCELLED','AWAITING_APPROVAL') GROUP BY i.seat_number`,actor.restaurantId,current.table_session_id)
  ]);
  return h.json({seatCount:current.seat_count,groups,items:items.slice(0,500),truncated:items.length>500});
 }
 const occupancyRef=await h.digest('vertice-order-occupancy:v1:'+JSON.stringify([csrfScope,token,actor.restaurantId,tableId,current.table_session_id]));
 if(action==='context'){
  if(current.order_mode!=='BOTH'&&current.order_mode!==actor.origin)h.fail(403,'ORDER_ORIGIN_DISABLED');
  // NFC receives no other customer's items, price totals or identity.
  return h.json({expectedVersion:current.check_revision,occupancyRef,
    ...(actor.origin==='WAITER'?{seatCount:current.seat_count}:{nfcNeedsApproval:current.nfc_needs_approval===1,kdsEnabled:current.kds_enabled===1}),
    csrfToken:await sessionCsrfToken(csrfScope,token,h.digest)});
 }
 // Cap by authenticated principal, not client-supplied tenant/IP.
 const limitKey=actor.origin==='WAITER'?actor.staffId:actor.clientSessionId;
 await h.throttle(db,'vertice-order-submit',actor.restaurantId+':'+limitKey,60,60_000);
 // Limite agregado reduz abuso com múltiplos cookies. Não comprova presença física.
 if(actor.origin==='NFC')await h.throttle(db,'vertice-order-table',JSON.stringify([actor.restaurantId,tableId]),180,60_000);
 const body=await h.readBody(req);
 if(!body||typeof body!=='object'||Array.isArray(body)||!equalCsrfToken(typeof body.occupancyRef==='string'?body.occupancyRef:null,occupancyRef))h.fail(409,'OCCUPANCY_CHANGED');
 const result=await submitOrderRound(db,actor,tableId,current.table_session_id,body,h.now(),h.newEvent);
 if(!result.ok){
  const status=result.error==='ROUND_INVALID'||result.error==='SEAT_INVALID'||result.error==='OPTION_SELECTION_INVALID'?422:
   result.error==='ORDER_NOT_AUTHORIZED'||result.error==='ORDER_ORIGIN_DISABLED'?403:
   result.error==='ORDERS_UNAVAILABLE'?404:409;
  h.fail(status,result.error);
 }
 if(!result.reused)h.notify(actor.restaurantId);
 const awaiting=actor.origin==='NFC'?await h.one(db,"SELECT 1 AS pending FROM vertice_order_items WHERE restaurant_id=? AND round_id=? AND state='AWAITING_APPROVAL' LIMIT 1",actor.restaurantId,result.roundId):null;
 return h.json({roundId:result.roundId,revision:result.revision,totalCents:result.totalCents,...(actor.origin==='NFC'?{awaitingApproval:!!awaiting}:{}),
  reused:result.reused,...(actor.origin==='WAITER'?{checkId:result.checkId}:{})},result.reused?200:201);
}
