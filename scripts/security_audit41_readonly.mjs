/**
 * Vértice/ORQUESTRA — etapa 4.1 | auditoria remota Cloudflare somente leitura.
 *
 * Escopo imutável: Worker "orquestra-homolog" do account configurado no GitHub
 * Actions. Rejeita produção, main, contas divergentes, CI sem autorização.
 * Faz somente GET para API Cloudflare. NUNCA imprime token, valores de secrets,
 * IDs de conta, políticas, e-mails, domínios de terceiros nem payloads.
 *
 * Acesso insuficiente => NÃO VERIFICADO; existência de regra => NÃO equivale
 * a comprovar proteção efetiva do caminho exato.
 */
import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const HOST='orquestra-homolog.kauenegeko.workers.dev';
const WORKER='orquestra-homolog';
const DB='orquestra-homolog-db';
const DB_ID='eb3fafcf-c853-40a1-8acb-38b5e9210284';
const API='https://api.cloudflare.com/client/v4';
const EXPECTED_REPO='KaueBrunoLopes/Orquestra';
const EXPECTED_REF='refs/heads/chore/homolog-cloudflare';
// Somente NOMES. STAFF_* (P2, equipe individual) sao exigidos pelo codigo publicado
// para ativar Equipe/MFA; presenca do nome nao comprova formato (>=32 / 43 Base64URL).
export const EXPECTED_SECRET_NAMES=Object.freeze([
 'ADMIN_ENCRYPTION_KEY','CUSTOMER_DATA_KEY','CUSTOMER_IDENTITY_LEGAL_APPROVED',
 'STAFF_PIN_PEPPER','STAFF_MFA_ENCRYPTION_KEY'
]);
const ACCOUNT=/^[a-f0-9]{32}$/i;
const STATUS=Object.freeze({
 VERIFIED:'VERIFIED',NOT_VERIFIED:'NOT_VERIFIED',REVIEW:'REVIEW_REQUIRED'
});

export function assertAuditTarget(config,manifest,env){
 const lines=config.split(/\r?\n/).map(x=>x.trim());
 const exact=[
  'name = "'+WORKER+'"',
  'database_name = "'+DB+'"',
  'database_id = "'+DB_ID+'"',
  'ENVIRONMENT = "homologation"',
  'APP_ORIGIN = "https://'+HOST+'"',
  'PUBLIC_TAG_ORIGIN = "https://'+HOST+'"'
 ];
 for(const line of exact)if(!lines.includes(line))throw Error('HOMOLOG_TARGET_MISMATCH');
 if(env.GITHUB_REF!==EXPECTED_REF||env.GITHUB_REPOSITORY!==EXPECTED_REPO||
    env.ORQUESTRA_SECURITY_AUDIT_READONLY!=='true')throw Error('SECURITY_AUDIT_CONTEXT_REJECTED');
 if(!ACCOUNT.test(env.CLOUDFLARE_ACCOUNT_ID??'')||
    typeof env.CLOUDFLARE_API_TOKEN!=='string'||env.CLOUDFLARE_API_TOKEN.length<12)
  throw Error('CLOUDFLARE_READONLY_CREDENTIALS_MISSING');
 if(manifest.project!=='ORQUESTRA'||manifest.environment!=='homologation'||
    manifest.productionBranch!=='main'||manifest.releaseApproved!==false)
  throw Error('PRODUCTION_RELEASE_GUARD_MISMATCH');
}

/** No segredo, avaliar SOMENTE o nome e o tipo, nunca text/key_base64/key_jwk. */
export function classifySecrets(items){
 if(!Array.isArray(items))return {status:STATUS.NOT_VERIFIED,present:[],missing:EXPECTED_SECRET_NAMES};
 const seen=new Set(items.filter(x=>x&&typeof x.name==='string').map(x=>x.name));
 const present=EXPECTED_SECRET_NAMES.filter(name=>seen.has(name));
 const missing=EXPECTED_SECRET_NAMES.filter(name=>!seen.has(name));
 // Presença da flag não verifica se seu valor é 'true'; isso é deliberado.
 return {status:missing.length?STATUS.REVIEW:STATUS.REVIEW,present,missing};
}

/** Classificação conservadora: Access por hostname/path, Worker global e bypass. */
export function classifyAccess(apps,policies=null){
 if(!Array.isArray(apps))return {status:STATUS.NOT_VERIFIED,reason:'ACCESS_APPS_UNAVAILABLE',matches:0};
 const matched=apps.filter(app=>{
  if(!app||app.type!=='self_hosted')return false;
  if(typeof app.domain==='string'&&(app.domain===HOST||app.domain.startsWith(HOST+'/')))return true;
  return Array.isArray(app.destinations)&&app.destinations.some(d=>d&&d.hostname===HOST);
 });
 const broadWorker=apps.some(app=>app?.type==='self_hosted'&&Array.isArray(app.destinations)&&
  app.destinations.some(d=>['worker','all_workers'].includes(d?.type)));
 if(!matched.length)return {
  status:STATUS.NOT_VERIFIED,
  reason:broadWorker?'WORKER_LEVEL_ACCESS_REVIEW_WS_COMPATIBILITY':'ACCESS_HOST_OR_PATH_NOT_CONFIRMED',
  matches:0
 };
 if(matched.length!==1)return {status:STATUS.REVIEW,reason:'MULTIPLE_PATH_APPS_REQUIRE_MANUAL_REVIEW',matches:matched.length};
 if(!Array.isArray(policies))return {status:STATUS.NOT_VERIFIED,reason:'ACCESS_POLICY_NOT_VERIFIED',matches:1};
 if(policies.some(p=>p?.decision==='bypass'||p?.decision==='allow'&&
  p.include?.some(x=>x&&Object.hasOwn(x,'everyone'))))
  return {status:STATUS.REVIEW,reason:'ACCESS_BROAD_OR_BYPASS_REVIEW',matches:1};
 if(!policies.some(p=>p?.decision==='allow'&&Array.isArray(p.include)&&p.include.length))
  return {status:STATUS.REVIEW,reason:'ACCESS_NO_CONFIRMED_ALLOW_POLICY',matches:1};
 return {status:STATUS.REVIEW,reason:'ACCESS_APP_POLICY_PRESENT_SCOPE_AND_MFA_NOT_PROVEN',matches:1};
}
export function classifyAccountWaf(rulesets){
 if(!Array.isArray(rulesets))return {status:STATUS.NOT_VERIFIED,reason:'ACCOUNT_RULESETS_NOT_READABLE'};
 const matched=rulesets.filter(x=>x&&['http_request_firewall_custom','http_request_firewall_managed'].includes(x.phase));
 return {
  status:STATUS.REVIEW,
  reason:matched.length?'ACCOUNT_WAF_RULESET_PRESENT_NOT_ZONE_OR_ENFORCEMENT_PROOF':'ACCOUNT_WAF_RULESET_NOT_CONFIRMED'
 };
}
export function classifyTokenVerify(payload){
 if(!payload||typeof payload!=='object')return 'NOT_VERIFIED';
 return payload.status==='active'?'ACTIVE_METADATA_ONLY':'NOT_VERIFIED';
}

/** Strict allowlist: only GETs to fixed account/Worker resources, no redirects. */
export function allowedCloudflareUrl(url,account){
 const root=API+'/accounts/'+account;
 const allowed=[
  API+'/user/tokens/verify',
  root+'/workers/scripts/'+WORKER+'/secrets',
  root+'/access/apps?per_page=100&page=1',
  root+'/rulesets'
 ];
 const prefix=root+'/access/apps/';
 return allowed.includes(url)||
  url.startsWith(prefix)&&
  /^\/[a-f0-9-]{32,42}\/policies\?per_page=100&page=1$/i.test(url.slice(prefix.length-1));
}

export async function auditCloudflare({env,config,manifest,transport=fetch}){
 assertAuditTarget(config,manifest,env);
 const account=env.CLOUDFLARE_ACCOUNT_ID,token=env.CLOUDFLARE_API_TOKEN;
 const read=async url=>{
  if(!allowedCloudflareUrl(url,account))throw Error('AUDIT_READONLY_URL_REJECTED');
  try{
   const res=await transport(url,{
    method:'GET',redirect:'manual',credentials:'omit',
    cache:'no-store',
    headers:{Authorization:'Bearer '+token,Accept:'application/json'},
    signal:AbortSignal.timeout(8000)
   });
   if(res.status!==200){try{await res.body?.cancel();}catch{}return null;}
   const parsed=await res.json();
   if(parsed?.success!==true||
      parsed.result_info&&Number(parsed.result_info.total_pages)>1)
    return null;
   return parsed.result??null;
  }catch{return null;}
 };
 const base=API+'/accounts/'+account;
 const verified=classifyTokenVerify(await read(API+'/user/tokens/verify'));
 const secrets=classifySecrets(await read(base+'/workers/scripts/'+WORKER+'/secrets'));
 const apps=await read(base+'/access/apps?per_page=100&page=1');
 const candidates=Array.isArray(apps)?apps.filter(x=>x?.type==='self_hosted'&&
  (typeof x.domain==='string'&&(x.domain===HOST||x.domain.startsWith(HOST+'/'))||
   Array.isArray(x.destinations)&&x.destinations.some(d=>d?.hostname===HOST))):[];
 const id=candidates.length===1?candidates[0]?.id:null;
 let policies=null;
 if(typeof id==='string'&&/^[a-f0-9-]{32,42}$/i.test(id))
  policies=await read(base+'/access/apps/'+id+'/policies?per_page=100&page=1');
 const access=classifyAccess(apps,policies);
 const waf=classifyAccountWaf(await read(base+'/rulesets'));
 return {
  token:verified,
  secretNames:secrets,
  access,
  waf,
  workerWebsocketCaution:'WORKER_LEVEL_ACCESS_CAN_BLOCK_WEBSOCKETS',
  customDomainZone:'NOT_IN_SCOPE_WORKERS_DEV_IS_CLOUDFLARE_MANAGED_ZONE',
  mfa:'NOT_VERIFIED_BY_API',
  zoneWaf:'NOT_VERIFIED_BY_API',
  production:'UNTOUCHED',
  decision:'BLOCKED_PENDING_EVIDENCE'
 };
}

export function report(result){
 return [
  'VERTICE | 4.1 | CLOUD SECURITY AUDIT | READ-ONLY | HOMOLOG ONLY',
  'Cloudflare API token (status metadata only): '+result.token,
  'Worker secrets list: '+result.secretNames.status,
  ...EXPECTED_SECRET_NAMES.map(x=>'Required binding '+x+': '+
   (result.secretNames.present.includes(x)?'NAME_PRESENT_VALUE_UNVERIFIED':'MISSING_OR_NOT_VERIFIED')),
  'Access: '+result.access.reason,
  'Access matching path/host app count: '+result.access.matches,
  'WAF account: '+result.waf.reason,
  'WAF custom domain zone: '+result.zoneWaf,
  'MFA/password policies: '+result.mfa,
  'Worker-level Access / WS: '+result.workerWebsocketCaution,
  'Security gate: '+result.decision,
  'No credentials/secret values, account IDs, policy body, cookies or customer data displayed.'
 ].join('\n');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const result=await auditCloudflare({
   env:process.env,
   config:readFileSync(resolve(ROOT,'services/api/wrangler.homolog.toml'),'utf8'),
   manifest:JSON.parse(readFileSync(resolve(ROOT,'ops/launch-evidence42d.json'),'utf8'))
  });
  console.log(report(result));
 }catch(e){
  console.log('VERTICE SECURITY AUDIT: NOT_VERIFIED '+(e instanceof Error&&
   /^(HOMOLOG_TARGET_MISMATCH|SECURITY_AUDIT_CONTEXT_REJECTED|CLOUDFLARE_READONLY_CREDENTIALS_MISSING|PRODUCTION_RELEASE_GUARD_MISMATCH|AUDIT_READONLY_URL_REJECTED)$/.test(e.message)?e.message:'INTERNAL_READONLY_ERROR'));
  process.exitCode=1;
 }
}
