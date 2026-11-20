import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
 adminCatalogFilters,adminCatalogTotal,ADMIN_CATALOG_PAGE_SIZE,
 ADMIN_CATALOG_COUNT_SQL,ADMIN_CATALOG_ROWS_SQL
} from '../src/adminCatalog.ts';

test('A3: paginação limitada e filtros validados na borda',()=>{
 const f=adminCatalogFilters(new URLSearchParams({query:'  Café  ',status:'ACTIVE',page:'2'}));
 assert.equal(f.query,'Café');
 assert.equal(f.status,'ACTIVE');
 assert.equal(f.page,2);
 assert.equal(f.pageSize,10);
 assert.equal(f.offset,20);
 assert.deepEqual(f.binds,['Café','%Café%','%Café%','ACTIVE','ACTIVE']);
 assert.equal(ADMIN_CATALOG_PAGE_SIZE,10);
 for(const data of [{page:'-1'},{page:'1.1'},{page:'10001'},{status:'EXPIRED'},{query:'x'.repeat(81)}]){
  assert.throws(()=>adminCatalogFilters(new URLSearchParams(data)),/INVALID_CATALOG_FILTER/);
 }
 assert.equal(adminCatalogTotal({total:209}),209);
 assert.throws(()=>adminCatalogTotal({total:-1}));
});
test('A3: LIKE escapa porcentagem, sublinhado e barra em busca literal',()=>{
 const f=adminCatalogFilters(new URLSearchParams({query:'A%_\\B'}));
 assert.equal(f.binds[1],'%A\\%\\_\\\\B%');
 assert.match(ADMIN_CATALOG_COUNT_SQL,/COUNT\(\*\)/);
 assert.match(ADMIN_CATALOG_ROWS_SQL,/LIMIT \? OFFSET \?/);
 assert.match(ADMIN_CATALOG_ROWS_SQL,/ORDER BY r.name COLLATE NOCASE,r.id/);
 assert.match(ADMIN_CATALOG_ROWS_SQL,/AS table_count/);
});
test('A3: endpoint no bloco MFA e interface restrita ao início do Admin',()=>{
 const api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
 const admin=readFileSync(new URL('../../../apps/web/src/admin/Admin.tsx',import.meta.url),'utf8');
 const component=readFileSync(new URL('../../../apps/web/src/admin/AdminRestaurantCatalog.tsx',import.meta.url),'utf8');
 const css=readFileSync(new URL('../../../apps/web/src/style.css',import.meta.url),'utf8');
 const guard=api.indexOf("if(p.startsWith('/api/v1/admin/'))");
 const auth=api.indexOf('const admin=await adminAuth(req,db)',guard);
 const route=api.indexOf("if(m==='GET'&&p==='/api/v1/admin/restaurants/catalog')");
 assert.ok(guard>0&&auth>guard&&route>auth,'rota protegida por MFA');
 assert.match(api,/adminCatalogFilters\(new URL\(req.url\).searchParams\)/);
 assert.match(api,/ADMIN_CATALOG_COUNT_SQL/);
 assert.match(api,/ADMIN_CATALOG_ROWS_SQL/);
 assert.match(admin,/!selected&&<div className="admin-home-manage-grid"/);
 assert.match(admin,/<AdminRestaurantCatalog data=\{catalogData\}/);
 assert.match(admin,/setRestaurants\(previous=>previous.some\(r=>r.id===restaurant.id\)/);
 assert.match(component,/type="search"/);
 assert.doesNotMatch(component,/Cadastrar restaurante|admin-catalog-create/);
 assert.match(component,/Gerenciar/);
 assert.match(component,/Mesas cadastradas/);
 assert.match(css,/\.admin-portal \.admin-catalog/);
 assert.doesNotMatch(css,/\.client-app \.admin-catalog/);
});


test('Miniatura da tabela usa o logo_url cadastrado, com ícone se ausente ou indisponível',()=>{
 const component=readFileSync(new URL('../../../apps/web/src/admin/AdminRestaurantCatalog.tsx',import.meta.url),'utf8');
 const css=readFileSync(new URL('../../../apps/web/src/style.css',import.meta.url),'utf8');
 const sql=ADMIN_CATALOG_ROWS_SQL;
 assert.match(sql,/r\.logo_url/,'catálogo fornece a mesma URL salva na marca do restaurante');
 assert.match(component,/logo_url:string\|null/);
 assert.match(component,/logoUrl=\{restaurant\.logo_url\}/);
 assert.match(component,/key=\{restaurant\.logo_url\?\?'none'\}/);
 assert.match(component,/const validUrl=typeof logoUrl==='string'&&/);
 assert.match(component,/src=\{logoUrl\} alt=""/);
 assert.match(component,/onError=\{\(\)=>setFailed\(true\)\}/);
 assert.match(component,/:\s*<Building2 size=\{18\} aria-hidden="true"\/>/);
 assert.match(component,/loading="lazy" decoding="async"/);
 assert.match(component,/referrerPolicy="no-referrer"/);
 assert.match(css,/\.admin-portal \.admin-catalog-business-logo\{[^}]*object-fit:contain/);
 assert.doesNotMatch(component,/logo_url\?\?['"]\/|https:\/\/example\.com/);
});
