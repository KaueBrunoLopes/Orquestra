import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const admin=readFileSync(new URL('../../../apps/web/src/admin/Admin.tsx',import.meta.url),'utf8');
const styles=readFileSync(new URL('../../../apps/web/src/style.css',import.meta.url),'utf8');
const support=readFileSync(new URL('../../../apps/web/src/admin/AdminSupportPanel.tsx',import.meta.url),'utf8');

test('3.6-A1: estrutura acessível do Admin com tela inicial, estabelecimento e Portal do Restaurante',()=>{
 assert.match(admin,/className="portal admin-portal"/);
 assert.match(admin,/className="sidebar admin-sidebar"/);
 assert.match(admin,/aria-label="TOORU Soluções Empresariais"/);
 assert.match(admin,/SOLUÇÕES EMPRESARIAIS/);
 assert.match(admin,/className="admin-topbar"/);
 assert.match(admin,/adminSection==='home'\?'Gestão de restaurantes'/);
 assert.match(admin,/adminSection==='analytics'\?'Uso da plataforma'/);
 assert.match(admin,/className="admin-content"/);
 assert.match(admin,/className=\{!selected&&adminSection==='home'\?'active':''\}/);
 assert.match(admin,/onClick=\{\(\)=>openAdminSection\('home'\)\}/);
 assert.match(admin,/function selectRestaurant\(id:string\)/);
 assert.match(admin,/setSelected\(id\);setRestaurantTab\('brand'\)/);
 assert.match(admin,/restaurants\.map\(r=><button/);
 assert.match(admin,/aria-expanded=\{restaurantsExpanded\}/);
 assert.match(admin,/aria-current=\{selected===r\.id\?'page':undefined\}/);
 assert.match(support,/<a href="\/restaurante" target="_blank" rel="noopener noreferrer"/);
 assert.match(admin,/onClick=\{\(\)=>void logout\(\)\}/);
});
test('3.6-A1: autenticação e MFA preservados; sem funções decorativas não implementadas',()=>{
 const authGuard=admin.indexOf("if(logged!=='ready')return ");
 const shell=admin.indexOf('return <div className="portal admin-portal"');
 assert.ok(authGuard>0&&shell>authGuard,'O shell só aparece após autenticação MFA');
 assert.match(admin,/MFA ativo/);
 assert.match(admin,/Admin TOORU/);
 assert.doesNotMatch(admin,/onClick=\{\(\)=>void fake/);
 assert.doesNotMatch(admin,/href="#"/);
});
test('3.6-A1: CSS escopado no Admin; menu móvel, foco e movimento reduzido',()=>{
 assert.match(styles,/\.admin-portal\{[\s\S]*?grid-template-columns:270px minmax\(0,1fr\)/);
 assert.match(styles,/\.admin-portal \.admin-sidebar\{/);
 assert.match(styles,/\.admin-portal \.admin-main\{/);
 assert.match(styles,/\.admin-portal \.admin-topbar\{/);
 assert.match(styles,/\.admin-portal \.admin-content\{/);
 assert.match(styles,/@media\(max-width:860px\)\{[\s\S]*?\.admin-portal \.admin-sidebar\{/);
 assert.match(styles,/@media\(max-width:550px\)\{[\s\S]*?\.admin-portal \.admin-topbar\{/);
 assert.match(styles,/prefers-reduced-motion:reduce/);
 assert.match(styles,/\.admin-portal \.admin-quick-nav :focus-visible/);
 assert.match(styles,/\.admin-portal \.admin-sidebar-content\{display:block/);
});
