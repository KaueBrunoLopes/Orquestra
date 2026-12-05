import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PRIVACY_RETENTION,retentionTasks} from '../src/privacyRetention.ts';

const api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
const main=readFileSync(new URL('../../../apps/web/src/main.tsx',import.meta.url),'utf8');
const client=readFileSync(new URL('../../../apps/web/src/cliente/Cliente.tsx',import.meta.url),'utf8');
const notice=readFileSync(new URL('../../../apps/web/src/privacy/PrivacyNotice.tsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../../../apps/web/src/style.css',import.meta.url),'utf8');

test('4.1-D: prazos determinísticos e batch limitado a 100 linhas por tabela',()=>{
 const now=new Date('2026-11-21T15:00:00.000Z');
 const tasks=retentionTasks(now);
 assert.deepEqual(Object.keys(PRIVACY_RETENTION).sort(),
  ['inactiveSessionDays','usedRecoveryCodeDays','closedOccupancyDays','maxRowsPerTask'].sort());
 assert.equal(PRIVACY_RETENTION.maxRowsPerTask,100);
 assert.equal(tasks.length,5);
 assert.deepEqual(tasks.map(x=>x.name),[
  'expired_operator_sessions','expired_admin_sessions','consumed_recovery_codes',
  'inactive_guest_sessions','closed_table_occupancies'
 ]);
 for(const task of tasks){
  assert.match(task.sql,/LIMIT 100\)/);
  assert.equal((task.sql.match(/\?/g)||[]).length,task.args.length);
  assert.doesNotMatch(task.sql,/\bDELETE\s+FROM\s+(restaurants|nfc_tags|tables|restaurant_accounts|service_requests|quick_requests)\b/i);
  assert.ok(task.args.length>0);
 }
 assert.equal(tasks[0].args[0],'2026-10-22T15:00:00.000Z');
 assert.equal(tasks[2].args[0],'2026-10-22T15:00:00.000Z');
 assert.equal(tasks[4].args[0],'2026-08-23T15:00:00.000Z');
 assert.throws(()=>retentionTasks(new Date('invalid')),/INVALID_RETENTION_DATE/);
});

test('4.1-D: exclusão de sessões só depois do expurgo de chamados e sem afetar visitadores ativos',()=>{
 const start=api.indexOf('async function purge(env:Env)');
 assert.ok(start>0);
 const cron=api.slice(start,api.indexOf('export default {',start));
 assert.ok(cron.indexOf('DELETE FROM service_requests WHERE')<cron.indexOf('DELETE FROM quick_requests WHERE'));
 assert.ok(cron.indexOf('DELETE FROM quick_requests WHERE')<cron.indexOf('await cleanupInactiveSessions(db)'));
 assert.ok(cron.indexOf('await cleanupInactiveSessions(db)')<cron.indexOf('await drainEvents(env)'));
 const tasks=retentionTasks(new Date('2026-11-21T15:00:00.000Z'));
 const guest=tasks.find(x=>x.name==='inactive_guest_sessions')!.sql;
 const visit=tasks.find(x=>x.name==='closed_table_occupancies')!.sql;
 assert.match(guest,/cs\.revoked_at IS NOT NULL/);
 assert.match(guest,/ts\.closed_at IS NOT NULL/);
 assert.match(guest,/NOT EXISTS \(SELECT 1 FROM request_participants/);
 assert.match(guest,/NOT EXISTS \(SELECT 1 FROM quick_request_participants/);
 assert.match(visit,/ts\.closed_at IS NOT NULL/);
 assert.match(visit,/NOT EXISTS \(SELECT 1 FROM client_sessions/);
 assert.match(visit,/NOT EXISTS \(SELECT 1 FROM service_requests/);
 assert.match(visit,/NOT EXISTS \(SELECT 1 FROM quick_requests/);
});

test('4.1-D: aviso público, acessível, sem coleta de dados e link NFC sem Referer',()=>{
 assert.match(main,/import \{PrivacyNotice\} from '\.\/privacy\/PrivacyNotice'/);
 assert.match(main,/path==='\/privacidade'/);
 assert.match(main,/if\(path==='\/privacidade'\)return <PrivacyNotice\/>/);
 assert.match(main,/href="\/privacidade" referrerPolicy="no-referrer"/);
 assert.match(client,/href="\/privacidade" referrerPolicy="no-referrer"/);
 assert.match(client,/className="client-privacy-link"/);
 for(const text of ['Privacidade no Orquestra Restaurante','O que é registrado','Para que são usados',
  'Conservação e descarte','Seus direitos e o canal de atendimento','revisão jurídica']){
  assert.ok(notice.includes(text),text);
 }
 assert.doesNotMatch(notice,/<form\b|<input\b|mailto:|<script\b/i);
 assert.match(css,/\.client-experience \.client-privacy-link\{/);
 assert.match(css,/\.client-experience \.client-privacy-link:focus-visible/);
});

test('4.1-D: políticas nunca afirmam aprovação legal ou apagam tags permanentes',()=>{
 assert.doesNotMatch(api,/DELETE FROM nfc_tags WHERE/);
 assert.match(notice,/homologação/);
 assert.match(notice,/antes do lançamento/i);
 assert.match(api,/DELETE FROM audit_logs WHERE occurred_at</);
 assert.match(api,/DELETE FROM event_outbox WHERE delivered_at IS NOT NULL/);
 assert.match(api,/DELETE FROM idempotency_records WHERE expires_at</);
});
