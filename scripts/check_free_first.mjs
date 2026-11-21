/**
 * ORQUESTRA 4.2-B — Free-first guard, 100% local/read-only.
 * Only checks repository configuration. Does NOT determine the actual Cloudflare
 * subscription and does NOT query Cloudflare, create resources or use credentials.
 */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');

export function evaluateFreePolicy({policy,homolog,ci,deploy,ignore}){
 const errors=[];
 const check=(condition,message)=>{if(!condition)errors.push(message);};
 check(policy?.schemaVersion===1,'Versão de política inválida');
 check(policy?.activePlan==='free','Plano ativo precisa ser free; mudança exige aprovação');
 check(policy?.environment==='homologation','Política deve mirar apenas homologação');
 check(policy?.targetBranch==='chore/homolog-cloudflare','Branch de homologação não reconhecida');
 check(policy?.billingApprovalRequired===true,'Falta controle explícito de aprovação financeira');
 for(const [key,value] of Object.entries(policy?.protections??{}))
  check(value===false,'Capacidade indisponível no Free: '+key);
 const expectedProtectionNames=[
  'automaticRemoteExportEnabled','automaticExternalBackupEnabled','remoteRestoreEnabled',
  'externalMonitoringEnabled','paidWorkersFeaturesEnabled','paidObservabilityEnabled',
  'extraD1DatabasesEnabled'
 ];
 check(expectedProtectionNames.every(key=>Object.hasOwn(policy?.protections??{},key)),
  'Política Free deve declarar todas as capacidades bloqueadas');
 check(policy?.futureUpgrade?.authorizedByOwner===false,
  'Upgrade não pode ser liberado automaticamente');
 check(policy?.futureUpgrade?.selectedPlan===null,
  'Plano pago não deve ter sido selecionado');
 check(policy?.futureUpgrade?.exportDestination===null,
  'Destino de exportação só será configurado com aprovação');
 check(policy?.futureUpgrade?.encryptionKeyConfigured===false,
  'Não declarar chave de criptografia configurada');
 check(policy?.localRestoreFixtureOnly===true,
  'Restauração de teste somente com dados fictícios e locais');
 const limits=policy?.freeReferenceLimits;
 check(limits?.d1TimeTravelDays===7,'Free D1 Time Travel: 7 dias (referência)');
 check(limits?.d1MaxSingleDatabaseMiB===500,'Free D1: 500 MiB por banco (referência operacional)');
 check(limits?.workersRequestsDaily===100000,'Free Workers: 100k requisições/dia (referência)');
 check(limits?.d1RowsReadDaily===5000000&&limits?.d1RowsWrittenDaily===100000,
  'Referências de cota D1 Free divergentes');
 const review=policy?.indicativeReviewThresholds?.review,decision=policy?.indicativeReviewThresholds?.decision;
 check(typeof review==='number'&&typeof decision==='number'&&review>0&&decision>review&&decision<1,
  'Limiares internos inválidos');

 check(/name\s*=\s*"orquestra-homolog"/.test(homolog),
  'Worker configurado deve ser homolog');
 check(/database_name\s*=\s*"orquestra-homolog-db"/.test(homolog),
  'Banco configurado deve ser homolog');
 check(/ENVIRONMENT\s*=\s*"homologation"/.test(homolog),
  'Ambiente não corresponde à homologação');
 check((homolog.match(/\[\[d1_databases\]\]/g)||[]).length===1,
  'Free-first: exatamente um banco D1 na configuração de homologação');
 const cron=homolog.match(/^\s*crons\s*=\s*\[\s*"([^"]+)"\s*\]\s*$/m);
 check(cron?.[1]==='0 * * * *','Manter um único Cron horário sem agendamentos extras');
 check(!/\[\[(?:r2_buckets|queues\.producers|queues\.consumers|analytics_engine_datasets|workflows|vectorize)\]\]/i.test(homolog),
  'Bindings de serviços adicionais exigem decisão posterior');
 const forbidden=/\b(?:time-travel\s+restore|d1\s+export|r2\s+object\s+put|d1\s+execute\s+[^\n]+--remote)\b/i;
 check(!forbidden.test(ci)&&!forbidden.test(deploy),
  'CI/deploy não deve executar exportação, restore ou operação destrutiva remota');
 check(ci.includes('python scripts/free_first_restore_drill.py'),
  'CI deve executar simulação isolada e sintética de restauração');
 check(deploy.includes('python scripts/free_first_restore_drill.py'),
  'Pré-deploy deve repetir simulação isolada da restauração');
 check(ci.includes('node scripts/check_free_first.mjs')&&deploy.includes('node scripts/check_free_first.mjs'),
  'CI e pré-deploy devem verificar a política Free');
 for(const entry of ['.private-backups/','d1-export-*.sql','*.sql.age'])
  check(ignore.includes(entry),'Falta proteção no .gitignore: '+entry);
 return errors;
}

export function evaluateRepository(){
 const read=(path)=>readFileSync(resolve(root,path),'utf8');
 return evaluateFreePolicy({
  policy:JSON.parse(read('ops/free-first-policy.json')),
  homolog:read('services/api/wrangler.homolog.toml'),
  ci:read('.github/workflows/ci.yml'),
  deploy:read('.github/workflows/deploy-homolog.yml'),
  ignore:read('.gitignore')
 });
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const errors=evaluateRepository();
 if(errors.length){
  for(const error of errors)process.stderr.write('FREE-FIRST FAIL: '+error+'\n');
  process.exitCode=1;
 }else{
  process.stdout.write('4.2-B FREE-FIRST PASS: homologação no perfil gratuito, recursos extras desativados, somente testes locais e gates de CI.\n');
 }
}
