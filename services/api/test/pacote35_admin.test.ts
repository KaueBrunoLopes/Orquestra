import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const admin=readFileSync(new URL('../../../apps/web/src/admin/Admin.tsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../../../apps/web/src/style.css',import.meta.url),'utf8');

test('3.5 Admin: Início retorna ao painel principal sem logout ou reload',()=>{
 assert.match(admin,/aria-label="Navegação administrativa"/);
 assert.match(admin,/className=\{!selected&&adminSection==='home'\?'active':''\}/);
 assert.match(admin,/aria-current=\{!selected&&adminSection==='home'\?'page':undefined\}/);
 assert.match(admin,/onClick=\{\(\)=>\{selectRestaurant\(''\);\}\}/);
 assert.match(admin,/function selectRestaurant\(id:string\)/);
 assert.match(admin,/setSelected\(id\);setRestaurantTab\('brand'\)/);
 assert.match(admin,/!selected&&adminSection==='home'/);
});
test('3.5 Admin: portal operacional abre em outra aba, sem token ou autenticação compartilhada',()=>{
 assert.match(admin,/<a href="\/restaurante" target="_blank" rel="noopener noreferrer"/);
 assert.match(admin,/aria-label="Abrir Portal do Restaurante em uma nova aba"/);
 assert.doesNotMatch(admin,/href="\/restaurante\?[^"]+"/);
});
test('3.5 Admin: atalhos e restaurantes navegáveis no mobile e com foco de teclado',()=>{
 assert.match(css,/\.nav button,\.nav a,\.restaurant-nav/);
 assert.match(css,/\.admin-quick-nav :focus-visible/);
 assert.match(css,/@media\(max-width:860px\)\{\.admin-quick-nav/);
 assert.match(css,/\.admin-sidebar-content\{display:block/);
 assert.match(admin,/className="sidebar-content admin-sidebar-content"/);
});
