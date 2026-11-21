import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
 WORKERS_CAPACITY_GQL,D1_CAPACITY_GQL,capacityMetric,getCapacitySnapshot,
 safeGraphqlErrorCode
} from '../src/platformCapacity.ts';

const at=new Date('2026-11-21T15:00:00.000Z');
const cfg={CF_ANALYTICS_ACCOUNT_ID:'a'.repeat(32),CF_ANALYTICS_READ_TOKEN:'synthetic-test-token-no-real-secret'};
const workerData={data:{viewer:{accounts:[{
 workersInvocationsAdaptive:[{sum:{requests:50000}},{sum:{requests:21000}}]
}]}}};
const d1Data={data:{viewer:{accounts:[{
 d1AnalyticsAdaptiveGroups:[{sum:{rowsRead:4200000,rowsWritten:87000}}]
}]}}};
function fake(
 workerBody:unknown=workerData,
 d1Body:unknown=d1Data,
 statusWorker=200,statusD1=200,
 observer?:(options:RequestInit)=>void
):typeof fetch{
 return (async (url,options)=>{
  assert.equal(url,'https://api.cloudflare.com/client/v4/graphql');
  observer?.(options??{});
  const json=JSON.parse(String(options?.body)) as {query:string;variables:Record<string,string>};
  assert.equal(json.variables.accountTag,cfg.CF_ANALYTICS_ACCOUNT_ID);
  const workers=json.query.includes('WorkersCapacity');
  assert.ok(workers||json.query.includes('D1Capacity'));
  return new Response(JSON.stringify(workers?workerBody:d1Body),
   {status:workers?statusWorker:statusD1,headers:{'content-type':'application/json'}});
 }) as typeof fetch;
}

test('4.2-D: os limiares Free não são antecipados por arredondamento',()=>{
 assert.equal(capacityMetric(69999,100000).level,'ok');
 assert.equal(capacityMetric(70000,100000).level,'review');
 assert.equal(capacityMetric(85000,100000).level,'decision');
 assert.equal(capacityMetric(100000,100000).percentage,100);
 assert.equal(capacityMetric(-1,100000).value,null);
 assert.equal(capacityMetric(undefined,100000).level,'unknown');
});
test('Analytics: queries separadas usam dataset e tipos documentados',()=>{
 assert.match(WORKERS_CAPACITY_GQL,/\$accountTag: string!/);
 assert.match(WORKERS_CAPACITY_GQL,/\$start: Time/);
 assert.ok(WORKERS_CAPACITY_GQL.includes('workersInvocationsAdaptive(limit: 1000'));
 assert.match(D1_CAPACITY_GQL,/\$date: Date/);
 assert.match(D1_CAPACITY_GQL,/d1AnalyticsAdaptiveGroups/);
 assert.doesNotMatch(WORKERS_CAPACITY_GQL+D1_CAPACITY_GQL,/restaurant_id|public_tag_id|email|payload/);
});
test('Analytics: soma os datasets reais sem devolver nenhum token ou Account ID',async()=>{
 let calls=0;
 const result=await getCapacitySnapshot(cfg,()=>at,fake(workerData,d1Data,200,200,options=>{
  calls++;
  assert.equal(new Headers(options.headers).get('Authorization'),'Bearer '+cfg.CF_ANALYTICS_READ_TOKEN);
 }));
 assert.equal(calls,2);
 assert.equal(result.source,'cloudflare-graphql');
 assert.equal(result.workerRequests.value,71000);
 assert.equal(result.workerRequests.level,'review');
 assert.equal(result.d1RowsRead.value,4200000);
 assert.equal(result.d1RowsRead.level,'review');
 assert.equal(result.d1RowsWritten.value,87000);
 assert.equal(result.d1RowsWritten.level,'decision');
 assert.deepEqual(result.diagnostics,{workers:'ok',d1:'ok'});
 assert.equal(result.windowStartUtc,'2026-11-21T00:00:00.000Z');
 const serialized=JSON.stringify(result);
 assert.ok(!serialized.includes(cfg.CF_ANALYTICS_READ_TOKEN));
 assert.ok(!serialized.includes(cfg.CF_ANALYTICS_ACCOUNT_ID));
});
test('Analytics: erro D1 não bloqueia Workers e erro Workers não bloqueia D1',async()=>{
 const noD1=await getCapacitySnapshot(cfg,()=>at,
  fake(workerData,{errors:[{message:'Cannot query field d1AnalyticsAdaptiveGroups on type'}]}));
 assert.equal(noD1.source,'cloudflare-graphql');
 assert.equal(noD1.workerRequests.value,71000);
 assert.equal(noD1.d1RowsRead.value,null);
 assert.deepEqual(noD1.diagnostics,{workers:'ok',d1:'invalid-query'});
 const noWorker=await getCapacitySnapshot(cfg,()=>at,fake({},d1Data,403,200));
 assert.equal(noWorker.source,'cloudflare-graphql');
 assert.equal(noWorker.workerRequests.value,null);
 assert.equal(noWorker.d1RowsWritten.value,87000);
 assert.deepEqual(noWorker.diagnostics,{workers:'permission',d1:'ok'});
});
test('Analytics: status HTTP, GraphQL e respostas incompletas geram diagnóstico sem dados brutos',async()=>{
 const denied=await getCapacitySnapshot(cfg,()=>at,fake({}, {},401,403));
 assert.equal(denied.source,'unavailable');
 assert.deepEqual(denied.diagnostics,{workers:'authentication',d1:'permission'});
 const limited=await getCapacitySnapshot(cfg,()=>at,fake({}, {},429,429));
 assert.equal(limited.diagnostics.workers,'rate-limit');
 const missing=await getCapacitySnapshot(cfg,()=>at,fake(
  {data:{viewer:{accounts:[]}}},{data:{viewer:{accounts:[]}}}));
 assert.equal(missing.diagnostics.workers,'account-unavailable');
 const invalid=await getCapacitySnapshot(cfg,()=>at,fake({data:{viewer:{accounts:[{}]}}},
  {data:{viewer:{accounts:[{}]}}}));
 assert.equal(invalid.diagnostics.d1,'invalid-response');
 assert.equal(safeGraphqlErrorCode([{message:'Access denied for token ABC_PRIVATE'}]),'permission');
 assert.equal(safeGraphqlErrorCode([{message:'Validation error: unknown field'}]),'invalid-query');
 const privateError='SECRET_SENSITIVE_MUST_NOT_LEAK';
 const failed=await getCapacitySnapshot(cfg,()=>at,(
  async()=>{throw Error(privateError);}
 ) as typeof fetch);
 assert.equal(failed.source,'unavailable');
 assert.equal(failed.diagnostics.workers,'network-error');
 assert.ok(!JSON.stringify(failed).includes(privateError));
});
test('Analytics: falha/ausência de configuração não é zero e não chama provedor',async()=>{
 let count=0;
 const transport=(async()=>{count++;throw Error('not called');}) as typeof fetch;
 const missing=await getCapacitySnapshot({},()=>at,transport);
 assert.equal(missing.source,'not-configured');
 assert.equal(missing.workerRequests.value,null);
 assert.equal(missing.diagnostics.workers,'not-configured');
 const malformed=await getCapacitySnapshot(
  {...cfg,CF_ANALYTICS_ACCOUNT_ID:'zone-id-is-not-an-account-id'},
  ()=>at,transport
 );
 assert.equal(malformed.diagnostics.d1,'invalid-account-id');
 assert.equal(count,0);
});
test('Analytics: resultados truncados e campos ausentes não são estimados',async()=>{
 const huge={data:{viewer:{accounts:[{
  workersInvocationsAdaptive:Array.from({length:10000},()=>({sum:{requests:1}}))
 }]}}};
 const result=await getCapacitySnapshot(cfg,()=>at,fake(huge,d1Data));
 assert.equal(result.workerRequests.value,null);
 assert.equal(result.diagnostics.workers,'truncated');
 assert.equal(result.d1RowsRead.value,4200000);
});

test('Analytics: erros GraphQL documentados viram categorias seguras e úteis',()=>{
 assert.equal(safeGraphqlErrorCode([{message:'rate limiter budget depleted, try again after 5 minutes'}]),'rate-limit');
 assert.equal(safeGraphqlErrorCode([{message:'query consumed excessive resources, please try running smaller queries'}]),'rate-limit');
 assert.equal(safeGraphqlErrorCode([{message:'limit must be positive number and not greater than 1000'}]),'dataset-limit');
 assert.equal(safeGraphqlErrorCode([{message:'unable to execute query, please try again later'}]),'provider-unavailable');
 assert.equal(safeGraphqlErrorCode([{message:'query contains error, please review it and retry'}]),'invalid-query');
 const unknown='PRIVATE_CLOUDFLARE_ERROR_SECRET_DO_NOT_EXPOSE';
 assert.equal(safeGraphqlErrorCode([{message:unknown}]),'graphql-error');
});
test('Analytics: status HTTP e erros 400 não divulgam payload do provedor',async()=>{
 const limited=await getCapacitySnapshot(cfg,()=>at,fake(
  {errors:[{message:'limit must be positive number and not greater than 1000, token private'}]},
  {errors:[{message:'unknown field'}]},400,400
 ));
 assert.equal(limited.source,'unavailable');
 assert.deepEqual(limited.diagnostics,{workers:'dataset-limit',d1:'invalid-query'});
 const outage=await getCapacitySnapshot(cfg,()=>at,fake({}, {},503,503));
 assert.deepEqual(outage.diagnostics,{workers:'provider-unavailable',d1:'provider-unavailable'});
 const unknown=await getCapacitySnapshot(cfg,()=>at,fake(
  {errors:[{message:'unknown internal error SECRET_DO_NOT_LEAK'}]},d1Data
 ));
 assert.equal(unknown.diagnostics.workers,'graphql-error');
 assert.equal(unknown.d1RowsRead.value,4200000);
 assert.equal(JSON.stringify(unknown).includes('SECRET_DO_NOT_LEAK'),false);
});
test('Analytics: limite moderado de linhas Workers não exibe soma incompleta',async()=>{
 assert.ok(WORKERS_CAPACITY_GQL.includes('workersInvocationsAdaptive(limit: 1000'));
 const thousand={data:{viewer:{accounts:[{
  workersInvocationsAdaptive:Array.from({length:1000},()=>({sum:{requests:1}}))
 }]}}};
 const result=await getCapacitySnapshot(cfg,()=>at,fake(thousand,d1Data));
 assert.equal(result.workerRequests.value,null);
 assert.equal(result.diagnostics.workers,'truncated');
 assert.equal(result.d1RowsWritten.value,87000);
});
test('Analytics: endpoint somente Admin+MFA e mensagens seguras na interface',()=>{
 const worker=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
 const panel=readFileSync(new URL('../../../apps/web/src/admin/AdminCapacityUsage.tsx',import.meta.url),'utf8');
 const auth=worker.indexOf("if(p.startsWith('/api/v1/admin/'))");
 const gate=worker.indexOf('const admin=await adminAuth(req,db)',auth);
 const route=worker.indexOf("if(m==='GET'&&p==='/api/v1/admin/capacity-usage')");
 assert.ok(auth>=0&&gate>auth&&route>gate);
 assert.match(panel,/api<Snapshot>\('\/admin\/capacity-usage'\)/);
 assert.match(panel,/document\.visibilityState==='hidden'/);
 assert.match(panel,/REFRESH_MS=5\*60\*1000/);
 assert.match(panel,/Sem leitura/);
 assert.match(panel,/plano Free/);
 assert.match(panel,/diagnosis\[reason\]/);
 assert.match(panel,/Account ID/);
 assert.match(panel,/role="status"/);
 const policy=JSON.parse(readFileSync(new URL('../../../ops/free-first-policy.json',import.meta.url),'utf8'));
 assert.equal(policy.activePlan,'free');
});
