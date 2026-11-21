import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ADMIN_TENANT_LINKS_SQL,tenantLinkStatus} from '../src/adminSystemStatus.ts';

const api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
const admin=readFileSync(new URL('../../../apps/web/src/admin/Admin.tsx',import.meta.url),'utf8');
const panel=readFileSync(new URL('../../../apps/web/src/admin/AdminSystemStatus.tsx',import.meta.url),'utf8');
const catalog=readFileSync(new URL('../../../apps/web/src/admin/AdminRestaurantCatalog.tsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../../../apps/web/src/style.css',import.meta.url),'utf8');
const row={orphan_tables:0,mismatched_tags:0,mismatched_sessions:0,mismatched_requests:0,mismatched_quick_requests:0,mismatched_quick_participants:0,orphan_quick_catalog:0};

test('Monitor: resultado desconhecido nunca é convertido em aprovação de isolamento',()=>{
 assert.equal(tenantLinkStatus(row),'ok');
 for(const key of Object.keys(row))assert.equal(tenantLinkStatus({...row,[key]:1}),'mismatch');
 assert.equal(tenantLinkStatus({...row,mismatched_tags:undefined}),'unknown');
 assert.equal(tenantLinkStatus(null),'unknown');
 assert.equal(tenantLinkStatus({...row,orphan_tables:'0'}),'unknown');
 assert.match(ADMIN_TENANT_LINKS_SQL,/FROM nfc_tags n LEFT JOIN tables t/);
 assert.match(ADMIN_TENANT_LINKS_SQL,/FROM service_requests q LEFT JOIN table_sessions s/);
 assert.match(ADMIN_TENANT_LINKS_SQL,/FROM quick_requests q LEFT JOIN table_sessions s/);
});
test('Monitor: endpoint atrás do MFA, consultas read-only e dados sem identificação',()=>{
 const guard=api.indexOf("if(p.startsWith('/api/v1/admin/'))");
 const auth=api.indexOf('const admin=await adminAuth(req,db)',guard);
 const route=api.indexOf("if(m==='GET'&&p==='/api/v1/admin/system-status')");
 assert.ok(guard>0&&auth>guard&&route>auth);
 const body=api.slice(route,api.indexOf("if(m==='GET'&&p==='/api/v1/admin/overview')",route));
 assert.match(body,/SELECT 1 AS ready/);
 assert.match(body,/ADMIN_TENANT_LINKS_SQL/);
 assert.match(body,/tenantLinkStatus/);
 assert.match(body,/lgpdAssessment:'not_assessed'/);
 assert.match(body,/database,tenantLinks/);
 assert.doesNotMatch(body,/INSERT |UPDATE |DELETE |ALTER TABLE|DROP TABLE/i);
});
test('Monitor: atualização periódica só com Início visível e sem afirmações LGPD',()=>{
 assert.match(panel,/INTERVAL_MS=5\*60\*1000/);
 assert.match(panel,/document.visibilityState==='hidden'/);
 assert.match(panel,/document.addEventListener\('visibilitychange',visibility\)/);
 assert.match(panel,/window.clearInterval\(interval\)/);
 assert.match(panel,/request.current\+\+/);
 assert.match(panel,/api<AdminSystemStatusData>\('\/admin\/system-status'\)/);
 assert.match(panel,/Conformidade LGPD/);
 assert.match(panel,/badge="Não avaliada"/);
 assert.match(panel,/Não é monitoramento 24h|não é certificação de segurança/i);
 assert.match(admin,/!selected&&<div className="admin-home-columns"/);
 assert.match(admin,/<AdminSystemStatus\/>/);
 assert.match(css,/\.admin-portal \.admin-system-card/);
 assert.match(css,/\.admin-portal \.admin-support-right/);
});
test('Admin: Visão Geral apenas no Início, sem CTA duplicado no catálogo',()=>{
 assert.match(admin,/\{!selected&&<AdminOverview data=\{overview\}/);
 assert.match(admin,/\{!selected&&<div className="admin-home-columns"/);
 assert.match(admin,/id="admin-create-restaurant"/);
 assert.doesNotMatch(catalog,/className="admin-catalog-create"|href="#admin-create-restaurant"/);
 assert.match(catalog,/onSelect\(restaurant\)/);
 assert.match(catalog,/onQuery\(e.target.value\)/);
});
