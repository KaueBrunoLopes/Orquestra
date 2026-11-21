import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const admin=readFileSync(new URL('../../../apps/web/src/admin/Admin.tsx',import.meta.url),'utf8');
const support=readFileSync(new URL('../../../apps/web/src/admin/AdminSupportPanel.tsx',import.meta.url),'utf8');
const catalog=readFileSync(new URL('../../../apps/web/src/admin/AdminRestaurantCatalog.tsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../../../apps/web/src/style.css',import.meta.url),'utf8');

test('Admin Início: colunas independentes evitam espaço vazio por alinhamento de linhas',()=>{
 assert.doesNotMatch(admin,/<h2>Restaurantes cadastrados<\/h2>/);
 const start=admin.indexOf('!selected&&<div className="admin-home-columns"');
 const primary=admin.indexOf('className="admin-home-primary"',start);
 const table=admin.indexOf('<AdminRestaurantCatalog',primary);
 const recent=admin.indexOf('<AdminRecentActivity',table);
 const contact=admin.indexOf('<AdminTooruContactEditor',recent);
 const secondary=admin.indexOf('className="admin-home-secondary"',contact);
 const registration=admin.indexOf('className="panel admin-home-registration" id="admin-create-restaurant"',secondary);
 const diagnostics=admin.indexOf('<AdminSystemStatus/>',registration);
 const tools=admin.indexOf('<AdminSupportTools',diagnostics);
 assert.ok(start>=0&&primary>start&&table>primary&&recent>table&&contact>recent&&
  secondary>contact&&registration>secondary&&diagnostics>registration&&tools>diagnostics);
 for(const needle of ['<AdminRestaurantCatalog','<AdminRecentActivity','<AdminSystemStatus/>',
  '<AdminSupportTools','<AdminTooruContactEditor','id="admin-create-restaurant"'])
  assert.equal(admin.split(needle).length,2,'card duplicado: '+needle);
 assert.doesNotMatch(admin,/!selected&&<AdminSupportPanel/);
});

test('Admin Início: cards reutilizados preservam auditoria, ações e MFA',()=>{
 assert.match(support,/export function AdminRecentActivity/);
 assert.match(support,/export function AdminSupportTools/);
 assert.match(support,/export function AdminSupportPanel/);
 assert.match(support,/onClick=\{onRefresh\}/);
 assert.match(support,/onClick=\{onOpenAudit\}/);
 assert.match(support,/onClick=\{onOpenRecovery\}/);
 assert.match(admin,/onOpenAudit=\{\(\)=>openAdminDetail\(auditDetailsRef\)\}/);
 assert.match(admin,/onOpenRecovery=\{\(\)=>openAdminDetail\(recoveryDetailsRef\)\}/);
 assert.match(admin,/form onSubmit=\{createRestaurant\}/);
 for(const field of ['value={name}','value={slug}','value={creationTz}','Criar em preparação'])
  assert.ok(admin.includes(field),field);
 assert.doesNotMatch(catalog,/href="#admin-create-restaurant"|className="admin-catalog-create"/);
 assert.match(admin,/onSelect=\{\(restaurant:CatalogRestaurant\)=>\{/);
 assert.match(admin,/selectRestaurant\(restaurant.id\)/);
});

test('Admin Início: layout fluido com cartões independentes e ordem mobile definida',()=>{
 assert.match(css,/\.admin-portal \.admin-home-columns\{\s*display:grid/);
 assert.match(css,/grid-template-columns:minmax\(0,1\.55fr\) minmax\(360px,\.94fr\)/);
 assert.match(css,/\.admin-home-columns>\.admin-home-primary,[\s\S]*?\.admin-home-columns>\.admin-home-secondary\{[\s\S]*?flex-direction:column/);
 assert.match(css,/@media\(max-width:1350px\)/);
 assert.match(css,/\.admin-home-columns \.admin-catalog\{order:1/);
 assert.match(css,/\.admin-home-columns \.admin-home-registration\{order:2/);
 assert.match(css,/\.admin-home-columns \.admin-system-card\{order:4/);
 assert.match(css,/\.admin-portal \.admin-catalog-table-wrap\{overflow-x:auto/);
 assert.match(css,/\.admin-home-columns :is\(a,button,input,select,summary\):focus-visible/);
 assert.doesNotMatch(css,/\.client-app \.admin-home-columns/);
});
