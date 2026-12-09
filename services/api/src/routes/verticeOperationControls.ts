import type {Database,Prepared} from '../platform';
import {verticeStaffAuth,staffMay,type StaffHelpers} from '../verticeStaffRoutes';
import {staffWriteGuard} from '../auth/staffWriteGuard';
import {STAFF_ROLES,STAFF_PERMISSIONS,canStaffPerform,autoSeatLayout,type StaffRole,type Permission} from '../verticeStaffSeats';
import {isStaffRole,isPermission,normalizeLabel} from '../verticeStaffAuth';
type Helpers=StaffHelpers&{newEvent:(db:Database,rid:string,type:string,payload:unknown,at:string,predicate?:string,params?:unknown[])=>Prepared[];notify:(rid:string)=>void};
const base='/api/v1/vertice/operation/';
const revisionSql='COALESCE((SELECT MAX(revision) FROM vertice_permission_events WHERE restaurant_id=?),0)';
export async function handleVerticeOperationControls(req:Request,url:URL,db:Database,h:Helpers):Promise<Response|null>{
 if(!url.pathname.startsWith(base))return null;
 const route=url.pathname.slice(base.length),p=await verticeStaffAuth(req,db,h),rid=p.restaurantId;
 const permissions=route==='permissions',seats=route==='seats',seat=route.match(/^seats\/(tbl_[A-Za-z0-9_-]{1,80})$/);
 if(!permissions&&!seats&&!seat)h.fail(404,'NOT_FOUND');
 const permission=permissions?'MANAGE_STAFF':'CONFIGURE_OPERATION';
 if(!staffMay(p,permission))h.fail(403,'OPERATION_NOT_AUTHORIZED');
 if(permissions&&req.method==='GET'){
  const [grants,overrides,staff,rev]=await Promise.all([
   h.all(db,'SELECT role,permission,allowed FROM vertice_role_grants WHERE restaurant_id=?',rid),
   h.all(db,'SELECT staff_id AS staffId,permission,allowed FROM vertice_staff_overrides WHERE restaurant_id=?',rid),
   h.all(db,'SELECT id,display_name AS displayName,role,status FROM vertice_staff_members WHERE restaurant_id=? ORDER BY display_name,id LIMIT 200',rid),
   h.one(db,'SELECT '+revisionSql+' AS revision',rid)]);
  const defaults=Object.fromEntries(STAFF_ROLES.map(role=>[role,Object.fromEntries(STAFF_PERMISSIONS.map(perm=>[perm,canStaffPerform({role,active:true,deviceAuthorized:true,managerMfaVerified:true},perm)]))]));
  return h.json({roles:STAFF_ROLES,permissions:STAFF_PERMISSIONS,defaults,grants,overrides,staff,revision:rev?.revision??0});
 }
 if(seats&&req.method==='GET'){
  const tables=await h.all(db,`SELECT t.id,t.label,COALESCE(s.seat_count,4) AS seatCount,COALESCE(s.revision,0) AS revision
   FROM tables t LEFT JOIN vertice_table_seat_settings s ON s.restaurant_id=t.restaurant_id AND s.table_id=t.id
   WHERE t.restaurant_id=? AND t.service_kind='TABLE' AND t.status='ACTIVE' ORDER BY t.label,t.id`,rid);
  return h.json({tables:tables.map(t=>({...t,layout:autoSeatLayout(t.seatCount)}))});
 }
 if(req.method!=='PATCH'||seats)h.fail(405,'METHOD_NOT_ALLOWED');
 const raw=await h.readBody(req);
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||!Number.isSafeInteger(raw.revision)||raw.revision<0)h.fail(422,'OPERATION_INVALID');
 const at=h.now(),guard=staffWriteGuard(p,permission,at);
 if(permissions){
  const {role,staffId,allowed,permission:perm,revision}=raw;
  if(Object.keys(raw).some(k=>!['role','staffId','permission','allowed','revision'].includes(k))||
   !isPermission(perm)||!(allowed===null||typeof allowed==='boolean')||
   !((isStaffRole(role)&&staffId===undefined)||(role===undefined&&typeof staffId==='string'&&/^vst_[A-Za-z0-9_-]{1,80}$/.test(staffId))))h.fail(422,'OPERATION_INVALID');
  const member=staffId?await h.one(db,'SELECT role FROM vertice_staff_members WHERE restaurant_id=? AND id=?',rid,staffId):null;
  if(staffId&&!member)h.fail(404,'STAFF_NOT_FOUND');
  const targetRole=(role??member?.role) as StaffRole;
  if(allowed===true&&!canStaffPerform({role:targetRole,active:true,deviceAuthorized:true,managerMfaVerified:true,permissions:{[perm]:true}},perm))h.fail(422,'PERMISSION_FORBIDDEN');
  if(allowed===false&&targetRole==='WAITER'&&perm==='CANCEL_PREPARATION')h.fail(422,'PERMISSION_REQUIRED');
  // Prevent the acting manager from revoking their own only administrative authority.
  if(perm==='MANAGE_STAFF'&&(staffId===p.staffId||role===p.role)&&allowed!==true)h.fail(422,'MANAGER_SELF_LOCKOUT');
  const nonce='vpe_'+crypto.randomUUID(),table=staffId?'vertice_staff_overrides':'vertice_role_grants',column=staffId?'staff_id':'role',target=staffId??role;
  const event='EXISTS(SELECT 1 FROM vertice_permission_events WHERE restaurant_id=? AND id=?)';
  const old=await h.one(db,`SELECT allowed FROM ${table} WHERE restaurant_id=? AND ${column}=? AND permission=?`,rid,target,perm);
  const rs=await db.batch([
   db.prepare(`INSERT INTO vertice_permission_events(id,restaurant_id,actor_staff_id,target_role,target_staff_id,permission,previous_allowed,next_allowed,revision,occurred_at)
    SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${revisionSql}=? AND ${guard.sql}
    AND (? IS NULL OR EXISTS(SELECT 1 FROM vertice_staff_members WHERE restaurant_id=? AND id=? AND role=?))`)
    .bind(nonce,rid,p.staffId,role??null,staffId??null,perm,old?.allowed??null,allowed===null?null:Number(allowed),revision+1,at,rid,revision,...guard.args,staffId??null,rid,staffId??null,targetRole),
   allowed===null?db.prepare(`DELETE FROM ${table} WHERE restaurant_id=? AND ${column}=? AND permission=? AND ${event}`).bind(rid,target,perm,rid,nonce):
    db.prepare(`INSERT INTO ${table}(restaurant_id,${column},permission,allowed,updated_at) SELECT ?,?,?,?,? WHERE ${event}
      ON CONFLICT(restaurant_id,${column},permission) DO UPDATE SET allowed=excluded.allowed,updated_at=excluded.updated_at`).bind(rid,target,perm,Number(allowed),at,rid,nonce),
   ...h.newEvent(db,rid,'sync.required',{reason:'VERTICE_PERMISSION_CHANGED'},at,event,[rid,nonce])
  ]);
  if(Number(rs[0]?.meta?.changes??0)!==1)h.fail(409,'OPERATION_CONFLICT');
  h.notifyRevocation?.(rid);h.notify(rid);return h.json({revision:revision+1});
 }
 const tableId=seat![1],count=raw.seatCount,reason=normalizeLabel(raw.reason,2,160);
 if(Object.keys(raw).some(k=>!['seatCount','revision','reason'].includes(k))||!autoSeatLayout(count)||!reason)h.fail(422,'OPERATION_INVALID');
 const previous=await h.one(db,`SELECT t.id,COALESCE(s.seat_count,4) AS seatCount,COALESCE(s.revision,0) AS revision
 FROM tables t LEFT JOIN vertice_table_seat_settings s ON s.restaurant_id=t.restaurant_id AND s.table_id=t.id WHERE t.restaurant_id=? AND t.id=? AND t.service_kind='TABLE' AND t.status='ACTIVE'`,rid,tableId);
 if(!previous)h.fail(404,'TABLE_NOT_FOUND');
 if(previous.revision!==raw.revision)h.fail(409,'OPERATION_CONFLICT');
 const nonce='vse_'+crypto.randomUUID(),event='EXISTS(SELECT 1 FROM vertice_table_seat_events WHERE restaurant_id=? AND id=?)';
 const rs=await db.batch([
  db.prepare(`INSERT INTO vertice_table_seat_events(id,restaurant_id,table_id,actor_staff_id,previous_count,next_count,occurred_at,reason)
   SELECT ?,?,?,?,?,?,?,? WHERE ${guard.sql}
   AND EXISTS(SELECT 1 FROM tables WHERE restaurant_id=? AND id=? AND service_kind='TABLE' AND status='ACTIVE')
   AND COALESCE((SELECT revision FROM vertice_table_seat_settings WHERE restaurant_id=? AND table_id=?),0)=?
   AND NOT EXISTS(SELECT 1 FROM vertice_order_items i JOIN vertice_checks c ON c.restaurant_id=i.restaurant_id AND c.id=i.current_check_id
    JOIN table_sessions ts ON ts.restaurant_id=c.restaurant_id AND ts.id=c.table_session_id
    WHERE ts.restaurant_id=? AND ts.table_id=? AND ts.closed_at IS NULL AND c.closed_at IS NULL AND i.seat_number>?)`)
   .bind(nonce,rid,tableId,p.staffId,previous.seatCount,count,at,reason,...guard.args,rid,tableId,rid,tableId,raw.revision,rid,tableId,count),
  db.prepare(`INSERT INTO vertice_table_seat_settings(restaurant_id,table_id,seat_count,revision,updated_at) SELECT ?,?,?,?,? WHERE ${event}
   ON CONFLICT(restaurant_id,table_id) DO UPDATE SET seat_count=excluded.seat_count,revision=excluded.revision,updated_at=excluded.updated_at`)
   .bind(rid,tableId,count,raw.revision+1,at,rid,nonce),
  ...h.newEvent(db,rid,'sync.required',{reason:'VERTICE_SEATS_CHANGED',tableId},at,event,[rid,nonce])
 ]);
 if(Number(rs[0]?.meta?.changes??0)!==1)h.fail(409,'SEAT_COUNT_CONFLICT_OR_CONSUMPTION');
 h.notify(rid);return h.json({id:tableId,seatCount:count,revision:raw.revision+1,layout:autoSeatLayout(count)});
}
