import type {Database,Prepared} from '../platform';
import {csrfAllowed,sessionCsrfToken} from '../auth/requestSecurity';
import {verticeStaffAuth,staffMay,STAFF_SESSION_COOKIE,type StaffHelpers} from '../verticeStaffRoutes';
import {orderContext,submitOrderRound,type OrderActor} from '../domain/verticeOrderRepository';
type Helpers=StaffHelpers&{
 clientAuth:(req:Request,db:Database,publicTagId?:string)=>Promise<Record<string,any>>;
 newEvent:(db:Database,rid:string,type:string,payload:unknown,at:string,predicate?:string,params?:unknown[])=>Prepared[];
 notify:(rid:string)=>void;
};
const staffPath=/^\/api\/v1\/vertice\/orders\/tables\/(tbl_[A-Za-z0-9_-]{1,80})\/(context|rounds)$/;
const publicPath=/^\/api\/v1\/public\/tags\/([A-Za-z0-9_-]{20,100})\/vertice\/orders\/(context|rounds)$/;
export async function handleVerticeOrderRoute(req:Request,url:URL,db:Database,h:Helpers):Promise<Response|null>{
 const staff=url.pathname.match(staffPath),guest=url.pathname.match(publicPath);
 if(!staff&&!guest)return null;
 const action=(staff??guest)![2];
 if((action==='context'&&req.method!=='GET')||(action==='rounds'&&req.method!=='POST'))h.fail(405,'METHOD_NOT_ALLOWED');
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
 if(action==='context'){
  if(current.order_mode!=='BOTH'&&current.order_mode!==actor.origin)h.fail(403,'ORDER_ORIGIN_DISABLED');
  // NFC receives no other customer's items, price totals or identity.
  return h.json({expectedVersion:current.check_revision,
    ...(actor.origin==='WAITER'?{seatCount:current.seat_count}:{}),
    csrfToken:await sessionCsrfToken(csrfScope,token,h.digest)});
 }
 // Cap by authenticated principal, not client-supplied tenant/IP.
 const limitKey=actor.origin==='WAITER'?actor.staffId:actor.clientSessionId;
 await h.throttle(db,'vertice-order-submit',actor.restaurantId+':'+limitKey,60,60_000);
 const result=await submitOrderRound(db,actor,tableId,await h.readBody(req),h.now(),h.newEvent);
 if(!result.ok){
  const status=result.error==='ROUND_INVALID'||result.error==='SEAT_INVALID'?422:
   result.error==='ORDER_NOT_AUTHORIZED'||result.error==='ORDER_ORIGIN_DISABLED'?403:
   result.error==='ORDERS_UNAVAILABLE'?404:409;
  h.fail(status,result.error);
 }
 if(!result.reused)h.notify(actor.restaurantId);
 return h.json({roundId:result.roundId,revision:result.revision,totalCents:result.totalCents,
  reused:result.reused,...(actor.origin==='WAITER'?{checkId:result.checkId}:{})},result.reused?200:201);
}
