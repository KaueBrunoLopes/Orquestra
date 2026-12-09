/** Manual printing: durable tickets/attempts; physical result is never inferred. */
import type {Database,Prepared} from '../platform';
import {digest,randomId} from '../crypto';
import {staffWriteGuard} from '../auth/staffWriteGuard';
import type {StaffPrincipal} from '../verticeStaffRoutes';
import {normalizeLabel} from '../verticeStaffAuth';
type EventFactory=(db:Database,rid:string,type:string,payload:unknown,at:string,predicate:string,params:unknown[])=>Prepared[];
type Profiles=Record<string,{preferred:string|null;backup:string|null}>;
type Slot='BROWSER'|'PREFERRED'|'BACKUP';
const fail=(error:string)=>({ok:false as const,error});
const keyValid=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{16,80}$/.test(v);
const ticket=(round:string,station:string,rid:string)=>`(SELECT json_group_array(json(line)) FROM (
 SELECT json_object('id',i.id,'name',(i.product_name || COALESCE(' · '||(SELECT group_concat(json_extract(o.value,'$.groupName')||': '||json_extract(o.value,'$.optionName'),', ') FROM json_each(i.option_snapshot_json) o),'')),'quantity',i.quantity,'note',i.note,'seatNumber',i.seat_number,
  'tableId',t.id,'tableLabel',CASE WHEN t.service_kind='COUNTER' THEN ts.table_label_snapshot ELSE t.label END,'cancelled',CASE WHEN i.state='CANCELLED' THEN 1 ELSE 0 END,'stationName',i.station_name) AS line
 FROM vertice_order_items i JOIN vertice_checks c ON c.restaurant_id=i.restaurant_id AND c.id=i.current_check_id
 JOIN table_sessions ts ON ts.restaurant_id=c.restaurant_id AND ts.id=c.table_session_id
 JOIN tables t ON t.restaurant_id=ts.restaurant_id AND t.id=ts.table_id
 WHERE i.restaurant_id=${rid} AND i.round_id=${round} AND COALESCE(i.station_id,'central')=${station}
 ORDER BY i.id))`;
const latest=`NOT EXISTS(SELECT 1 FROM vertice_print_jobs newer WHERE newer.restaurant_id=j.restaurant_id AND newer.round_id=j.round_id AND newer.station_key=j.station_key AND newer.ticket_version>j.ticket_version)`;
const active=`EXISTS(SELECT 1 FROM vertice_order_items i JOIN vertice_checks c ON c.restaurant_id=i.restaurant_id AND c.id=i.current_check_id
 WHERE i.restaurant_id=j.restaurant_id AND i.round_id=j.round_id AND COALESCE(i.station_id,'central')=j.station_key AND c.closed_at IS NULL)`;
const enabled=`EXISTS(SELECT 1 FROM vertice_restaurant_modules v WHERE v.restaurant_id=j.restaurant_id AND v.manual_print_enabled=1 AND v.kds_enabled=1 AND v.orders_enabled=1)`;
export function createInitialPrintJobs(db:Database,rid:string,roundId:string|null,at:string,predicate='1=1',params:unknown[]=[]):Prepared{
 return db.prepare(`INSERT INTO vertice_print_jobs(id,restaurant_id,round_id,station_key,ticket_version,ticket_json,created_at)
 SELECT 'vpj_'||lower(hex(randomblob(16))),g.restaurant_id,g.round_id,g.station_key,1,${ticket('g.round_id','g.station_key','g.restaurant_id')},?
 FROM (SELECT i.restaurant_id,i.round_id,COALESCE(i.station_id,'central') AS station_key
 FROM vertice_order_items i JOIN vertice_checks c ON c.restaurant_id=i.restaurant_id AND c.id=i.current_check_id
 JOIN vertice_restaurant_modules v ON v.restaurant_id=i.restaurant_id
 WHERE i.restaurant_id=? AND (? IS NULL OR i.round_id=?) AND c.closed_at IS NULL
 AND i.state IN ('RECEIVED','IN_PREPARATION','READY') AND v.manual_print_enabled=1 AND v.kds_enabled=1 AND v.orders_enabled=1
 AND NOT EXISTS(SELECT 1 FROM vertice_print_jobs existing WHERE existing.restaurant_id=i.restaurant_id AND existing.round_id=i.round_id AND existing.station_key=COALESCE(i.station_id,'central'))
 GROUP BY i.restaurant_id,i.round_id,COALESCE(i.station_id,'central') LIMIT 100) g
 WHERE (${predicate}) AND NOT EXISTS(SELECT 1 FROM vertice_print_jobs j WHERE j.restaurant_id=g.restaurant_id AND j.round_id=g.round_id AND j.station_key=g.station_key)`)
 .bind(at,rid,roundId,roundId,...params);
}
export async function readPrintProfiles(db:Database,rid:string){
 const row=await db.prepare('SELECT revision,profiles_json FROM vertice_print_configs WHERE restaurant_id=? ORDER BY revision DESC LIMIT 1').bind(rid).first<any>();
 return {revision:row?.revision??0,profiles:(row?JSON.parse(row.profiles_json):{}) as Profiles};
}
export function normalizePrintProfiles(raw:unknown):Profiles|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length>21)return null;
 const result:Profiles={};
 for(const [station,v] of Object.entries(raw)){
  if(!(station==='central'||/^vks_[a-f0-9-]{16,64}$/.test(station))||!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!['preferred','backup'].includes(k)))return null;
  const pref=v.preferred===null?null:normalizeLabel(v.preferred,2,80),backup=v.backup===null?null:normalizeLabel(v.backup,2,80);
  if((v.preferred!==null&&!pref)||(v.backup!==null&&!backup))return null;
  result[station]={preferred:pref,backup};
 }
 return result;
}
export async function printQueue(db:Database,rid:string){
 const rows=await db.prepare(`SELECT j.id,j.round_id AS roundId,j.station_key AS stationKey,j.ticket_version AS ticketVersion,j.ticket_json AS ticket,
 (j.ticket_json<>${ticket('j.round_id','j.station_key','j.restaurant_id')}) AS stale,
 (SELECT count(*) FROM vertice_print_attempts a JOIN vertice_print_jobs k ON k.restaurant_id=a.restaurant_id AND k.id=a.job_id
 WHERE k.restaurant_id=j.restaurant_id AND k.round_id=j.round_id AND k.station_key=j.station_key) AS attemptCount,
 (SELECT a.id FROM vertice_print_attempts a WHERE a.restaurant_id=j.restaurant_id AND a.job_id=j.id ORDER BY a.requested_at DESC,a.id DESC LIMIT 1) AS lastAttemptId
 FROM vertice_print_jobs j WHERE j.restaurant_id=? AND ${latest} AND ${active} ORDER BY j.created_at,j.id LIMIT 101`).bind(rid).all<any>();
 const ids=rows.results.slice(0,100).map(x=>x.lastAttemptId).filter(Boolean);
 const events=ids.length?await db.prepare(`SELECT attempt_id AS attemptId,event_type AS eventType,occurred_at AS occurredAt FROM vertice_print_attempt_events
 WHERE restaurant_id=? AND attempt_id IN (SELECT value FROM json_each(?)) ORDER BY occurred_at,event_type`).bind(rid,JSON.stringify(ids)).all<any>():{results:[]};
 const cfg=await readPrintProfiles(db,rid);
 return {jobs:rows.results.slice(0,100).map(x=>({...x,ticket:JSON.parse(x.ticket),stale:!!x.stale,events:events.results.filter(e=>e.attemptId===x.lastAttemptId)})),profiles:cfg.profiles,truncated:rows.results.length>100};
}
export async function refreshTicket(db:Database,p:StaffPrincipal,jobId:string,raw:any,at:string,newEvent:EventFactory){
 if(!raw||!keyValid(raw.idempotencyKey)||!Number.isSafeInteger(raw.expectedVersion)||raw.expectedVersion<1||Object.keys(raw).some(k=>!['idempotencyKey','expectedVersion'].includes(k)))return fail('PRINT_INVALID');
 const rid=p.restaurantId,id=randomId('vpj_'),firstGuard=staffWriteGuard(p,'PRINT_ORDER',at),reprintGuard=staffWriteGuard(p,'REPRINT_ORDER',at),fingerprint=await digest(JSON.stringify([jobId,raw.expectedVersion,p.staffId]));
 const prior=async()=>{
  const old=await db.prepare('SELECT id,creation_fingerprint,ticket_version FROM vertice_print_jobs WHERE restaurant_id=? AND creation_key=?').bind(rid,raw.idempotencyKey).first<any>();
  return old?(old.creation_fingerprint!==fingerprint?fail('IDEMPOTENCY_CONFLICT'):{ok:true as const,reused:true,jobId:old.id,ticketVersion:old.ticket_version}):null;
 };
 const replay=await prior();if(replay)return replay;
 const attempted=`EXISTS(SELECT 1 FROM vertice_print_attempts a JOIN vertice_print_jobs k ON k.restaurant_id=a.restaurant_id AND k.id=a.job_id WHERE k.restaurant_id=j.restaurant_id AND k.round_id=j.round_id AND k.station_key=j.station_key)`;
 const predicate='EXISTS(SELECT 1 FROM vertice_print_jobs WHERE restaurant_id=? AND id=?)';
 const rs=await db.batch([
  db.prepare(`INSERT INTO vertice_print_jobs(id,restaurant_id,round_id,station_key,ticket_version,ticket_json,creation_key,creation_fingerprint,created_at)
   SELECT ?,j.restaurant_id,j.round_id,j.station_key,j.ticket_version+1,${ticket('j.round_id','j.station_key','j.restaurant_id')},?,?,? FROM vertice_print_jobs j
   WHERE j.restaurant_id=? AND j.id=? AND j.ticket_version=? AND ${latest} AND ${active} AND ${enabled} AND ((NOT ${attempted} AND ${firstGuard.sql}) OR (${attempted} AND ${reprintGuard.sql}))
   AND j.ticket_json<>${ticket('j.round_id','j.station_key','j.restaurant_id')}
   AND NOT EXISTS(SELECT 1 FROM vertice_print_jobs k WHERE k.restaurant_id=j.restaurant_id AND k.creation_key=?)`).bind(id,raw.idempotencyKey,fingerprint,at,rid,jobId,raw.expectedVersion,...firstGuard.args,...reprintGuard.args,raw.idempotencyKey),
  ...newEvent(db,rid,'sync.required',{reason:'VERTICE_PRINT_TICKET_UPDATED'},at,predicate,[rid,id])
 ]);
 if(Number(rs[0]?.meta?.changes??0)!==1)return (await prior())??fail('PRINT_CONFLICT');
 return {ok:true as const,reused:false,jobId:id,ticketVersion:raw.expectedVersion+1};
}
export async function requestPrint(db:Database,p:StaffPrincipal,jobId:string,raw:any,at:string,newEvent:EventFactory){
 if(!raw||!keyValid(raw.idempotencyKey)||!['PRINT','REPRINT'].includes(raw.action)||!['BROWSER','PREFERRED','BACKUP'].includes(raw.printerSlot)||Object.keys(raw).some(k=>!['idempotencyKey','action','printerSlot'].includes(k)))return fail('PRINT_INVALID');
 const rid=p.restaurantId,id=randomId('vpa_'),action=raw.action as 'PRINT'|'REPRINT',slot=raw.printerSlot as Slot,guard=staffWriteGuard(p,action==='PRINT'?'PRINT_ORDER':'REPRINT_ORDER',at);
 const fingerprint=await digest(JSON.stringify([jobId,action,slot,p.staffId]));
 async function replay(){
  const old=await db.prepare(`SELECT a.id,a.fingerprint,a.action,a.printer_slot,a.printer_label,j.ticket_json,j.ticket_version FROM vertice_print_attempts a JOIN vertice_print_jobs j ON j.restaurant_id=a.restaurant_id AND j.id=a.job_id WHERE a.restaurant_id=? AND a.idempotency_key=?`).bind(rid,raw.idempotencyKey).first<any>();
  if(!old)return null;if(old.fingerprint!==fingerprint)return fail('IDEMPOTENCY_CONFLICT');
  return {ok:true as const,reused:true,attemptId:old.id,action:old.action,printerSlot:old.printer_slot,printerLabel:old.printer_label,ticket:JSON.parse(old.ticket_json),ticketVersion:old.ticket_version};
 }
 const prior=await replay();if(prior)return prior;
 const job=await db.prepare('SELECT station_key,ticket_json,ticket_version FROM vertice_print_jobs WHERE restaurant_id=? AND id=?').bind(rid,jobId).first<any>();
 if(!job)return fail('PRINT_CONFLICT');
 const cfg=await readPrintProfiles(db,rid),label=slot==='BROWSER'?null:cfg.profiles[job.station_key]?.[slot==='PREFERRED'?'preferred':'backup']??null;
 if(slot!=='BROWSER'&&!label)return fail('PRINT_PROFILE_NOT_CONFIGURED');
 const attempted=`EXISTS(SELECT 1 FROM vertice_print_attempts a JOIN vertice_print_jobs k ON k.restaurant_id=a.restaurant_id AND k.id=a.job_id WHERE k.restaurant_id=j.restaurant_id AND k.round_id=j.round_id AND k.station_key=j.station_key)`;
 const predicate='EXISTS(SELECT 1 FROM vertice_print_attempts WHERE restaurant_id=? AND id=?)';
 const rs=await db.batch([
  db.prepare(`INSERT INTO vertice_print_attempts(id,restaurant_id,job_id,actor_staff_id,device_id,action,printer_slot,printer_label,idempotency_key,fingerprint,requested_at)
   SELECT ?,j.restaurant_id,j.id,?,?,?,?,?,?,?,? FROM vertice_print_jobs j
   WHERE j.restaurant_id=? AND j.id=? AND ${latest} AND ${active} AND ${enabled} AND ${guard.sql}
   AND j.ticket_json=${ticket('j.round_id','j.station_key','j.restaurant_id')}
   AND ${action==='PRINT'?'NOT ':''}${attempted}
   AND COALESCE((SELECT MAX(revision) FROM vertice_print_configs WHERE restaurant_id=j.restaurant_id),0)=?
   AND NOT EXISTS(SELECT 1 FROM vertice_print_attempts a WHERE a.restaurant_id=j.restaurant_id AND a.idempotency_key=?)`)
   .bind(id,p.staffId,p.deviceId,action,slot,label,raw.idempotencyKey,fingerprint,at,rid,jobId,...guard.args,cfg.revision,raw.idempotencyKey),
  ...newEvent(db,rid,'sync.required',{reason:'VERTICE_PRINT_REQUESTED'},at,predicate,[rid,id])
 ]);
 if(Number(rs[0]?.meta?.changes??0)!==1)return (await replay())??fail('PRINT_CONFLICT');
 return {ok:true as const,reused:false,attemptId:id,action,printerSlot:slot,printerLabel:label,ticket:JSON.parse(job.ticket_json),ticketVersion:job.ticket_version};
}
export async function recordPrintEvent(db:Database,p:StaffPrincipal,attemptId:string,raw:any,at:string,newEvent:EventFactory){
 if(!raw||!['PRINT_UI_OPENED','PRINT_MANUAL_CONFIRMED','PRINT_FAILED','PRINT_UNKNOWN'].includes(raw.eventType)||Object.keys(raw).some(k=>!['eventType','reason'].includes(k)))return fail('PRINT_INVALID');
 const reason=raw.reason===undefined?'':typeof raw.reason==='string'&&raw.reason.trim()===''?'':normalizeLabel(raw.reason,2,160);
 if(reason===null)return fail('PRINT_INVALID');
 const rid=p.restaurantId,type=raw.eventType,attempt=await db.prepare('SELECT action FROM vertice_print_attempts WHERE restaurant_id=? AND id=? AND actor_staff_id=? AND device_id=?').bind(rid,attemptId,p.staffId,p.deviceId).first<any>();
 if(!attempt)return fail('PRINT_CONFLICT');
 const guard=staffWriteGuard(p,attempt.action==='PRINT'?'PRINT_ORDER':'REPRINT_ORDER',at);
 const predicate='EXISTS(SELECT 1 FROM vertice_print_attempt_events WHERE restaurant_id=? AND attempt_id=? AND event_type=? AND occurred_at=?)';
 const rs=await db.batch([
  db.prepare(`INSERT OR IGNORE INTO vertice_print_attempt_events(restaurant_id,attempt_id,event_type,actor_staff_id,reason,occurred_at)
   SELECT a.restaurant_id,a.id,?,?,?,? FROM vertice_print_attempts a JOIN vertice_print_jobs j ON j.restaurant_id=a.restaurant_id AND j.id=a.job_id
   WHERE a.restaurant_id=? AND a.id=? AND a.actor_staff_id=? AND a.device_id=? AND ${enabled} AND ${guard.sql}
   AND NOT EXISTS(SELECT 1 FROM vertice_print_attempt_events e WHERE e.restaurant_id=a.restaurant_id AND e.attempt_id=a.id AND e.event_type IN ('PRINT_MANUAL_CONFIRMED','PRINT_FAILED','PRINT_UNKNOWN'))
   AND (?<>'PRINT_MANUAL_CONFIRMED' OR EXISTS(SELECT 1 FROM vertice_print_attempt_events e WHERE e.restaurant_id=a.restaurant_id AND e.attempt_id=a.id AND e.event_type='PRINT_UI_OPENED'))`)
   .bind(type,p.staffId,reason,at,rid,attemptId,p.staffId,p.deviceId,...guard.args,type),
  ...newEvent(db,rid,'sync.required',{reason:'VERTICE_PRINT_STATUS_CHANGED'},at,predicate,[rid,attemptId,type,at])
 ]);
 if(Number(rs[0]?.meta?.changes??0)!==1){
  const old=await db.prepare('SELECT reason FROM vertice_print_attempt_events WHERE restaurant_id=? AND attempt_id=? AND event_type=?').bind(rid,attemptId,type).first<any>();
  return old?.reason===reason?{ok:true as const,reused:true,eventType:type}:fail('PRINT_CONFLICT');
 }
 return {ok:true as const,reused:false,eventType:type};
}
