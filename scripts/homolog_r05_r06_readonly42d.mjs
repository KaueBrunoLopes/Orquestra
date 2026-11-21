/**
 * ORQUESTRA R05/R06 — auditoria pontual da conta Cloudflare, APENAS LEITURA.
 *
 * 2 queries de Analytics GraphQL (POST sem mutação) e no máximo três GETs
 * Cloudflare API (Access Apps, política do app exato e rulesets da conta).
 * Somente após deploy da homologação e com token de ações já existente.
 * Nunca logar ID de conta, ID de aplicação, regras, token, políticas ou headers.
 * Dados insuficientes = UNKNOWN, nunca PASS.
 */
import {readFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const CF_API='https://api.cloudflare.com/client/v4';
export const TARGET='orquestra-homolog.kauenegeko.workers.dev';
export const EXPECTED_WORKER='orquestra-homolog';
const path=resolve(ROOT,'services/api/wrangler.homolog.toml');
const compiled=await build({entryPoints:[resolve(ROOT,'services/api/src/platformCapacity.ts')],
 bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent'});
const module=await import('data:text/javascript;base64,'+
 Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const {getCapacitySnapshot}=module;
const possible=(value)=>typeof value==='string'&&/^[a-f0-9]{32}$/i.test(value);
export function assertHomologConfig(source){
 const lines=source.split(/\r?\n/).map(x=>x.trim());
 for(const expected of [
  'name = "'+EXPECTED_WORKER+'"',
  'ENVIRONMENT = "homologation"',
  'APP_ORIGIN = "https://'+TARGET+'"',
  'database_name = "orquestra-homolog-db"'
 ])if(!lines.includes(expected))throw Error('BLOCKED_HOMOLOG_CONFIG');
}
export function capacityGate(result){
 const metrics=[result.workerRequests,result.d1RowsRead,result.d1RowsWritten];
 if(result.source!=='cloudflare-graphql'||metrics.some(m=>m.level==='unknown'))
  return 'NOT_VERIFIED';
 if(metrics.some(m=>m.level==='decision'))return 'DECISION_85';
 if(metrics.some(m=>m.level==='review'))return 'REVIEW_70';
 return 'BELOW_70';
}
async function safeGet(route,token,transport){
 const url=CF_API+route;
 if(!url.startsWith(CF_API+'/accounts/'))throw Error('BLOCKED_API_SCOPE');
 try{
  const response=await transport(url,{
   method:'GET',redirect:'manual',credentials:'omit',
   headers:{Authorization:'Bearer '+token,Accept:'application/json'},
   signal:AbortSignal.timeout(8000)
  });
  if(response.status!==200){
   try{await response.body?.cancel();}catch{}
   return null;
  }
  const data=await response.json();
  if(!data||data.success!==true||!Array.isArray(data.result))return null;
  if(data.result_info&&Number(data.result_info.total_pages)>1)return null;
  return data.result;
 }catch{return null;}
}
const isUuid=(value)=>typeof value==='string'&&/^[a-f0-9-]{32,42}$/i.test(value);
export function accessClassification(apps,policies){
 if(!Array.isArray(apps))return 'UNKNOWN';
 const matches=apps.filter(app=>app&&app.type==='self_hosted'&&
  (app.domain===TARGET||Array.isArray(app.destinations)&&app.destinations.some(d=>d?.hostname===TARGET)));
 if(matches.length!==1)return matches.length?'AMBIGUOUS_APP':'APP_NOT_CONFIRMED';
 const app=matches[0];
 if(!isUuid(app.id))return 'APP_UNVERIFIED';
 if(!Array.isArray(policies))return 'POLICY_UNVERIFIED';
 if(policies.some(p=>p?.decision==='bypass'))return 'BYPASS_POLICY_REVIEW';
 if(!policies.some(p=>p?.decision==='allow'&&Array.isArray(p.include)&&p.include.length))return 'NO_VERIFIED_ALLOW';
 if(policies.some(p=>p?.decision==='allow'&&Array.isArray(p.include)&&
  p.include.some(x=>x&&Object.hasOwn(x,'everyone'))))return 'BROAD_POLICY_REVIEW';
 return 'EXACT_APP_POLICY_FOUND';
}
export function wafClassification(rulesets){
 if(!Array.isArray(rulesets))return 'UNKNOWN';
 if(rulesets.some(r=>r&&['http_request_firewall_custom','http_request_firewall_managed'].includes(r.phase)))
  return 'ACCOUNT_RULESET_FOUND_NOT_ENFORCEMENT_PROOF';
 return 'ACCOUNT_RULESET_NOT_CONFIRMED';
}
export async function runHomologAudit({
 token,account,config=readFileSync(path,'utf8'),transport=fetch,
 clock=()=>new Date()
}={}){
 assertHomologConfig(config);
 if(!token||!possible(account))return {
  capacity:'NOT_VERIFIED',access:'UNKNOWN',waf:'UNKNOWN',values:null,
  reason:'NO_VALID_ACTIONS_TOKEN_OR_ACCOUNT'
 };
 // Duas consultas GraphQL usando o mesmo código e validações já do Admin.
 const snapshot=await getCapacitySnapshot({
  CF_ANALYTICS_ACCOUNT_ID:account,CF_ANALYTICS_READ_TOKEN:token
 },clock,transport);
 const capacity=capacityGate(snapshot);
 // O token pode ter apenas permissão Worker Edit. Sem privilégio
 // Access:Read/WAF:Read, as verificações permanecem UNKNOWN.
 const base='/accounts/'+account;
 const apps=await safeGet(base+'/access/apps?per_page=100&page=1',token,transport);
 const matches=apps?.filter(app=>app?.type==='self_hosted'&&
  (app.domain===TARGET||app.destinations?.some(d=>d?.hostname===TARGET)))??[];
 let policies=null;
 if(matches.length===1&&isUuid(matches[0]?.id))
  policies=await safeGet(base+'/access/apps/'+matches[0].id+'/policies?per_page=100&page=1',token,transport);
 const access=accessClassification(apps,policies);
 const rulesets=await safeGet(base+'/rulesets',token,transport);
 const waf=wafClassification(rulesets);
 return {capacity,access,waf,values:[
  snapshot.workerRequests,
  snapshot.d1RowsRead,
  snapshot.d1RowsWritten
 ].map(m=>m.percentage),diagnostics:snapshot.diagnostics,reason:'READONLY_COMPLETED'};
}
const pct=value=>typeof value==='number'&&Number.isFinite(value)?value.toFixed(1)+'%':'INDETERMINADO';
export function sanitizedReport(result){
 const metrics=Array.isArray(result.values)?result.values:[null,null,null];
 const lines=[
  'ORQUESTRA 4.2-D R05/R06 | Conta Cloudflare | homologação | leitura apenas',
  'R05 Workers requisições dia UTC: '+pct(metrics[0]),
  'R05 D1 linhas lidas dia UTC: '+pct(metrics[1]),
  'R05 D1 linhas gravadas dia UTC: '+pct(metrics[2]),
  'R05 classificação: '+result.capacity,
  'R06 Access (configuração, não teste de login): '+result.access,
  'R06 WAF (rulesets da conta, NÃO comprova zona/domínio): '+result.waf,
  'R06 autorização interna/MFA, credenciais e políticas da zona: NÃO COMPROVADAS',
  'Sem nomes de apps, IDs, tokens, regras, detalhes de políticas ou respostas brutas.'
 ];
 return lines.join('\n');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(process.env.ORQUESTRA_R05_R06_READONLY!=='true')console.log('SKIP: exige ORQUESTRA_R05_R06_READONLY=true');
 else{
  try{
   const result=await runHomologAudit({
    token:process.env.CLOUDFLARE_API_TOKEN,
    account:process.env.CLOUDFLARE_ACCOUNT_ID
   });
   console.log(sanitizedReport(result));
   // Para todos os 'UNKNOWN', step informativo. Não marcar pronto para venda.
  }catch{console.log('R05/R06 NOT_VERIFIED: alvo inválido ou erro da auditoria read-only.');}
 }
}
