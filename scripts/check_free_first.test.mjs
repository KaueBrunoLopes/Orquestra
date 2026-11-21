import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {evaluateFreePolicy,evaluateRepository} from './check_free_first.mjs';

const read=(p)=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const fixture=()=>{
 const data={
  policy:JSON.parse(read('ops/free-first-policy.json')),
  homolog:read('services/api/wrangler.homolog.toml'),
  ci:read('.github/workflows/ci.yml'),
  deploy:read('.github/workflows/deploy-homolog.yml'),
  ignore:read('.gitignore')
 };
 return structuredClone(data);
};

test('4.2-B: política Free intacta, sem recursos pagos e sem export remoto no deploy',()=>{
 assert.deepEqual(evaluateRepository(),[]);
 assert.deepEqual(evaluateFreePolicy(fixture()),[]);
});

test('4.2-B: não habilitar backups automáticos nem plano pago sem aprovação',()=>{
 const modified=fixture();
 modified.policy.protections.automaticRemoteExportEnabled=true;
 modified.policy.futureUpgrade.authorizedByOwner=true;
 modified.policy.activePlan='paid';
 const issues=evaluateFreePolicy(modified);
 assert.ok(issues.length>=3,issues.join('\n'));
});

test('4.2-B: CI não pode conter restore ou export remoto',()=>{
 const modified=fixture();
 modified.deploy+="\n  - run: npx wrangler d1 time-travel restore orquestra-homolog-db --timestamp=123\n";
 assert.ok(evaluateFreePolicy(modified).some(s=>/exportação, restore/.test(s)));
 const other=fixture();
 other.ci+="\n  - run: npx wrangler d1 export orquestra-homolog-db --remote --output=backup.sql\n";
 assert.ok(evaluateFreePolicy(other).some(s=>/exportação, restore/.test(s)));
});

test('4.2-B: não autorizar recursos extras na configuração Wrangler',()=>{
 const modified=fixture();
 modified.homolog+='\n[[r2_buckets]]\nbinding = "BACKUPS"\n';
 assert.ok(evaluateFreePolicy(modified).some(s=>/Bindings/.test(s)));
});

test('4.2-B: gatilhos e tipos de banco continuam nas dimensões do Free',()=>{
 const modified=fixture();
 modified.homolog=modified.homolog.replace('crons = ["0 * * * *"]','crons = ["* * * * *"]');
 assert.ok(evaluateFreePolicy(modified).some(s=>/Cron/.test(s)));
 const other=fixture();
 other.homolog+='\n[[d1_databases]]\nbinding = "BACKUP_DB"\n';
 assert.ok(evaluateFreePolicy(other).some(s=>/exatamente um banco/.test(s)));
});
