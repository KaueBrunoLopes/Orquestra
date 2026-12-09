import type {Database,Env,Prepared} from '../platform';
import {staffMay,verticeStaffAuth,type StaffHelpers} from '../verticeStaffRoutes';
import {staffWriteGuard} from '../auth/staffWriteGuard';
import {staffPepperReady,isPinLocked,PIN_MAX_FAILURES,PIN_LOCK_MS,isStaffId} from '../verticeStaffAuth';
import {verifyStaffPin,validStaffPin} from '../verticeStaffSeats';
import {randomId} from '../crypto';
type Helpers=StaffHelpers&{newEvent:(db:Database,rid:string,type:string,payload:unknown,at:string,predicate:string,params:unknown[])=>Prepared[];notify:(rid:string)=>void};
const staffBase='/api/v1/vertice/manager-release',portalBase='/api/v1/restaurant/tables/manager-release';
const occRx=/^occ_[A-Za-z0-9_-]{1,100}$/;
const keyRx=/^[A-Za-z0-9_-]{16,80}$/;
const dummyHash='pbkdf2-sha256:100000:'+btoa(String.fromCharCode(...new Uint8Array(16))).replace(/=+$/,'')+':'+btoa(String.fromCharCode(...new Uint8Array(32))).replace(/=+$/,'');
export async function handleManagerRelease(req:Request,url:URL,db:Database,env:Env,h:Helpers):Promise<Response|null>{
 const path=url.pathname,staff=path===staffBase||path===staffBase+'/managers'||path===staffBase+'/history',portal=path===portalBase||path===portalBase+'/history';
 if(!staff&&!portal)return null;
 const p=staff?await verticeStaffAuth(req,db,h):null,a=portal?await h.restaurantAuth(req,db):null;
 const rid:string=p?.restaurantId??a!.restaurant_id,actor:string=p?.staffId??a!.id;
 if(p&&(!staffMay(p,'VIEW_BILL')||!staffMay(p,'REGISTER_PAYMENT')))return h.fail(403,'FINANCE_FORBIDDEN');
 if(path.endsWith('/history')){
  if(req.method!=='GET')return h.fail(405,'METHOD_NOT_ALLOWED');
  const cursor=url.searchParams.get('before')??'',parts=cursor.split('|'),time=parts[0],id=parts[1]??'';
  if(cursor&&(parts.length!==2||!Number.isFinite(Date.parse(time))||!/^vmr_[a-f0-9]{32}$/.test(id)))return h.fail(422,'FINANCE_INVALID');
  const rows=await db.prepare(`SELECT id,table_label AS tableLabel,check_id AS checkId,actor_type AS actorType,manager_name AS managerName,reason,released_at AS releasedAt,balance_cents AS balanceCents,paid_cents AS paidCents,adjustment_stale AS adjustmentStale,pending_items AS pendingItems
   FROM vertice_manager_releases WHERE restaurant_id=? AND (?='' OR released_at<? OR (released_at=? AND id<?)) ORDER BY released_at DESC,id DESC LIMIT 51`).bind(rid,cursor,time,time,id).all<any>();
  const records=rows.results.slice(0,50),last=records.at(-1);
  return h.json({records,nextCursor:rows.results.length>50&&last?last.releasedAt+'|'+last.id:null});
 }
 if(path.endsWith('/managers')){
  if(req.method!=='GET')return h.fail(405,'METHOD_NOT_ALLOWED');
  return h.json({managers:await h.all(db,"SELECT id,display_name AS name FROM vertice_staff_members WHERE restaurant_id=? AND role='MANAGER' AND status='ACTIVE' ORDER BY display_name,id LIMIT 200",rid)});
 }
 if(req.method!=='POST')return h.fail(405,'METHOD_NOT_ALLOWED');
 const x=await h.readBody(req),at=h.now();
 const allowed=staff?['occupancyId','managerId','pin','reason','idempotencyKey']:['occupancyIds','reason','confirmation','idempotencyKey'];
 if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).some(k=>!allowed.includes(k)))return h.fail(422,'MANAGER_RELEASE_INVALID');
 const reason=typeof x.reason==='string'?x.reason.trim():'',key=x.idempotencyKey;
 const ids:unknown[]=staff?[x.occupancyId]:x.occupancyIds;
 if(!Array.isArray(ids)||!ids.length||ids.length>1000||new Set(ids).size!==ids.length||ids.some(v=>typeof v!=='string'||!occRx.test(v))||reason.length<5||reason.length>200||/[\u0000-\u001f\u007f<>]/.test(reason)||typeof key!=='string'||!keyRx.test(key)||portal&&x.confirmation!=='RELEASE_WITHOUT_SETTLEMENT')return h.fail(422,'MANAGER_RELEASE_INVALID');
 const operationId=await h.digest(JSON.stringify([rid,actor,key])),list=JSON.stringify(ids);
 // Same key is read-only replay, scoped to original authenticated operator and exact occupancy set.
 const existing=await h.all(db,'SELECT table_session_id,reason,manager_id FROM vertice_manager_releases WHERE restaurant_id=? AND operation_id=?',rid,operationId);
 if(existing.length){
  if(existing.length!==ids.length||existing.some(r=>!ids.includes(r.table_session_id)||r.reason!==reason||r.manager_id!==(staff?x.managerId:null)))return h.fail(409,'IDEMPOTENCY_CONFLICT');
  return h.json({released:existing.length,reused:true});
 }
 let manager:{id:string;name:string;hash:string}|null=null;
 if(p){
  await h.throttle(db,'manager-release-device',rid+':'+p.deviceId,10,60_000);
  await h.throttle(db,'manager-release-tenant',rid,30,60_000);
  if(!staffPepperReady(env.STAFF_PIN_PEPPER))return h.fail(503,'STAFF_AUTH_NOT_CONFIGURED');
  if(!validStaffPin(x.pin))return h.fail(422,'INVALID_PIN');
  const member=isStaffId(x.managerId)?await h.one(db,"SELECT id,display_name,pin_hash,locked_until FROM vertice_staff_members WHERE restaurant_id=? AND id=? AND role='MANAGER' AND status='ACTIVE'",rid,x.managerId):null;
  if(!member){await verifyStaffPin(x.pin,env.STAFF_PIN_PEPPER,dummyHash);return h.fail(401,'INVALID_CREDENTIALS');}
  if(isPinLocked(member.locked_until,at))return h.fail(423,'STAFF_PIN_LOCKED');
  if(!await verifyStaffPin(x.pin,env.STAFF_PIN_PEPPER,member.pin_hash)){
   const until=new Date(Date.parse(at)+PIN_LOCK_MS).toISOString();
   await db.batch([
    db.prepare(`UPDATE vertice_staff_members SET locked_until=CASE WHEN failed_pin_attempts+1>=? THEN ? ELSE locked_until END,
      failed_pin_attempts=CASE WHEN failed_pin_attempts+1>=? THEN 0 ELSE failed_pin_attempts+1 END
      WHERE restaurant_id=? AND id=? AND pin_hash=? AND (locked_until IS NULL OR locked_until<=?)`).bind(PIN_MAX_FAILURES,until,PIN_MAX_FAILURES,rid,member.id,member.pin_hash,at),
    db.prepare(`INSERT INTO vertice_staff_audit(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at) VALUES(?,?,'DEVICE',?,'STAFF_PIN_FAILED','STAFF',?,?)`).bind(randomId('vsa_'),rid,p.deviceId,member.id,at)
   ]);
   return h.fail(401,'INVALID_CREDENTIALS');
  }
  manager={id:member.id,name:member.display_name,hash:member.pin_hash};
 }else await h.throttle(db,'portal-manager-release',rid+':'+actor,10,60_000);
 const pg=p?staffWriteGuard(p,'REGISTER_PAYMENT',at):null,vg=p?staffWriteGuard(p,'VIEW_BILL',at):null;
 const authGuard=p?`${pg!.sql} AND ${vg!.sql} AND EXISTS(SELECT 1 FROM vertice_staff_members m WHERE m.restaurant_id=? AND m.id=? AND m.status='ACTIVE' AND m.role='MANAGER' AND m.pin_hash=? AND (m.locked_until IS NULL OR m.locked_until<=?))`:
  "EXISTS(SELECT 1 FROM auth_sessions a JOIN restaurants r ON r.id=a.restaurant_id WHERE a.restaurant_id=? AND a.id=? AND a.revoked_at IS NULL AND a.expires_at>? AND r.status='ACTIVE')";
 const authArgs=p?[...pg!.args,...vg!.args,rid,manager!.id,manager!.hash,at]:[rid,actor,at];
 const active=`FROM table_sessions s JOIN tables t ON t.restaurant_id=s.restaurant_id AND t.id=s.table_id
  LEFT JOIN vertice_checks c ON c.restaurant_id=s.restaurant_id AND c.table_session_id=s.id
  WHERE s.restaurant_id=? AND s.closed_at IS NULL AND c.closed_at IS NULL AND t.service_kind='TABLE' AND s.id IN(SELECT value FROM json_each(?))`;
 const proof='EXISTS(SELECT 1 FROM vertice_manager_releases WHERE restaurant_id=? AND operation_id=?)';
 // Snapshot and all closures in a single transaction, all-or-none for the selected occupancy IDs.
 const statements=[
  db.prepare(`INSERT INTO vertice_manager_releases(id,restaurant_id,operation_id,table_session_id,table_id,table_label,check_id,actor_type,actor_ref,manager_id,manager_name,reason,released_at,balance_cents,paid_cents,adjustment_stale,pending_items)
   SELECT 'vmr_'||lower(hex(randomblob(16))),s.restaurant_id,?,s.id,t.id,t.label,c.id,?,?,?,?,?,?,
    COALESCE((SELECT SUM(signed_cents) FROM vertice_financial_effects WHERE restaurant_id=c.restaurant_id AND check_id=c.id),0),
    COALESCE((SELECT SUM(CASE WHEN kind='PAYMENT' THEN amount_cents WHEN kind='PAYMENT_REVERSAL' THEN -amount_cents ELSE 0 END) FROM vertice_financial_entries WHERE restaurant_id=c.restaurant_id AND check_id=c.id),0),
    EXISTS(SELECT 1 FROM vertice_bill_adjustment_stale WHERE restaurant_id=c.restaurant_id AND check_id=c.id),
    (SELECT count(*) FROM vertice_order_items WHERE restaurant_id=c.restaurant_id AND current_check_id=c.id AND state NOT IN ('READY','CANCELLED'))
   ${active} AND ${authGuard}
   AND (SELECT count(*) ${active})=? AND NOT EXISTS(SELECT 1 FROM vertice_manager_releases WHERE restaurant_id=? AND operation_id=?)`).bind(operationId,staff?'STAFF':'RESTAURANT',actor,manager?.id??null,manager?.name??null,reason,at,rid,list,...authArgs,rid,list,ids.length,rid,operationId),
  ...(manager?[db.prepare(`UPDATE vertice_staff_members SET failed_pin_attempts=0 WHERE restaurant_id=? AND id=? AND pin_hash=? AND ${proof}`).bind(rid,manager.id,manager.hash,rid,operationId)]:[]),
  ...h.newEvent(db,rid,'sync.required',{reason:'TABLE_MANAGER_RELEASED'},at,proof,[rid,operationId])
 ];
 await db.batch(statements);
 const saved=await h.all(db,'SELECT table_session_id FROM vertice_manager_releases WHERE restaurant_id=? AND operation_id=?',rid,operationId);
 if(saved.length!==ids.length)return h.fail(409,'TABLE_STATE_CONFLICT');
 h.notify(rid);h.notifyRevocation?.(rid);
 return h.json({released:saved.length,reused:false});
}
