import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
 parseSecretNames,parseSafeCounts,calculatePlan,checkStaticGuards
} from './activate_customer_identity_homolog_once.mjs';

const config=readFileSync(new URL('../services/api/wrangler.homolog.toml',import.meta.url),'utf8');
const manifest=JSON.parse(readFileSync(new URL('../ops/launch-evidence42d.json',import.meta.url),'utf8'));
const env={
 ORQUESTRA_ACTIVATE_CUSTOMER_IDENTITY:'once',
 GITHUB_REF:'refs/heads/chore/homolog-cloudflare',
 GITHUB_REPOSITORY:'KaueBrunoLopes/Orquestra',
 CLOUDFLARE_API_TOKEN:'synthetic-token-long-enough',
 CLOUDFLARE_ACCOUNT_ID:'synthetic-account-for-test'
};

test('3.9-E: plano só provisiona novos secrets sem sobrescrever chave existente',()=>{
 const old=new Set(['CUSTOMER_DATA_KEY','ADMIN_ENCRYPTION_KEY']);
 assert.deepEqual(calculatePlan(old,{customerCount:0,enabledCount:0}),{createKey:false,addLegalFlag:true});
 assert.deepEqual(calculatePlan(new Set(),{customerCount:0,enabledCount:0}),{createKey:true,addLegalFlag:true});
 assert.deepEqual(calculatePlan(new Set(['CUSTOMER_DATA_KEY','CUSTOMER_IDENTITY_LEGAL_APPROVED']),{customerCount:0,enabledCount:0}),{createKey:false,addLegalFlag:false});
 assert.throws(()=>calculatePlan(old,{customerCount:1,enabledCount:0}),/ALREADY_HAS_DATA/);
 assert.throws(()=>calculatePlan(old,{customerCount:0,enabledCount:1}),/ALREADY_HAS_DATA/);
});

test('3.9-E: analisar respostas estritas do Wrangler sem revelar dados pessoais',()=>{
 const list='[{"name":"CUSTOMER_DATA_KEY","type":"secret_text"},{"name":"OTHER","type":"secret_text"}]';
 assert.equal(parseSecretNames(list).has('CUSTOMER_DATA_KEY'),true);
 assert.throws(()=>parseSecretNames('{"secrets":[]}'),/SECRET_LIST_INVALID/);
 assert.throws(()=>parseSecretNames('[{"value":"secret"}]'),/SECRET_LIST_INVALID/);
 assert.deepEqual(parseSafeCounts('[{"results":[{"customer_count":0,"enabled_count":0}],"success":true}]'),{customerCount:0,enabledCount:0});
 for(const value of [
  '{"success":false,"results":[{"customer_count":0,"enabled_count":0}]}',
  '[{"results":[{"customer_count":0,"enabled_count":"0"}],"success":true}]',
  '[{"results":[{"customer_count":0,"enabled_count":1},{"customer_count":0,"enabled_count":0}],"success":true}]'
 ])assert.throws(()=>parseSafeCounts(value),/CUSTOMER_DB_CHECK_INVALID/);
});

test('3.9-E: protegida por branch, ambiente, aprovacão e sem liberar produção',()=>{
 assert.doesNotThrow(()=>checkStaticGuards({config,manifest,env}));
 assert.throws(()=>checkStaticGuards({config,manifest,env:{...env,GITHUB_REF:'refs/heads/main'}}),/NOT_AUTHORIZED/);
 assert.throws(()=>checkStaticGuards({config,manifest,env:{...env,GITHUB_REPOSITORY:'other/repo'}}),/REPOSITORY_MISMATCH/);
 assert.throws(()=>checkStaticGuards({config,manifest,env:{...env,ORQUESTRA_ACTIVATE_CUSTOMER_IDENTITY:'false'}}),/NOT_AUTHORIZED/);
 assert.throws(()=>checkStaticGuards({config:config.replace('orquestra-homolog-db','orquestra-production-db'),manifest,env}),/TARGET_MISMATCH/);
 const withoutApproval=structuredClone(manifest);
 withoutApproval.launchGates.customer_identity_privacy_signoff.approved=false;
 assert.throws(()=>checkStaticGuards({config,manifest:withoutApproval,env}),/LAUNCH_GATES_MISMATCH/);
 const released=structuredClone(manifest);released.releaseApproved=true;
 assert.throws(()=>checkStaticGuards({config,manifest:released,env}),/LAUNCH_GATES_MISMATCH/);
});

test('3.9-E: operação única atrelada ao título do merge; não altera WAF, produção nem D1 em escrita',()=>{
 const workflow=readFileSync(new URL('../.github/workflows/deploy-homolog.yml',import.meta.url),'utf8');
 assert.match(workflow,/startsWith\(github\.event\.head_commit\.message, 'ops\(3\.9-E\): ativar identificacao homolog - uso unico'\)/);
 assert.match(workflow,/ORQUESTRA_ACTIVATE_CUSTOMER_IDENTITY: "once"/);
 const script=readFileSync(new URL('./activate_customer_identity_homolog_once.mjs',import.meta.url),'utf8');
 assert.match(script,/randomBytes\(32\)\.toString\('base64url'\)/);
 assert.match(script,/secret','bulk/);
 assert.match(script,/d1','execute',DATABASE,'--remote','--json'/);
 assert.match(script,/SELECT \(SELECT COUNT\(\*\) FROM restaurant_customers\)/);
 assert.doesNotMatch(script,/d1','export|d1','time-travel','restore/);
 assert.doesNotMatch(script,/console\.log\(payload/);
});
