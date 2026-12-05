import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {newlyActiveAlertIds,operationalAlerts,type OperationalStatus} from '../../../apps/web/src/admin/operationalAlertRules.ts';

const panel=readFileSync(new URL('../../../apps/web/src/admin/AdminSystemStatus.tsx',import.meta.url),'utf8');
const rules=readFileSync(new URL('../../../apps/web/src/admin/operationalAlertRules.ts',import.meta.url),'utf8');
const css=readFileSync(new URL('../../../apps/web/src/style.css',import.meta.url),'utf8');
const worker=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
const manifest=JSON.parse(readFileSync(new URL('../../../ops/free-first-policy.json',import.meta.url),'utf8'));
const base:OperationalStatus={
 database:'ok',
 tenantLinks:'ok',
 operations:{
  maintenance:{state:'ok',reason:'recent'},
  outbox:{state:'ok',reason:'empty',pending:0}
 }
};

test('4.2-C: estado saudável e sinais ainda desconhecidos não inventam incidentes',()=>{
 assert.deepEqual(operationalAlerts(base,''),[]);
 assert.deepEqual(operationalAlerts(null,''),[]);
 assert.deepEqual(operationalAlerts({...base,tenantLinks:'unknown'},''),[]);
 assert.deepEqual(operationalAlerts({
  ...base,operations:{
   maintenance:{state:'unknown',reason:'not_observed'},
   outbox:{state:'unknown',reason:'processing',pending:1}
  }
 },''),[]);
});

test('4.2-C: falha de API é alerta crítico, não vaza erro bruto potencialmente sensível',()=>{
 const alerts=operationalAlerts(null,'Erro com token SECRET e tag permanente');
 assert.equal(alerts.length,1);
 assert.deepEqual(alerts[0].id,'api-unavailable');
 assert.equal(alerts[0].severity,'critical');
 assert.equal(JSON.stringify(alerts).includes('SECRET'),false);
 assert.equal(JSON.stringify(alerts).includes('tag permanente'),false);
});

test('4.2-C: D1 e divergência de tenant são críticos e aparecem primeiro',()=>{
 const alerts=operationalAlerts({...base,database:'error',tenantLinks:'mismatch'},'');
 assert.deepEqual(alerts.map(x=>x.id),['d1-unavailable','tenant-links-mismatch']);
 assert.ok(alerts.every(x=>x.severity==='critical'));
});

test('4.2-C: Cron falho ou atrasado, e fila atrasada, geram avisos distintos',()=>{
 const failed=operationalAlerts({...base,operations:{
  maintenance:{state:'warning',reason:'failed'},
  outbox:{state:'warning',reason:'stalled',pending:120}
 }},'');
 assert.deepEqual(failed.map(x=>x.id),['maintenance-failed','outbox-stalled']);
 assert.ok(failed.every(x=>x.severity==='warning'));
 const late=operationalAlerts({...base,operations:{
  maintenance:{state:'warning',reason:'overdue'},
  outbox:{state:'ok',reason:'empty',pending:0}
 }},'');
 assert.deepEqual(late.map(x=>x.id),['maintenance-overdue']);
 assert.ok(failed[1].action.includes('não exclua a fila'));
});

test('4.2-C: alertas não repetem enquanto condição persiste; recuperação permite rearmar',()=>{
 const initial=operationalAlerts({...base,tenantLinks:'mismatch'},'');
 const seen=new Set<string>();
 assert.deepEqual(newlyActiveAlertIds(initial,seen),['tenant-links-mismatch']);
 seen.add('tenant-links-mismatch');
 assert.deepEqual(newlyActiveAlertIds(initial,seen),[]);
 const resolved=operationalAlerts(base,'');
 const stillPresent=new Set(resolved.map(x=>x.id));
 for(const id of seen)if(!stillPresent.has(id))seen.delete(id);
 assert.deepEqual(newlyActiveAlertIds(initial,seen),['tenant-links-mismatch']);
});

test('4.2-C: UI exige ação explícita e não habilita notificações por padrão',()=>{
 assert.match(panel,/useState<'off'\|'enabled'\|'blocked'\|'unsupported'>/);
 assert.match(panel,/Notification\.requestPermission\(\)/);
 assert.match(panel,/onClick=\{\(\)=>void toggleNotifications\(\)\}/);
 assert.match(panel,/notifications==='enabled'/);
 assert.match(panel,/new Notification\('Orquestra Restaurante · '/);
 assert.match(panel,/notified\.current\.add\(id\)/);
 assert.match(panel,/for\(const id of notified\.current\)if\(!activeIds\.has\(id\)\)notified\.current\.delete\(id\)/);
 assert.match(panel,/document\.visibilityState==='hidden'/);
 assert.match(panel,/INTERVAL_MS=5\*60\*1000/);
 assert.match(panel,/alertas 24h/);
 assert.match(panel,/não envia e-mails nem alertas com o navegador fechado/);
 assert.match(panel,/className="admin-op-alert-panel"/);
 assert.match(css,/\.admin-portal \.admin-op-alert-panel\{/);
 assert.match(css,/\.admin-portal \.admin-op-alert-panel button:focus-visible/);
 assert.equal(manifest.protections.externalMonitoringEnabled,false);
 assert.equal(manifest.protections.paidObservabilityEnabled,false);
});

test('4.2-C: avisos dependem somente de API existente sob autenticação MFA',()=>{
 const auth=worker.indexOf("if(p.startsWith('/api/v1/admin/'))");
 const system=worker.indexOf("if(m==='GET'&&p==='/api/v1/admin/system-status')");
 assert.ok(auth>0&&system>auth);
 assert.match(worker.slice(auth,system),/const admin=await adminAuth\(req,db\)/);
 assert.match(panel,/api<AdminSystemStatusData>\('\/admin\/system-status'\)/);
 assert.doesNotMatch(rules,/fetch\(|localStorage|navigator\.sendBeacon|WebSocket|https?:\/\//);
});
