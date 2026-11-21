import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const admin=readFileSync(new URL('../../../apps/web/src/admin/Admin.tsx',import.meta.url),'utf8');
const support=readFileSync(new URL('../../../apps/web/src/admin/AdminSupportPanel.tsx',import.meta.url),'utf8');
const catalog=readFileSync(new URL('../../../apps/web/src/admin/AdminRestaurantCatalog.tsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../../../apps/web/src/admin/adminSections.css',import.meta.url),'utf8');

test('Admin: três telas realmente separadas, sem blocos cruzados ou duplicados',()=>{
 const management=admin.indexOf("!selected&&adminSection==='home'&&<section");
 const analytics=admin.indexOf("!selected&&adminSection==='analytics'&&<section");
 const settings=admin.indexOf("!selected&&adminSection==='settings'&&<section");
 const alert=admin.indexOf('{error&&<div className="notice error"',settings);
 assert.ok(management>0&&analytics>management&&settings>analytics&&alert>settings);
 const home=admin.slice(management,analytics);
 const analyticsPage=admin.slice(analytics,settings);
 const settingsPage=admin.slice(settings,alert);
 assert.match(home,/<AdminOverview/);
 assert.match(home,/<AdminRestaurantCatalog/);
 assert.doesNotMatch(home,/<AdminSystemStatus|<AdminTooruContactEditor|<AdminSupportTools/);
 assert.match(analyticsPage,/<AdminSystemStatus/);
 assert.match(analyticsPage,/<AdminRecentActivity/);
 assert.doesNotMatch(analyticsPage,/<AdminRestaurantCatalog|<AdminTooruContactEditor/);
 assert.match(settingsPage,/<AdminTooruContactEditor/);
 assert.match(settingsPage,/<AdminSupportTools/);
 assert.match(settingsPage,/id="admin-create-restaurant"/);
 assert.doesNotMatch(settingsPage,/<AdminSystemStatus|<AdminRestaurantCatalog/);
 for(const needle of ['<AdminRestaurantCatalog','<AdminRecentActivity','<AdminSystemStatus/>',
  '<AdminSupportTools','<AdminTooruContactEditor','id="admin-create-restaurant"'])
  assert.equal(admin.split(needle).length,2,'card duplicado: '+needle);
});
test('Admin: sidebar com três opções e restaurantes recolhidos por padrão',()=>{
 for(const key of ['home','analytics','settings'])
  assert.match(admin,new RegExp("adminSection==='"+key+"'"));
 for(const label of ['Gestão de restaurantes','System Analytics','Configurações'])
  assert.ok(admin.includes('>'+label+'</button>')||admin.includes('>'+label+'</button>'));
 assert.match(admin,/const \[restaurantsExpanded,setRestaurantsExpanded\]=useState\(false\)/);
 assert.match(admin,/className=\{'admin-restaurants-disclosure '/);
 assert.match(admin,/aria-expanded=\{restaurantsExpanded\}/);
 assert.match(admin,/aria-controls="admin-sidebar-restaurants"/);
 assert.match(admin,/hidden=\{!restaurantsExpanded\}/);
 assert.match(admin,/onClick=\{\(\)=>setRestaurantsExpanded\(expanded=>!expanded\)\}/);
 assert.match(admin,/setSelected\(id\)/);
 assert.match(admin,/onClick=\{\(\)=>selectRestaurant\(r.id\)\}/);
});
test('Admin: tela Analytics contém auditoria/MFA e recuperação somente em Configurações',()=>{
 assert.match(support,/export function AdminRecentActivity/);
 assert.match(support,/export function AdminSupportTools/);
 assert.match(support,/onClick=\{onOpenAudit\}/);
 assert.match(support,/onClick=\{onOpenRecovery\}/);
 assert.match(admin,/onOpenAudit=\{openAuditPage\}/);
 assert.match(admin,/onOpenRecovery=\{openRecoveryPage\}/);
 assert.match(admin,/hidden=\{!!selected\|\|adminSection!=='analytics'\}/);
 assert.match(admin,/hidden=\{!!selected\|\|adminSection!=='settings'\}/);
 assert.match(admin,/form onSubmit=\{createRestaurant\}/);
 for(const field of ['value={name}','value={slug}','value={creationTz}','Criar em preparação'])
  assert.ok(admin.includes(field),field);
 assert.match(admin,/function openAdminSection\(next:AdminSection\)/);
 assert.match(admin,/hasUnsavedEdits/);
 assert.match(admin,/tooruContactDirty/);
 assert.doesNotMatch(catalog,/href="#admin-create-restaurant"|className="admin-catalog-create"/);
});
test('Admin: responsividade, tema escuro e acesso ao catálogo sem CPU em background',()=>{
 assert.match(css,/\.admin-portal \.admin-analytics-columns/);
 assert.match(css,/\.admin-portal \.admin-settings-columns/);
 assert.match(css,/\.admin-portal \.admin-sidebar-content\[hidden\]/);
 assert.match(css,/\.admin-portal\[data-admin-theme="dark"\] \.admin-catalog-activity/);
 assert.match(css,/@media\(max-width:1200px\)/);
 assert.match(css,/@media\(max-width:800px\)/);
 assert.match(admin,/document\.visibilityState==='visible'/);
 assert.match(admin,/5\*60\*1000/);
 assert.doesNotMatch(admin,/setInterval\([^\n]*loadStatusForEveryRestaurant/);
 assert.doesNotMatch(css,/\.client-app\s/);
});
