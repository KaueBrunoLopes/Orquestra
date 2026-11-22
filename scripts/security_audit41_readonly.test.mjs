import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
 assertAuditTarget,allowedCloudflareUrl,classifySecrets,classifyAccess,classifyAccountWaf,
 auditCloudflare,report
} from './security_audit41_readonly.mjs';
const config=readFileSync(new URL('../services/api/wrangler.homolog.toml',import.meta.url),'utf8');
const manifest=JSON.parse(readFileSync(new URL('../ops/launch-evidence42d.json',import.meta.url),'utf8'));
const account='c'.repeat(32),token='synthetic-token-do-not-print-ever';
const env={
 GITHUB_REF:'refs/heads/chore/homolog-cloudflare',
 GITHUB_REPOSITORY:'KaueBrunoLopes/Orquestra',
 ORQUESTRA_SECURITY_AUDIT_READONLY:'true',
 CLOUDFLARE_API_TOKEN:token,CLOUDFLARE_ACCOUNT_ID:account
};
const API='https://api.cloudflare.com/client/v4';
const appId='11111111-1111-4111-8111-111111111111';

test('4.1: restrição absoluta a homolog e sem publicação de produção',()=>{
 assert.doesNotThrow(()=>assertAuditTarget(config,manifest,env));
 assert.throws(()=>assertAuditTarget(config,manifest,{...env,GITHUB_REF:'refs/heads/main'}),/REJECTED/);
 assert.throws(()=>assertAuditTarget(config,manifest,{...env,GITHUB_REPOSITORY:'other/project'}),/REJECTED/);
 assert.throws(()=>assertAuditTarget(config,manifest,{...env,ORQUESTRA_SECURITY_AUDIT_READONLY:'false'}),/REJECTED/);
 assert.throws(()=>assertAuditTarget(config.replace('orquestra-homolog-db','real-db'),manifest,env),/MISMATCH/);
 assert.throws(()=>assertAuditTarget(config,{...manifest,releaseApproved:true},env),/GUARD/);
});

test('4.1: única permissão da auditoria é GET de endpoint explicitamente autorizado',()=>{
 const allowed=[
  API+'/user/tokens/verify',
  API+'/accounts/'+account+'/workers/scripts/orquestra-homolog/secrets',
  API+'/accounts/'+account+'/access/apps?per_page=100&page=1',
  API+'/accounts/'+account+'/access/apps/'+appId+'/policies?per_page=100&page=1',
  API+'/accounts/'+account+'/rulesets'
 ];
 for(const url of allowed)assert.equal(allowedCloudflareUrl(url,account),true,url);
 for(const url of [
  'https://evil.invalid/accounts/'+account+'/rulesets',
  API+'/accounts/'+'d'.repeat(32)+'/rulesets',
  API+'/accounts/'+account+'/workers/scripts/orquestra-production/secrets',
  API+'/accounts/'+account+'/access/apps/'+appId+'/policies',
  API+'/accounts/'+account+'/rulesets?inject=1',
  API+'/zones/12345/rulesets'
 ])assert.equal(allowedCloudflareUrl(url,account),false,url);
});

test('4.1: presença de segredo não prova valor ou segurança da chave',()=>{
 assert.equal(classifySecrets(null).status,'NOT_VERIFIED');
 const result=classifySecrets([{name:'ADMIN_ENCRYPTION_KEY',text:'NEVER-ECHO'}]);
 assert.deepEqual(result.missing,['CUSTOMER_DATA_KEY','CUSTOMER_IDENTITY_LEGAL_APPROVED']);
 assert.equal(JSON.stringify(result).includes('NEVER-ECHO'),false);
 assert.notEqual(result.status,'VERIFIED');
});

test('4.1: Access de Worker não pode ser aprovado sem avaliar incompatibilidade WS',()=>{
 const none=classifyAccess([]);
 assert.equal(none.status,'NOT_VERIFIED');
 const worker=classifyAccess([{type:'self_hosted',destinations:[{type:'worker',worker_id:'worker-synthetic'}]}]);
 assert.equal(worker.reason,'WORKER_LEVEL_ACCESS_REVIEW_WS_COMPATIBILITY');
 const app={type:'self_hosted',domain:'orquestra-homolog.kauenegeko.workers.dev/admin'};
 assert.equal(classifyAccess([app]).reason,'ACCESS_POLICY_NOT_VERIFIED');
 assert.equal(classifyAccess([app],[{decision:'bypass',include:[{everyone:{}}]}]).reason,'ACCESS_BROAD_OR_BYPASS_REVIEW');
 assert.notEqual(classifyAccess([app],[{decision:'allow',include:[{email:{email:'a@example.invalid'}}]}]).status,'VERIFIED');
 assert.equal(classifyAccountWaf(null).status,'NOT_VERIFIED');
 assert.notEqual(classifyAccountWaf([{phase:'http_request_firewall_custom'}]).status,'VERIFIED');
});

test('4.1: GET Cloudflare mockado não imprime segredos, nomes de clientes ou políticas',async()=>{
 const urls:string[]=[];
 const fetchMock=async (url:string,init:any)=>{
  assert.equal(init.method,'GET');
  assert.equal(init.redirect,'manual');
  assert.equal(init.credentials,'omit');
  assert.equal(init.cache,'no-store');
  assert.equal(init.headers.Authorization,'Bearer '+token);
  urls.push(url);
  let result:any=null;
  if(url.endsWith('/tokens/verify'))result={status:'active'};
  else if(url.endsWith('/secrets'))result=[
   {name:'ADMIN_ENCRYPTION_KEY',type:'secret_text',text:'SUPER-PRIVATE-NEVER-OUTPUT'},
   {name:'CUSTOMER_DATA_KEY',type:'secret_text',text:'ULTRA-PRIVATE-NEVER-OUTPUT'},
   {name:'CUSTOMER_IDENTITY_LEGAL_APPROVED',type:'secret_text',text:'true'}
  ];
  else if(url.includes('/policies?'))result=[{decision:'allow',include:[{email:{email:'alice@private.invalid'}}]}];
  else if(url.includes('/access/apps?'))result=[{id:appId,type:'self_hosted',domain:'orquestra-homolog.kauenegeko.workers.dev/admin'}];
  else if(url.endsWith('/rulesets'))result=[{phase:'http_request_firewall_custom',rules:[{expression:'private-rule'}]}];
  else throw Error('unexpected URL');
  return {status:200,json:async()=>({success:true,result}),body:null};
 };
 const result=await auditCloudflare({config,manifest,env,transport:fetchMock});
 assert.equal(urls.length,5);
 assert.equal(result.token,'ACTIVE_METADATA_ONLY');
 assert.equal(result.secretNames.present.length,3);
 assert.equal(result.access.reason,'ACCESS_APP_POLICY_PRESENT_SCOPE_AND_MFA_NOT_PROVEN');
 assert.equal(result.waf.reason,'ACCOUNT_WAF_RULESET_PRESENT_NOT_ZONE_OR_ENFORCEMENT_PROOF');
 assert.equal(result.decision,'BLOCKED_PENDING_EVIDENCE');
 const output=report(result);
 for(const text of [token,account,'SUPER-PRIVATE','ULTRA-PRIVATE','alice@private','private-rule',appId])
  assert.equal(output.includes(text),false,'report exposed sensitive data');
});

test('4.1: sem permissão Access/WAF a auditoria permanece inconclusiva',async()=>{
 const output=await auditCloudflare({config,manifest,env,transport:async()=>({
  status:403,json:async()=>({success:false}),body:null
 })});
 assert.equal(output.access.status,'NOT_VERIFIED');
 assert.equal(output.waf.status,'NOT_VERIFIED');
 assert.equal(output.secretNames.status,'NOT_VERIFIED');
 assert.equal(output.decision,'BLOCKED_PENDING_EVIDENCE');
});
