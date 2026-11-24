import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const path=fileURLToPath(new URL('./vertice_backup_homolog_encrypt.sh',import.meta.url));
const script=readFileSync(path,'utf8');
test('Vértice: backup é exclusivamente export homolog, sem operações mutantes',()=>{
 assert.match(script,/DB="orquestra-homolog-db"/);
 assert.match(script,/EXPECTED_ID="eb3fafcf-c853-40a1-8acb-38b5e9210284"/);
 assert.match(script,/VERTICE_BACKUP_HOMOLOG_CONFIRM/);
 assert.match(script,/npx --no-install wrangler d1 export/);
 assert.doesNotMatch(script,/npx\s+.*wrangler\s+d1\s+(?:execute|time-travel restore|migrations)/);
 assert.match(script,/gpg --batch --yes --trust-model always/);
 assert.match(script,/sha256sum/);
 assert.match(script,/rm -f "\$TEMP\/d1.sql"/);
});
test('Vértice: sem confirmação explícita, falha antes de D1 e GPG',()=>{
 const syntax=spawnSync('bash',['-n',path],{encoding:'utf8',timeout:3000});
 assert.equal(syntax.status,0,syntax.stderr);
 const out=spawnSync('bash',[path],{
  env:{...process.env,VERTICE_BACKUP_HOMOLOG_CONFIRM:'',
   VERTICE_BACKUP_GPG_RECIPIENT:'',VERTICE_BACKUP_DIRECTORY:''},
  encoding:'utf8',timeout:3000
 });
 assert.equal(out.status,2);
 assert.match(out.stdout,/BLOQUEADO/);
 assert.doesNotMatch(out.stdout,/sql|token|bookmark/i);
});
