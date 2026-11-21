import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CAPACITY_GQL,capacityMetric,getCapacitySnapshot} from '../src/platformCapacity.ts';

const t=new Date('2026-11-21T15:00:00.000Z');
const cfg={CF_ANALYTICS_ACCOUNT_ID:'a'.repeat(32),CF_ANALYTICS_READ_TOKEN:'example-read-only-secret'};
const payload={data:{viewer:{accounts:[{
 workersInvocationsAdaptive:[{sum:{requests:50000}},{sum:{requests:21000}}],
 d1AnalyticsAdaptiveGroups:[{sum:{rowsRead:4200000,rowsWritten:87000}}]
}]}}};
function mock(body:unknown,status=200,spy?:(headers:Headers)=>void):typeof fetch{
 return (async (_url,options)=>{
  if(spy)spy(new Headers(options?.headers));
  return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
 }) as typeof fetch;
}
test('4.2-D: limiares Free 70/85% e valor desconhecido não é zero',()=>{
 assert.equal(capacityMetric(69999,100000).level,'ok');
 assert.equal(capacityMetric(70000,100000).level,'review');
 assert.equal(capacityMetric(85000,100000).level,'decision');
 assert.equal(capacityMetric(100000,100000).percentage,100);
 assert.equal(capacityMetric(-1,100000).value,null);
 assert.equal(capacityMetric(undefined,100000).level,'unknown');
});
test('4.2-D: agregado de conta recebe apenas métricas sem segredos',async()=>{
 let authorization='';
 const result=await getCapacitySnapshot(cfg,()=>t,mock(payload,200,h=>authorization=h.get('Authorization')||''));
 assert.equal(result.source,'cloudflare-graphql');
 assert.equal(result.workerRequests.value,71000);
 assert.equal(result.workerRequests.level,'review');
 assert.equal(result.d1RowsRead.value,4200000);
 assert.equal(result.d1RowsRead.level,'review');
 assert.equal(result.d1RowsWritten.value,87000);
 assert.equal(result.d1RowsWritten.level,'decision');
 assert.equal(result.windowStartUtc,'2026-11-21T00:00:00.000Z');
 assert.equal(authorization,'Bearer '+cfg.CF_ANALYTICS_READ_TOKEN);
 assert.ok(!JSON.stringify(result).includes(cfg.CF_ANALYTICS_READ_TOKEN));
 assert.ok(!JSON.stringify(result).includes(cfg.CF_ANALYTICS_ACCOUNT_ID));
 assert.match(CAPACITY_GQL,/accounts\(filter: \{accountTag:/);
 assert.doesNotMatch(CAPACITY_GQL,/restaurant_id|public_tag_id|email|payload/);
});
test('4.2-D: sem token e com API falha => desconhecido, nunca 0%',async()=>{
 let called=false;
 const noToken=await getCapacitySnapshot({},()=>t,(async()=>{called=true;throw Error('not expected');}) as typeof fetch);
 assert.equal(called,false);
 assert.equal(noToken.source,'not-configured');
 assert.equal(noToken.workerRequests.value,null);
 for(const response of [mock({errors:[{message:'no permission'}]}),mock({},403),
  mock({data:{viewer:{accounts:[]}}}),mock({data:{viewer:{accounts:[{}]}}})]){
  const status=await getCapacitySnapshot(cfg,()=>t,response);
  assert.equal(status.source,'unavailable');
  assert.equal(status.d1RowsWritten.value,null);
 }
 const exception=await getCapacitySnapshot(cfg,()=>t,(async()=>{throw Error('RAW_TOKEN_IN_ERROR');}) as typeof fetch);
 assert.equal(exception.source,'unavailable');
 assert.equal(JSON.stringify(exception).includes('RAW_TOKEN_IN_ERROR'),false);
});
test('4.2-D: limit 10000 linhas não permite percentual truncado',async()=>{
 const truncated={data:{viewer:{accounts:[{
  workersInvocationsAdaptive:Array.from({length:10000},()=>({sum:{requests:1}})),
  d1AnalyticsAdaptiveGroups:[{sum:{rowsRead:20,rowsWritten:2}}]
 }]}}};
 const result=await getCapacitySnapshot(cfg,()=>t,mock(truncated));
 assert.equal(result.workerRequests.value,null);
 assert.equal(result.d1RowsRead.value,20);
});
test('4.2-D: endpoint de consumo está sob o mesmo bloqueio administrativo MFA',()=>{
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
 const doc=readFileSync(new URL('../../../ops/free-first-policy.json',import.meta.url),'utf8');
 assert.equal(JSON.parse(doc).activePlan,'free');
});
