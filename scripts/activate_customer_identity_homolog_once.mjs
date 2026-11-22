/**
 * Vértice 3.9-E — ATIVAÇÃO ÚNICA E SEGURA DO MÓDULO NO WORKER DE HOMOLOGAÇÃO.
 *
 * Só executa sob o GitHub Actions da branch de homologação, após CI+deploy e
 * com aceite jurídico informado no manifesto. Não habilita nenhum restaurante.
 * Não lê conteúdo pessoal. Nunca mostra ou persiste a chave gerada.
 * Para dados reais, escrow/backup criptográfico exigem procedimento específico.
 */
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const CONFIG='services/api/wrangler.homolog.toml';
const WORKER='orquestra-homolog';
const DATABASE='orquestra-homolog-db';
const DB_UUID='eb3fafcf-c853-40a1-8acb-38b5e9210284';
const BRANCH='refs/heads/chore/homolog-cloudflare';

export function parseSecretNames(raw){
 const value=JSON.parse(raw);
 if(!Array.isArray(value)||!value.every(v=>v&&typeof v.name==='string'))throw Error('SECRET_LIST_INVALID');
 return new Set(value.map(v=>v.name));
}
export function parseSafeCounts(raw){
 const value=JSON.parse(raw);
 const results=Array.isArray(value)?value:[value];
 if(results.length!==1||results[0]?.success!==true||!Array.isArray(results[0]?.results)||results[0].results.length!==1)
  throw Error('CUSTOMER_DB_CHECK_INVALID');
 const row=results[0].results[0];
 if(!Number.isSafeInteger(row.customer_count)||row.customer_count<0||
    !Number.isSafeInteger(row.enabled_count)||row.enabled_count<0)throw Error('CUSTOMER_DB_CHECK_INVALID');
 return {customerCount:row.customer_count,enabledCount:row.enabled_count};
}
export function calculatePlan(names,counts){
 if(counts.customerCount>0||counts.enabledCount>0)throw Error('CUSTOMER_ACTIVATION_ALREADY_HAS_DATA_OR_ENABLED_TENANTS');
 return {createKey:!names.has('CUSTOMER_DATA_KEY'),
  addLegalFlag:!names.has('CUSTOMER_IDENTITY_LEGAL_APPROVED')};
}
export function checkStaticGuards({config,manifest,env}){
 const lines=config.split(/\r?\n/);
 for(const row of [
  'name = "'+WORKER+'"',
  'database_name = "'+DATABASE+'"',
  'database_id = "'+DB_UUID+'"',
  'ENVIRONMENT = "homologation"',
  'APP_ORIGIN = "https://orquestra-homolog.kauenegeko.workers.dev"',
  'PUBLIC_TAG_ORIGIN = "https://orquestra-homolog.kauenegeko.workers.dev"'
 ])if(!lines.includes(row))throw Error('HOMOLOG_TARGET_MISMATCH');
 if(env.ORQUESTRA_ACTIVATE_CUSTOMER_IDENTITY!=='once'||env.GITHUB_REF!==BRANCH)
  throw Error('HOMOLOG_ACTIVATION_NOT_AUTHORIZED');
 if(env.GITHUB_REPOSITORY!=='KaueBrunoLopes/Orquestra')throw Error('HOMOLOG_REPOSITORY_MISMATCH');
 if(env.CLOUDFLARE_API_TOKEN?.length<10||env.CLOUDFLARE_ACCOUNT_ID?.length<10)
  throw Error('CLOUDFLARE_HOMOLOG_CREDENTIALS_UNAVAILABLE');
 const legal=manifest.launchGates?.customer_identity_privacy_signoff;
 if(manifest.project!=='ORQUESTRA'||manifest.environment!=='homologation'||
    manifest.productionBranch!=='main'||manifest.activePlan!=='free'||manifest.releaseApproved!==false||
    legal?.approved!==true||legal.evidenceLevel!=='owner_attestation'||
    !/^https:\/\/github\.com\/KaueBrunoLopes\/Orquestra\/pull\/95#issuecomment-\d+$/.test(legal.evidence??'')||
    manifest.launchGates?.customer_identity_e2e_homolog_acceptance?.approved!==false)
  throw Error('CUSTOMER_HOMOLOG_LAUNCH_GATES_MISMATCH');
}
function command(args,input){
 const result=spawnSync('npx',['--no-install','wrangler',...args,'--config',CONFIG],{
  cwd:ROOT,encoding:'utf8',input,
  env:{...process.env,WRANGLER_SEND_METRICS:'false',CI:'true'},
  timeout:120_000,maxBuffer:1024*1024
 });
 // Não divulgar stdout/stderr do Wrangler: pode conter metadados e/ou segredos.
 if(result.error||result.status!==0)throw Error('CLOUDFLARE_HOMOLOG_COMMAND_FAILED_'+args.slice(0,2).join('_'));
 return result.stdout.trim();
}

export function activateOnce(){
 const env=process.env;
 checkStaticGuards({
  config:readFileSync(resolve(ROOT,CONFIG),'utf8'),
  manifest:JSON.parse(readFileSync(resolve(ROOT,'ops/launch-evidence42d.json'),'utf8')),
  env
 });
 const counts=parseSafeCounts(command([
  'd1','execute',DATABASE,'--remote','--json','--command',
  'SELECT (SELECT COUNT(*) FROM restaurant_customers) AS customer_count, (SELECT COUNT(*) FROM restaurant_customer_settings WHERE enabled=1) AS enabled_count'
 ]));
 const names=parseSecretNames(command(['secret','list','--format','json']));
 const plan=calculatePlan(names,counts);
 if(plan.createKey||plan.addLegalFlag){
  const payload={};
  if(plan.createKey)payload.CUSTOMER_DATA_KEY=randomBytes(32).toString('base64url');
  if(plan.addLegalFlag)payload.CUSTOMER_IDENTITY_LEGAL_APPROVED='true';
  command(['secret','bulk'],JSON.stringify(payload));
 }
 const final=parseSecretNames(command(['secret','list','--format','json']));
 if(!final.has('CUSTOMER_DATA_KEY')||!final.has('CUSTOMER_IDENTITY_LEGAL_APPROVED'))
  throw Error('CUSTOMER_HOMOLOG_SECRET_CONFIRMATION_FAILED');
 console.log('3.9-E HOMOLOG: secrets e flag de disponibilidade presentes; todos restaurantes permanecem OFF por padrao.');
 console.log('3.9-E HOMOLOG: dados existentes=0; nenhum cliente real, token, segredo ou telefone exibido.');
 console.log('3.9-E HOMOLOG: E2E real, escrow de chave e gates comerciais continuam PENDENTES.');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{activateOnce();}
 catch(e){console.error('3.9-E HOMOLOG BLOQUEADO:',e instanceof Error?e.message:'ERRO');process.exitCode=1;}
}
