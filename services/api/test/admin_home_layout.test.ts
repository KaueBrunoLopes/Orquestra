import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const admin=readFileSync(new URL('../../../apps/web/src/admin/Admin.tsx',import.meta.url),'utf8');
const catalog=readFileSync(new URL('../../../apps/web/src/admin/AdminRestaurantCatalog.tsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../../../apps/web/src/style.css',import.meta.url),'utf8');

test('Home do Admin: retirar quadro vazio e posicionar cadastro ao lado da tabela',()=>{
 assert.doesNotMatch(admin,/<h2>Restaurantes cadastrados<\/h2>/);
 const start=admin.indexOf('!selected&&<div className="admin-home-manage-grid"');
 const table=admin.indexOf('<AdminRestaurantCatalog',start);
 const registration=admin.indexOf('className="panel admin-home-registration" id="admin-create-restaurant"',start);
 const end=admin.indexOf('</div>}',registration);
 const support=admin.indexOf('!selected&&<AdminSupportPanel',end);
 assert.ok(start>=0&&table>start&&registration>table&&end>registration&&support>end,
  'catálogo e cadastro devem dividir o grid antes do suporte');
 assert.equal(admin.split('id="admin-create-restaurant"').length,2,'cadastro renderizado uma única vez');
 assert.equal(admin.split('<AdminRestaurantCatalog').length,2,'tabela renderizada uma única vez');
});
test('Cadastro original e ação de acesso continuam funcionais',()=>{
 assert.match(admin,/form onSubmit=\{createRestaurant\}/);
 for(const field of ['value={name}','value={slug}','value={creationTz}','Criar em preparação']){
  assert.ok(admin.includes(field),field);
 }
 assert.doesNotMatch(catalog,/href="#admin-create-restaurant"|className="admin-catalog-create"/);
 assert.match(admin,/id="admin-create-restaurant"/);
 assert.match(admin,/onSelect=\{\(restaurant:CatalogRestaurant\)=>\{/);
 assert.match(admin,/selectRestaurant\(restaurant.id\)/);
});
test('Layout responsivo preserva a tabela legível com rolagem sem cortar o formulário',()=>{
 assert.match(css,/\.admin-portal \.admin-home-manage-grid\{\s*display:grid/);
 assert.match(css,/grid-template-columns:minmax\(0,1\.85fr\) minmax\(300px,\.95fr\)/);
 assert.match(css,/@media\(max-width:1279px\)\{[\s\S]*?\.admin-portal \.admin-home-manage-grid\{grid-template-columns:minmax\(0,1fr\)/);
 assert.match(css,/\.admin-portal \.admin-catalog-table-wrap\{overflow-x:auto/);
 assert.match(css,/\.admin-portal \.admin-home-registration :is\(input,select,button\):focus-visible/);
 assert.doesNotMatch(css,/\.client-app \.admin-home-manage-grid/);
});
