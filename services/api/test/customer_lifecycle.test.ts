import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanupInactiveCustomers,customerRetentionCutoff,CUSTOMER_RETENTION_DAYS,CUSTOMER_RETENTION_BATCH} from '../src/customerLifecycle.ts';
import type {Database,Prepared} from '../src/platform.ts';
import {readFileSync} from 'node:fs';

test('3.9-D: período técnico limitado e sem data inválida',()=>{
 assert.equal(CUSTOMER_RETENTION_DAYS,365);
 assert.equal(CUSTOMER_RETENTION_BATCH,100);
 assert.equal(customerRetentionCutoff(new Date('2026-11-21T00:00:00.000Z')),'2025-11-21T00:00:00.000Z');
 assert.throws(()=>customerRetentionCutoff(new Date(NaN)),/INVALID_CUSTOMER_RETENTION_DATE/);
});

test('3.9-D: Cron desvincula e expurga registros no MESMO lote transacional',async()=>{
 const prepared:Array<{sql:string;args:unknown[]}>=[],batched:typeof prepared[]=[];
 const db={
  prepare:(sql:string)=>{
   const item={sql,args:[] as unknown[]};prepared.push(item);
   return {bind:(...args:unknown[])=>{item.args=args;return item;}} as unknown as Prepared;
  },
  batch:async(queries:Prepared[])=>{
   batched.push(queries as unknown as typeof prepared);
   return [{meta:{changes:0}},{meta:{changes:0}}];
  }
 } as unknown as Database;
 await cleanupInactiveCustomers(db,new Date('2026-11-21T00:00:00.000Z'));
 assert.equal(prepared.length,2);
 assert.equal(batched.length,1,'desvinculo e descarte em transação');
 assert.match(prepared[0].sql,/UPDATE customer_identifications SET status='SKIPPED',customer_id=NULL/);
 assert.match(prepared[1].sql,/DELETE FROM restaurant_customers/);
 for(const p of prepared){
  assert.match(p.sql,/\(restaurant_id,(?:customer_id|id)\) IN/);
  assert.match(p.sql,/ORDER BY last_seen_at,id LIMIT 100/);
  assert.deepEqual(p.args,['2025-11-21T00:00:00.000Z']);
 }
 const api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
 assert.match(api,/await cleanupInactiveSessions\(db\);\s+await cleanupInactiveCustomers\(db\);/);
});

test('3.9-D: gestão autenticada, tratamento por tenant, confirmação e sem PII em auditoria',()=>{
 const routes=readFileSync(new URL('../src/customerRoutes.ts',import.meta.url),'utf8');
 const ui=readFileSync(new URL('../../../apps/web/src/restaurante/CustomerRecordDialog.tsx',import.meta.url),'utf8');
 assert.match(routes,/customerMatch&&\(m==='PATCH'\|\|m==='DELETE'\)/);
 assert.match(routes,/const auth=await d.restaurantAuth\(req,db\)/);
 assert.match(routes,/WHERE restaurant_id=\? AND id=\?/);
 assert.match(routes,/CUSTOMER_DELETE_CONFIRMATION/);
 assert.match(routes,/CUSTOMER_CORRECTION_INVALID/);
 assert.match(routes,/UPDATE OR IGNORE restaurant_customers/);
 assert.match(routes,/name_cipher=\? AND phone_cipher=\?/);
 assert.match(routes,/CUSTOMER_CORRECTED/);
 assert.match(routes,/CUSTOMER_DELETED/);
 assert.doesNotMatch(routes,/JSON\.stringify\(\{name:/);
 assert.match(ui,/intent:'CORRECT_CUSTOMER'/);
 assert.match(ui,/intent:'DELETE_CUSTOMER'/);
 assert.match(ui,/confirmName!==customer.name/);
 assert.match(ui,/method:'PATCH'/);
 assert.match(ui,/method:'DELETE'/);
});
