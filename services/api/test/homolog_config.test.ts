import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';

const root=process.cwd();
const staging=readFileSync(join(root,'services/api/wrangler.homolog.toml'),'utf8');
const local=readFileSync(join(root,'services/api/wrangler.toml'),'utf8');
const get=(s:string,key:string)=>new RegExp('^'+key+'\\s*=\\s*"([^"]+)"','m').exec(s)?.[1];

test('Worker e D1 de homologacao ficam isolados da configuracao local',()=>{
 assert.equal(get(staging,'name'),'orquestra-homolog');
 assert.equal(get(staging,'database_name'),'orquestra-homolog-db');
 assert.equal(get(staging,'database_id'),'eb3fafcf-c853-40a1-8acb-38b5e9210284');
 assert.notEqual(get(staging,'name'),get(local,'name'));
 assert.notEqual(get(staging,'database_id'),get(local,'database_id'));
 assert.equal(get(staging,'ENVIRONMENT'),'homologation');
 assert.equal(get(staging,'APP_ORIGIN'),'https://orquestra-homolog.kauenegeko.workers.dev');
 assert.equal(get(staging,'PUBLIC_TAG_ORIGIN'),get(staging,'APP_ORIGIN'));
});

test('Todos os recursos de atendimento pertencem ao Worker de homologacao',()=>{
 assert.match(staging,/class_name = "RestaurantHub"/);
 assert.match(staging,/new_sqlite_classes = \["RestaurantHub"\]/);
 assert.match(staging,/migrations_dir = "\.\.\/\.\.\/database\/migrations"/);
 assert.match(staging,/run_worker_first = \["\/api\/\*"\]/);
 assert.match(staging,/workers_dev = true/);
 const ids=[...staging.matchAll(/namespace_id = "(\d+)"/g)].map(m=>m[1]);
 const localIds=[...local.matchAll(/namespace_id = "(\d+)"/g)].map(m=>m[1]);
 assert.equal(ids.length,2);
 assert.equal(new Set(ids).size,2);
 for(const id of ids)assert.ok(!localIds.includes(id));
});

test('Sem segredos no arquivo de configuracao versionado',()=>{
 assert.doesNotMatch(staging,/ADMIN_ENCRYPTION_KEY\s*=\s*"/);
 assert.doesNotMatch(staging,/TOORU_ADMIN_PASSWORD\s*=/);
 assert.doesNotMatch(staging,/account_id\s*=/);
});
