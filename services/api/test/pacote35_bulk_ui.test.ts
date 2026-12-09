import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const ui=readFileSync(new URL('../../../apps/web/src/restaurante/Restaurante.tsx',import.meta.url),'utf8');
const api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');

test('P3.5: duplo OK obrigatório e cancelamento não chegam à API',()=>{
 const start=ui.indexOf('async function releaseAllTables(){');
 const end=ui.indexOf('async function loadHistory()',start);
 assert.ok(start>0&&end>start);
 const handler=ui.slice(start,end);
 const confirmOne=handler.indexOf("if(!await askConfirm(`1/2");
 const confirmTwo=handler.indexOf("if(!await askConfirm('2/2");
 const post=handler.indexOf("await post<{released:number}>('/restaurant/tables/manager-release'");
 assert.ok(confirmOne>=0&&confirmTwo>confirmOne&&post>confirmTwo);
 assert.match(handler,/\)\)return;/);
 assert.match(handler,/occupancyIds:ids,reason,confirmation:'RELEASE_WITHOUT_SETTLEMENT',idempotencyKey:makeIdempotency\(\)/);
 assert.match(handler,/const reason=window\.prompt\([^\n]+if\(!reason\)return;/);
 assert.match(handler,/const ids=\(data\?\.tables\?\?\[\]\)\.flatMap/);
 assert.match(handler,/const count=ids\.length;/);
 assert.match(handler,/if\(!count\)\{showActionNotice\('Não há mesas ocupadas para liberar\.'\);return;/);
 assert.match(ui,/disabled=\{busy\|\|!data\} onClick=\{\(\)=>void releaseAllTables\(\)\}/);
});
test('P3.5: API obriga confirmação, tenant autenticado e token de operação único',()=>{
 const at=api.indexOf("if(m==='POST'&&p==='/api/v1/restaurant/tables/release-all'){");
 const end=api.indexOf(" matched=p.match(/^\\/api\\/v1\\/restaurant\\/tables",at);
 assert.ok(at>0&&end>at);
 const block=api.slice(at,end);
 assert.match(block,/const auth=await restaurantAuth\(req,db\),body=await readBody\(req\)/);
 assert.match(block,/if\(body\.confirmation!=='RELEASE_ALL_TABLES'\)fail\(422,/);
 assert.match(block,/await throttle\(db,'bulk-release'/);
 assert.match(block,/const at=now\(\),marker='TABLES_BULK_RELEASED:'\+randomId\('op_'\)/);
 assert.match(block,/INSERT INTO audit_logs/);
 assert.match(block,/newEvent\(db,auth\.restaurant_id,'sync.required'/);
 assert.match(block,/UPDATE client_sessions SET revoked_at/);
 assert.match(block,/return json\(\{released,tableReleased:released>0\}\)/);
});
