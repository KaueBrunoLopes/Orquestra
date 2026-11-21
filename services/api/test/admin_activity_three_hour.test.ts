import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {restaurantActivity,lastRequestLabel,RESTAURANT_IDLE_HOURS,RESTAURANT_IDLE_MS}
 from '../../../apps/web/src/admin/restaurantActivity.ts';
import {ADMIN_CATALOG_ROWS_SQL,ADMIN_CATALOG_PAGE_SIZE} from '../src/adminCatalog.ts';

const at='2026-11-21T20:00:00.000Z';
function ago(milliseconds:number){return new Date(Date.parse(at)-milliseconds).toISOString();}
test('Atividade do restaurante: 3 horas sem chamado -> inativo; não altera status do cadastro',()=>{
 assert.equal(RESTAURANT_IDLE_HOURS,3);
 assert.equal(RESTAURANT_IDLE_MS,10800000);
 assert.equal(restaurantActivity('ACTIVE',ago(2*3600000),at),'IN_SERVICE');
 assert.equal(restaurantActivity('ACTIVE',ago(RESTAURANT_IDLE_MS-1),at),'IN_SERVICE');
 assert.equal(restaurantActivity('ACTIVE',ago(RESTAURANT_IDLE_MS),at),'INACTIVE');
 assert.equal(restaurantActivity('ACTIVE',ago(RESTAURANT_IDLE_MS+1),at),'INACTIVE');
 assert.equal(restaurantActivity('ACTIVE',null,at),'INACTIVE');
 assert.equal(restaurantActivity('SUSPENDED',ago(10),at),'SUSPENDED');
 assert.equal(restaurantActivity('SUSPENDED',null,at),'SUSPENDED');
});
test('Atividade do restaurante: falhas de relógio, timestamps futuros e ausências explícitas',()=>{
 assert.equal(restaurantActivity('ACTIVE',at,'invalid'),'UNKNOWN');
 assert.equal(restaurantActivity('ACTIVE','invalid',at),'UNKNOWN');
 assert.equal(restaurantActivity('ACTIVE',new Date(Date.parse(at)+5*60000+1).toISOString(),at),'UNKNOWN');
 assert.equal(restaurantActivity('ACTIVE',new Date(Date.parse(at)+60000).toISOString(),at),'IN_SERVICE');
 assert.equal(lastRequestLabel(null),'Nenhum chamado no histórico disponível');
 assert.equal(lastRequestLabel('invalid'),'Data do último chamado indisponível');
 assert.match(lastRequestLabel(ago(60000)),/^Último chamado: /);
});
test('Atividade do restaurante: SQL sob MFA usa máximo de chamados de ambas as tabelas',()=>{
 const api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
 const catalog=readFileSync(new URL('../../../apps/web/src/admin/AdminRestaurantCatalog.tsx',import.meta.url),'utf8');
 const admin=readFileSync(new URL('../../../apps/web/src/admin/Admin.tsx',import.meta.url),'utf8');
 assert.match(ADMIN_CATALOG_ROWS_SQL,/MAX\(s\.created_at\) FROM service_requests s WHERE s\.restaurant_id=r\.id/);
 assert.match(ADMIN_CATALOG_ROWS_SQL,/MAX\(q\.created_at\) FROM quick_requests q WHERE q\.restaurant_id=r\.id/);
 assert.match(ADMIN_CATALOG_ROWS_SQL,/AS last_request_at/);
 assert.match(ADMIN_CATALOG_ROWS_SQL,/LIMIT \? OFFSET \?/);
 assert.equal(ADMIN_CATALOG_PAGE_SIZE,10);
 const guard=api.indexOf("if(p.startsWith('/api/v1/admin/'))");
 const auth=api.indexOf('const admin=await adminAuth(req,db)',guard);
 const route=api.indexOf("if(m==='GET'&&p==='/api/v1/admin/restaurants/catalog')");
 assert.ok(guard>=0&&auth>guard&&route>auth);
 assert.match(api,/totalPages:Math\.ceil\(total\/filters\.pageSize\),computedAt:now\(\)/);
 assert.match(catalog,/Atividade \(3h\)/);
 assert.match(catalog,/restaurantActivity\(restaurant\.status,restaurant\.last_request_at,data\?\.computedAt/);
 assert.match(catalog,/lastRequestLabel\(restaurant\.last_request_at\)/);
 assert.match(catalog,/Isso não significa que o restaurante está fechado ou offline/);
 assert.match(admin,/document\.visibilityState==='visible'/);
 assert.doesNotMatch(api,/UPDATE restaurants SET .*INACTIVE/);
});
