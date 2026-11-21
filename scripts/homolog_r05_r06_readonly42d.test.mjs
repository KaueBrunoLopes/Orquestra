import test from 'node:test';
import assert from 'node:assert/strict';
import {
 TARGET,assertHomologConfig,capacityGate,accessClassification,wafClassification,
 runHomologAudit,sanitizedReport
} from './homolog_r05_r06_readonly42d.mjs';

const account='a'.repeat(32),token='FAKE_PRIVATE_TOKEN_42D';
const appId='5f7e3a41-1111-4444-a777-111111111111';
const config=[
 'name = "orquestra-homolog"',
 'ENVIRONMENT = "homologation"',
 'APP_ORIGIN = "https://'+TARGET+'"',
 'database_name = "orquestra-homolog-db"'
].join('\n');
const jsonify=(payload,status=200)=>Response.json(payload,{status});
function sampleTransport({failAnalytics=false,failAccess=false,allowEveryone=false}={}){
 const requests=[];
 const send=async(url,options)=>{
  requests.push({url,options});
  if(url.endsWith('/graphql')){
   if(failAnalytics)return jsonify({errors:[{message:'permission denied SECRET_NO_LEAK'}]});
   const body=JSON.parse(options.body);
   const isWorkers=body.query.includes('workersInvocationsAdaptive');
   return jsonify({data:{viewer:{accounts:[isWorkers?
    {workersInvocationsAdaptive:[{sum:{requests:9000}}]}:
    {d1AnalyticsAdaptiveGroups:[{sum:{rowsRead:250000,rowsWritten:4000}}]}]}}});
  }
  if(url.endsWith('/access/apps?per_page=100&page=1')){
   if(failAccess)return jsonify({success:false,errors:[{message:'secret'}]},403);
   return jsonify({success:true,result:[{
    id:appId,type:'self_hosted',domain:TARGET
   }],result_info:{total_pages:1}});
  }
  if(url.endsWith('/access/apps/'+appId+'/policies?per_page=100&page=1'))
   return jsonify({success:true,result:[{
    id:'policy-synthetic',decision:'allow',
    include:allowEveryone?[{everyone:{}}]:[{email_domain:{domain:'fiction.invalid'}}]
   }],result_info:{total_pages:1}});
  if(url.endsWith('/rulesets'))
   return jsonify({success:true,result:[{phase:'http_request_firewall_custom'}]});
  throw Error('Unexpected endpoint '+url);
 };
 return {send,requests};
}
test('R05/R06: bloqueia Workers de produção, alvo inválido e conta fora do formato',async()=>{
 assertHomologConfig(config);
 for(const next of [
  config.replace('orquestra-homolog','orquestra-production'),
  config.replace('homologation','production'),
  config.replace(TARGET,'prod.example.invalid'),
  config.replace('orquestra-homolog-db','orquestra-production-db')
 ])assert.throws(()=>assertHomologConfig(next),/BLOCKED_HOMOLOG_CONFIG/);
 const x=sampleTransport();
 const r=await runHomologAudit({token,account:'invalid',config,transport:x.send});
 assert.equal(r.capacity,'NOT_VERIFIED');
 assert.equal(x.requests.length,0);
});
test('R05: consumo agregado reutiliza Analytics real e diferencia 70%/85%/unknown',async()=>{
 const {send,requests}=sampleTransport();
 const result=await runHomologAudit({token,account,config,transport:send,
  clock:()=>new Date('2026-11-21T19:00:00.000Z')});
 assert.equal(result.capacity,'BELOW_70');
 assert.deepEqual(result.values,[9,5,4]);
 assert.equal(result.access,'EXACT_APP_POLICY_FOUND');
 assert.equal(result.waf,'ACCOUNT_RULESET_FOUND_NOT_ENFORCEMENT_PROOF');
 assert.equal(requests.length,5,'2x GraphQL+3x GET de configuração');
 assert.equal(requests.filter(x=>x.options.method==='POST').length,2);
 assert.equal(requests.filter(x=>x.options.method==='GET').length,3);
 for(const x of requests){
  assert.ok(x.url.startsWith('https://api.cloudflare.com/client/v4/'));
  assert.equal(x.options.headers.Authorization,'Bearer '+token);
  if(x.options.method==='GET')assert.equal(x.options.credentials,'omit');
  assert.ok(x.options.signal instanceof AbortSignal);
 }
 assert.equal(capacityGate({source:'cloudflare-graphql',workerRequests:{level:'review'},
  d1RowsRead:{level:'ok'},d1RowsWritten:{level:'ok'}}),'REVIEW_70');
 assert.equal(capacityGate({source:'cloudflare-graphql',workerRequests:{level:'ok'},
  d1RowsRead:{level:'decision'},d1RowsWritten:{level:'ok'}}),'DECISION_85');
 assert.equal(capacityGate({source:'unavailable',workerRequests:{level:'ok'},
  d1RowsRead:{level:'ok'},d1RowsWritten:{level:'ok'}}),'NOT_VERIFIED');
 assert.equal(capacityGate({source:'cloudflare-graphql',workerRequests:{level:'unknown'},
  d1RowsRead:{level:'ok'},d1RowsWritten:{level:'ok'}}),'NOT_VERIFIED');
});
test('R06: políticas bypass, everyone, múltiplos apps e escopo incorreto não aprovam Access',()=>{
 const app={id:appId,type:'self_hosted',domain:TARGET};
 const allow=[{decision:'allow',include:[{email:{email:'a@fiction.invalid'}}]}];
 assert.equal(accessClassification([app],allow),'EXACT_APP_POLICY_FOUND');
 assert.equal(accessClassification(null,allow),'UNKNOWN');
 assert.equal(accessClassification([app,app],allow),'AMBIGUOUS_APP');
 assert.equal(accessClassification([{...app,domain:'unrelated.example.invalid'}],allow),'APP_NOT_CONFIRMED');
 assert.equal(accessClassification([app],null),'POLICY_UNVERIFIED');
 assert.equal(accessClassification([app],[{decision:'bypass'},...allow]),'BYPASS_POLICY_REVIEW');
 assert.equal(accessClassification([app],[{decision:'allow',include:[{everyone:{}}]}]),'BROAD_POLICY_REVIEW');
 assert.equal(accessClassification([app],[]),'NO_VERIFIED_ALLOW');
 assert.equal(wafClassification(null),'UNKNOWN');
 assert.equal(wafClassification([]),'ACCOUNT_RULESET_NOT_CONFIRMED');
});
test('R06: sem permissão Access nunca infere políticas verificadas',async()=>{
 const {send}=sampleTransport({failAccess:true,failAnalytics:true});
 const result=await runHomologAudit({token,account,config,transport:send});
 assert.equal(result.capacity,'NOT_VERIFIED');
 assert.equal(result.access,'UNKNOWN');
 assert.equal(result.waf,'ACCOUNT_RULESET_FOUND_NOT_ENFORCEMENT_PROOF');
 const output=sanitizedReport(result);
 assert.doesNotMatch(output,/SECRET_NO_LEAK|FAKE_PRIVATE|5f7e3a41|a{32}|policy-synthetic|fiction\.invalid/);
 assert.match(output,/INDETERMINADO/);
 assert.match(output,/NÃO COMPROVADAS/);
});
test('R06: mesmo políticas encontradas não provam MFA, WAF de zona nem proteção interna',async()=>{
 const f=sampleTransport({allowEveryone:true});
 const r=await runHomologAudit({token,account,config,transport:f.send});
 assert.equal(r.access,'BROAD_POLICY_REVIEW');
 assert.match(sanitizedReport(r),/NÃO comprova zona\/domínio/);
 assert.match(sanitizedReport(r),/autorização interna\/MFA/);
});
