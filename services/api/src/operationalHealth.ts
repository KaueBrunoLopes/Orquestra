import type {Database} from './platform';

/** Only aggregate signals. Never return payloads, tenant IDs, NFC tags or tokens. */
export const ADMIN_PENDING_OUTBOX_SQL=
 'SELECT COUNT(*) AS pending_count, MIN(created_at) AS oldest_created_at, '+
 'COALESCE(MAX(attempts),0) AS max_attempts FROM event_outbox WHERE delivered_at IS NULL';
export const ADMIN_MAINTENANCE_SQL=
 'SELECT last_status,last_started_at,last_finished_at,last_succeeded_at '+
 "FROM platform_job_health WHERE name='hourly_maintenance'";

export type Signal='ok'|'warning'|'unknown';
export type MaintenanceState={
 state:Signal;
 reason:'recent'|'failed'|'running'|'overdue'|'not_observed'|'unavailable';
 lastSucceededAt:string|null;
 lastStartedAt:string|null;
};
export type QueueState={
 state:Signal;
 reason:'empty'|'processing'|'stalled'|'unavailable';
 pending:number|null;
 oldestPendingAt:string|null;
};

/** Cron hourly: 150 min of tolerance; not a guarantee of uptime. */
export const MAINTENANCE_LATE_MS=150*60*1000;
export const MAINTENANCE_RUNNING_LATE_MS=20*60*1000;
/** Signal stalled events after 10 min, 100 queued events, or 5 retries. */
export const OUTBOX_STALE_MS=10*60*1000;
export const OUTBOX_ALERT_COUNT=100;
export const OUTBOX_ALERT_ATTEMPTS=5;

function dateAge(value:unknown,now:Date):number|null{
 if(typeof value!=='string'||!value)return null;
 const stamp=Date.parse(value),age=now.getTime()-stamp;
 return Number.isFinite(age)&&age>=0?age:null;
}
export function maintenanceState(row:Record<string,unknown>|null,now=new Date()):MaintenanceState{
 const lastSucceededAt=typeof row?.last_succeeded_at==='string'?row.last_succeeded_at:null;
 const lastStartedAt=typeof row?.last_started_at==='string'?row.last_started_at:null;
 const fallback={lastSucceededAt,lastStartedAt};
 if(!row||row.last_status==='NOT_OBSERVED')return {state:'unknown',reason:'not_observed',...fallback};
 if(row.last_status==='FAILED')return {state:'warning',reason:'failed',...fallback};
 if(row.last_status==='RUNNING'){
  const age=dateAge(lastStartedAt,now);
  return age!==null&&age>MAINTENANCE_RUNNING_LATE_MS
   ?{state:'warning',reason:'overdue',...fallback}
   :{state:'unknown',reason:'running',...fallback};
 }
 if(row.last_status!=='OK')return {state:'unknown',reason:'unavailable',...fallback};
 const age=dateAge(lastSucceededAt,now);
 if(age===null)return {state:'unknown',reason:'unavailable',...fallback};
 return age<=MAINTENANCE_LATE_MS
  ?{state:'ok',reason:'recent',...fallback}
  :{state:'warning',reason:'overdue',...fallback};
}
export function queueState(row:Record<string,unknown>|null,now=new Date()):QueueState{
 const empty={state:'unknown' as Signal,reason:'unavailable' as const,pending:null,oldestPendingAt:null};
 if(!row)return empty;
 const pending=Number(row.pending_count),attempts=Number(row.max_attempts);
 if(!Number.isSafeInteger(pending)||pending<0||!Number.isSafeInteger(attempts)||attempts<0)return empty;
 if(pending===0)return {state:'ok',reason:'empty',pending:0,oldestPendingAt:null};
 const oldestPendingAt=typeof row.oldest_created_at==='string'?row.oldest_created_at:null;
 const age=dateAge(oldestPendingAt,now);
 if(age===null)return {state:'unknown',reason:'unavailable',pending,oldestPendingAt};
 if(age>OUTBOX_STALE_MS||pending>=OUTBOX_ALERT_COUNT||attempts>=OUTBOX_ALERT_ATTEMPTS)
  return {state:'warning',reason:'stalled',pending,oldestPendingAt};
 return {state:'unknown',reason:'processing',pending,oldestPendingAt};
}

/** Only the latest run updates its heartbeat; never logs raw exception content.
 * Errors propagate to the Cron Trigger so Cloudflare can mark it failed. */
export async function runWithMaintenanceHeartbeat(
 db:Database,job:()=>Promise<void>,id:string,clock:()=>Date=()=>new Date()
):Promise<void>{
 if(!/^job_[a-f0-9-]{8,100}$/.test(id))throw Error('INVALID_JOB_RUN_ID');
 const started=clock().toISOString();
 const result=await db.prepare("UPDATE platform_job_health SET run_id=?,last_started_at=?,last_status='RUNNING' WHERE name='hourly_maintenance'")
  .bind(id,started).run();
 if(result.meta?.changes===0)throw Error('MAINTENANCE_HEALTH_ROW_MISSING');
 try{
  await job();
  const completed=clock().toISOString();
  await db.prepare("UPDATE platform_job_health SET last_status='OK',last_succeeded_at=?,last_finished_at=? WHERE name='hourly_maintenance' AND run_id=?")
   .bind(completed,completed,id).run();
 }catch(error){
  try{
   await db.prepare("UPDATE platform_job_health SET last_status='FAILED',last_finished_at=? WHERE name='hourly_maintenance' AND run_id=?")
    .bind(clock().toISOString(),id).run();
  }catch{/* Preserve original failure: the heartbeat may also be unavailable. */}
  throw error;
 }
}
