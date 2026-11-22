/**
 * Gate de liberação da ORQUESTRA: bloqueado por padrão.
 * Nunca cria PR, deploy, restore ou cobrança. O --enforce serve para futura
 * publicação comercial sob aprovação; o CI usa --report-only.
 */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const PATH=resolve(ROOT,'ops/launch-evidence42d.json');
export const REQUIRED_GATES=[
 'auth_http_and_ws_remote',
 'websocket_remote_reconnect_and_revocation',
 'real_http_latency_p95_and_error_budget',
 'd1_remote_restore_in_isolated_fixture',
 'worker_rollback_live_homolog',
 'cloudflare_account_and_zone_security_review',
 'access_mfa_secrets_and_waf_review',
 'cpu_do_cron_outbox_real_observability',
 'lgpd_owner_signoff',
 'customer_identity_privacy_signoff',
 'customer_identity_e2e_homolog_acceptance',
 'contracts_retention_backup_and_incident_terms',
 'physical_nfc_field_validation',
 'commercial_onboarding_and_support',
 'explicit_owner_go_live_approval'
];
export function evaluateLaunch(manifest){
 const blockers=[];
 if(manifest?.schemaVersion!==1||manifest?.project!=='ORQUESTRA')blockers.push('INVALID_EVIDENCE_SCHEMA');
 if(manifest?.environment!=='homologation'||manifest?.productionBranch!=='main')
  blockers.push('ENVIRONMENT_OR_BRANCH_MISMATCH');
 if(manifest?.activePlan!=='free')blockers.push('PLAN_CHANGE_NOT_AUTHORIZED');
 for(const gate of REQUIRED_GATES){
  const record=manifest?.launchGates?.[gate];
  if(record?.approved!==true||typeof record.evidence!=='string'||record.evidence.trim().length<12)
   blockers.push(gate);
 }
 if(manifest?.releaseApproved!==true)blockers.push('OWNER_RELEASE_NOT_AUTHORIZED');
 return {ready:blockers.length===0,blockers,approved:REQUIRED_GATES.length-blockers.filter(x=>REQUIRED_GATES.includes(x)).length,
  total:REQUIRED_GATES.length};
}
export function safeReport(result){
 const lines=[
  'ORQUESTRA | 4.2-D | decisão comercial',
  'Estado: '+(result.ready?'PRONTO PARA REVISÃO HUMANA FINAL':'BLOQUEADO PARA LANÇAMENTO'),
  'Gates P0 com evidência: '+result.approved+'/'+result.total,
  ...result.blockers.map(x=>'- PENDENTE: '+x),
  'A execução do script não gera deploy, alterações em produção ou restauração D1.'
 ];
 return lines.join('\n');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const result=evaluateLaunch(JSON.parse(readFileSync(PATH,'utf8')));
  console.log(safeReport(result));
  if(process.argv.includes('--enforce')&&!result.ready)process.exitCode=1;
 }catch{
  console.log('ORQUESTRA | launch gate NOT_VERIFIED: manifest inválido ou inacessível');
  process.exitCode=1;
 }
}
