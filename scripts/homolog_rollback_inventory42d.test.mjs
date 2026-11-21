import test from 'node:test';
import assert from 'node:assert/strict';
import {CONFIG,assertTarget,inventoryFromJson,runInventory} from './homolog_rollback_inventory42d.mjs';
const valid=[
 'name = "orquestra-homolog"',
 'ENVIRONMENT = "homologation"',
 'database_name = "orquestra-homolog-db"',
 'database_id = "eb3fafcf-c853-40a1-8acb-38b5e9210284"'
].join('\n');
test('R04 inventário read-only não aceita config de produção ou DB diverso',()=>{
 assertTarget(valid);
 assert.equal(CONFIG,'services/api/wrangler.homolog.toml');
 assert.throws(()=>assertTarget(valid.replace('homologation','production')),/BLOCKED_TARGET/);
 assert.throws(()=>assertTarget(valid.replace('orquestra-homolog','orquestra-production')),/BLOCKED_TARGET/);
});
test('R04 inventário usa unicamente deployments list --json sem rollback',()=>{
 let args;
 const value=runInventory({config:valid,run:input=>{
  args=input;
  return JSON.stringify({deployments:[{id:'id_secret_1'},{id:'id_secret_2'}]});
 }});
 assert.equal(value.status,'HISTORY_AVAILABLE');
 assert.equal(value.count,2);
 assert.deepEqual(args,['--no-install','wrangler','deployments','list','--config',CONFIG,'--json']);
 assert.doesNotMatch(JSON.stringify(args),/rollback|versions deploy|restore|d1 execute/);
 assert.doesNotMatch(JSON.stringify(value),/id_secret/);
});
test('R04 inventário: histórico ausente/ilegível/permissão negada não declara rollback aprovado',()=>{
 assert.deepEqual(inventoryFromJson('{broken'),{status:'UNKNOWN',count:null});
 assert.deepEqual(inventoryFromJson('{}'),{status:'UNKNOWN',count:null});
 assert.equal(inventoryFromJson('[]').status,'INSUFFICIENT_HISTORY');
 assert.equal(runInventory({config:valid,run:()=>{throw Error('AUTH_SECRET!');}}).status,'UNKNOWN');
});
