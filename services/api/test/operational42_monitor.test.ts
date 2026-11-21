import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
 maintenanceState,queueState,runWithMaintenanceHeartbeat,
 ADMIN_PENDING_OUTBOX_SQL,ADMIN_MAINTENANCE_SQL,
 MAINTENANCE_LATE_MS,OUTBOX_STALE_MS
} from '../src/operationalHealth.ts';
import type {Database,Prepared} from '../src/platform.ts';

const api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
const panel=readFileSync(new URL('../../../apps/web/src/admin/AdminSystemStatus.tsx',import.meta.url),'utf8');
const at=new Date('2026-11-21T15:00:00.000Z');
const job=(status:string,success:string|null,started:string|null)=>({
 last_status:status,last_succeeded_at:success,last_started_at:started
});

test('4.2-A: Cron nunca aparece como OK quando não houve sucesso recente',()=>{
 assert.equal(MAINTENANCE_LATE_MS,150*60*1000);
 assert.equal(maintenanceState(null,at).state,'unknown');
 assert.deepEqual(maintenanceState(job('NOT_OBSERVED',null,null),at).reason,'not_observed');
 assert.equal(maintenanceState(job('FAILED','2026-11-21T14:00:00.000Z','2026-11-21T14:30:00.000Z'),at).state,'warning');
 assert.equal(maintenanceState(job('RUNNING',null,'2026-11-21T14:50:00.000Z'),at).reason,'running');
 assert.equal(maintenanceState(job('RUNNING',null,'2026-11-21T14:30:00.000Z'),at).reason,'overdue');
 assert.equal(maintenanceState(job('OK','2026-11-21T14:00:00.000Z','2026-11-21T13:58:00.000Z'),at).state,'ok');
 assert.equal(maintenanceState(job('OK','2026-11-21T12:00:00.000Z','2026-11-21T11:59:00.000Z'),at).reason,'overdue');
 assert.equal(maintenanceState(job('OK','2100-01-01T00:00:00Z',null),at).state,'unknown');
 assert.equal(maintenanceState(job('OK','invalid',null),at).reason,'unavailable');
});

test('4.2-A: alerta para fila estagnada; não confunde fila processando com entrega WS',()=>{
 assert.equal(OUTBOX_STALE_MS,10*60*1000);
 assert.equal(queueState(null,at).state,'unknown');
 assert.deepEqual(queueState({pending_count:0,oldest_created_at:null,max_attempts:0},at),
  {state:'ok',reason:'empty',pending:0,oldestPendingAt:null});
 assert.equal(queueState({pending_count:1,oldest_created_at:'2026-11-21T14:57:00Z',max_attempts:0},at).reason,'processing');
 assert.equal(queueState({pending_count:1,oldest_created_at:'2026-11-21T14:45:00Z',max_attempts:0},at).reason,'stalled');
 assert.equal(queueState({pending_count:100,oldest_created_at:'2026-11-21T14:59:00Z',max_attempts:0},at).state,'warning');
 assert.equal(queueState({pending_count:1,oldest_created_at:'2026-11-21T14:59:00Z',max_attempts:5},at).state,'warning');
 assert.equal(queueState({pending_count:-1,oldest_created_at:null,max_attempts:0},at).state,'unknown');
 assert.equal(queueState({pending_count:1,oldest_created_at:null,max_attempts:0},at).state,'unknown');
 assert.match(ADMIN_PENDING_OUTBOX_SQL,/delivered_at IS NULL/);
 assert.doesNotMatch(ADMIN_PENDING_OUTBOX_SQL,/SELECT \*|payload|restaurant_id|public_tag_id/);
 assert.match(ADMIN_MAINTENANCE_SQL,/FROM platform_job_health/);
});

type Entry={sql:string;values:unknown[]};
function dbStub(){
 const writes:Entry[]=[];
 const db:Database={
  prepare(sql:string):Prepared{
   let values:unknown[]=[];
   const p:Prepared={
    bind(...args){values=args;return p;},
    async first(){return null;},
    async all(){return {results:[]};},
    async run(){writes.push({sql,values});return {meta:{changes:1}};}
   };
   return p;
  },
  async batch(){return [];}
 };
 return {db,writes};
}
test('4.2-A: sucesso registra início/conclusão, sem texto de erro, senha ou tag',async()=>{
 const {db,writes}=dbStub();
 const runId='job_aaaaaaaaaaaaaaaa';
 let executed=0;
 await runWithMaintenanceHeartbeat(db,async()=>{executed++;},runId,()=>at);
 assert.equal(executed,1);
 assert.equal(writes.length,2);
 assert.match(writes[0].sql,/last_status='RUNNING'/);
 assert.match(writes[1].sql,/last_status='OK'/);
 assert.equal(writes[0].values[0],runId);
 assert.equal(writes[1].values.at(-1),runId);
 assert.deepEqual(writes[1].values.slice(0,2),[at.toISOString(),at.toISOString()]);
});

test('4.2-A: falha é persistida e propagada ao Cron Trigger, nunca silenciada',async()=>{
 const {db,writes}=dbStub();
 const failure=new Error('synthetic job failure');
 await assert.rejects(runWithMaintenanceHeartbeat(db,async()=>{throw failure;},
  'job_aaaaaaaaaaaaaaaa',()=>at),error=>error===failure);
 assert.equal(writes.length,2);
 assert.match(writes[1].sql,/last_status='FAILED'/);
 assert.equal(writes[1].values.length,2);
 assert.equal(JSON.stringify(writes).includes('synthetic job failure'),false);
 await assert.rejects(runWithMaintenanceHeartbeat(db,async()=>{},'not_a_job',()=>at),/INVALID_JOB_RUN_ID/);
});

test('4.2-A: diagnóstico permanece protegido por MFA, sem acesso público ou payloads',()=>{
 const idx=api.indexOf("if(m==='GET'&&p==='/api/v1/admin/system-status')");
 const guard=api.indexOf("if(p.startsWith('/api/v1/admin/'))");
 const auth=api.indexOf('const admin=await adminAuth(req,db)',guard);
 assert.ok(guard>=0&&auth>guard&&idx>auth);
 const block=api.slice(idx,api.indexOf("if(m==='GET'&&p==='/api/v1/admin/overview')",idx));
 assert.match(block,/ADMIN_MAINTENANCE_SQL/);
 assert.match(block,/ADMIN_PENDING_OUTBOX_SQL/);
 assert.match(block,/maintenanceState/);
 assert.match(block,/queueState/);
 assert.match(block,/operations:\{maintenance,outbox\}/);
 assert.doesNotMatch(block,/INSERT INTO|UPDATE |DELETE FROM|SELECT \*/);
 assert.match(api,/ctx\.waitUntil\(runWithMaintenanceHeartbeat\(env\.DB,\(\)=>purge\(env\),randomId\('job_'\)\)\)/);
 assert.match(panel,/Cron de manutenção/);
 assert.match(panel,/Fila de sincronização/);
 assert.match(panel,/não envia alertas 24h/);
 assert.match(panel,/INTERVAL_MS=5\*60\*1000/);
 assert.match(panel,/badge="Não avaliada"/);
});
