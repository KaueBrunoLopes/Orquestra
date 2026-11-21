import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const admin=readFileSync(new URL('../../../apps/web/src/admin/Admin.tsx',import.meta.url),'utf8');
const support=readFileSync(new URL('../../../apps/web/src/admin/AdminSupportPanel.tsx',import.meta.url),'utf8');
const api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
const css=readFileSync(new URL('../../../apps/web/src/style.css',import.meta.url),'utf8');

test('A4: nomes de ações mapeados com precisão e fallback identificável',()=>{
 assert.match(support,/RESTAURANT_SUSPENDED:'Restaurante suspenso'/);
 assert.match(support,/TAG_REPLACED:'Tag NFC substituída'/);
 assert.match(support,/return eventLabels\[action\]\?\?action\.replaceAll\('_',' '\)/);
});
test('A4: atividade somente após MFA e em Início, sem polling ou dependência de novas APIs',()=>{
 const guard=api.indexOf("if(p.startsWith('/api/v1/admin/'))");
 const auth=api.indexOf('const admin=await adminAuth(req,db)',guard);
 const audit=api.indexOf("if(m==='GET'&&p==='/api/v1/admin/audit-logs')");
 assert.ok(guard>0&&auth>guard&&audit>auth,'auditoria protegida por MFA');
 const query=api.slice(audit,api.indexOf('return json({logs:rows.slice(0,pageSize)',audit));
 assert.match(query,/ORDER BY l.occurred_at DESC,l.id DESC/);
 assert.match(query,/SELECT l.id,l.restaurant_id,r.name AS restaurant_name,l.actor_type,l.actor_ref,l.action/);
 assert.doesNotMatch(query,/SELECT\s+l\.\*/);
 assert.doesNotMatch(query,/l\.metadata/);
 assert.match(admin,/if\(logged!=='ready'\|\|selected\)return/);
 assert.match(admin,/api<\{logs:AdminAuditEvent\[\];page:number;hasMore:boolean\}>\('\/admin\/audit-logs\?page=0'\)/);
 assert.match(admin,/setRecentEvents\(result.logs.slice\(0,5\)\)/);
 assert.match(admin,/recentRequest.current\+\+/);
 assert.match(admin,/!selected&&<div className="admin-home-columns"/);
 assert.match(admin,/<AdminRecentActivity events=\{recentEvents\}/);
 assert.match(admin,/<AdminSupportTools onOpenAudit=/);
 assert.match(admin,/onRefresh=\{\(\)=>setRecentReload\(value=>value\+1\)\}/);
 assert.doesNotMatch(admin,/setInterval\(/);
});
test('A4: atalhos usam detalhes e rota existentes, sem ações de segurança decorativas',()=>{
 assert.match(admin,/id="admin-audit-details" ref=\{auditDetailsRef\}/);
 assert.match(admin,/id="admin-recovery-details" ref=\{recoveryDetailsRef\}/);
 assert.match(admin,/onOpenAudit=\{\(\)=>openAdminDetail\(auditDetailsRef\)\}/);
 assert.match(admin,/onOpenRecovery=\{\(\)=>openAdminDetail\(recoveryDetailsRef\)\}/);
 assert.match(support,/href="\/restaurante" target="_blank" rel="noopener noreferrer"/);
 assert.match(support,/MFA confirmado no login desta sessão administrativa/);
 assert.match(support,/não são aferidos por este painel/);
 assert.doesNotMatch(support,/100% operacional|LGPD conforme|WAF ativo|Backup protegido/);
 assert.match(support,/role="alert"/);
 assert.match(support,/Não há registros disponíveis/);
 assert.match(support,/dateTime=\{event.occurred_at\}/);
});
test('A4: estrutura premium e mobile escopados ao Admin, sem CSS em NFC/Restaurante',()=>{
 assert.match(css,/\.admin-portal \.admin-support-layout\{display:grid/);
 assert.match(css,/\.admin-portal \.admin-support-events/);
 assert.match(css,/\.admin-portal \.admin-support-links/);
 assert.match(css,/@media\(max-width:620px\)\{[\s\S]*?\.admin-portal \.admin-support-events/);
 assert.match(css,/\.admin-portal \.admin-support-details summary:focus-visible/);
});
