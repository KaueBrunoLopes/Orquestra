import test from 'node:test';
import assert from 'node:assert/strict';
import {
 HOMOLOG_ORIGIN,READONLY_ENDPOINTS,allowedReadonlyUrl,classifyReadonlyStatus,
 runReadonlySmoke,safeSummary
} from './homolog_readonly_smoke.mjs';

test('4.2-D remoto: destino só homologação, sem URLs arbitrárias ou queries',()=>{
 assert.equal(HOMOLOG_ORIGIN,'https://orquestra-homolog.kauenegeko.workers.dev');
 assert.equal(READONLY_ENDPOINTS.length,5);
 for(const item of READONLY_ENDPOINTS)
  assert.equal(allowedReadonlyUrl(HOMOLOG_ORIGIN+item.path),true);
 for(const target of [
  'https://toorusolucoes.com.br/',
  'https://orquestra-homolog.kauenegeko.workers.dev.evil.test/',
  'http://orquestra-homolog.kauenegeko.workers.dev/',
  'https://orquestra-homolog.kauenegeko.workers.dev/api/v1/auth/login',
  'https://orquestra-homolog.kauenegeko.workers.dev/api/v1/restaurant/dashboard?limit=999',
  'https://orquestra-homolog.kauenegeko.workers.dev/api/v1/admin/restaurants/catalog#admin'
 ])assert.equal(allowedReadonlyUrl(target),false,target);
});
test('4.2-D remoto: 200 nas APIs protegidas é falha de segurança P0',()=>{
 assert.equal(classifyReadonlyStatus('page',200),'page-reachable');
 assert.equal(classifyReadonlyStatus('protected',401),'access-blocked');
 assert.equal(classifyReadonlyStatus('protected',403),'access-blocked');
 assert.equal(classifyReadonlyStatus('protected',302),'edge-protected');
 for(const status of [200,201,204,404,426,429,500,502])
  assert.equal(classifyReadonlyStatus('protected',status),'failed','status '+status);
});
test('4.2-D remoto: sondagem GET-only sem cookies, auth, redirects ou escrita',async()=>{
 const requests=[];
 const result=await runReadonlySmoke({
  maxAttempts:1,retryDelayMs:0,
  transport:async (url,options)=>{
   requests.push({url,options});
   const path=new URL(url).pathname;
   return new Response(null,{status:path==='/'?200:401});
  }
 });
 assert.equal(requests.length,5);
 assert.equal(result.ok,true);
 assert.equal(result.verifiedAppAuth,true);
 assert.equal(result.anyEdgeInterception,false);
 for(const {url,options} of requests){
  assert.ok(allowedReadonlyUrl(url));
  assert.deepEqual(['GET','manual','omit','no-store'],
   [options.method,options.redirect,options.credentials,options.cache]);
  assert.equal(options.headers.Authorization,undefined);
  assert.equal(options.headers.Cookie,undefined);
  assert.ok(options.signal instanceof AbortSignal);
 }
});
test('4.2-D remoto: Access protege sem afirmar validação do Worker',async()=>{
 const result=await runReadonlySmoke({
  maxAttempts:1,retryDelayMs:0,
  transport:async()=>new Response(null,{status:302,headers:{location:'https://login.example.invalid/'}})
 });
 assert.equal(result.ok,true);
 assert.equal(result.verifiedAppAuth,false);
 assert.equal(result.anyEdgeInterception,true);
 assert.match(safeSummary(result),/NÃO \(edge\/inconclusiva\)/);
 assert.doesNotMatch(safeSummary(result),/example\.invalid/);
});
test('4.2-D remoto: 200 indevido, falha de rede e rate limit nunca geram PASS',async()=>{
 const open=await runReadonlySmoke({
  maxAttempts:1,retryDelayMs:0,
  transport:async()=>new Response(null,{status:200})
 });
 assert.equal(open.ok,false);
 assert.ok(open.checks.some(x=>x.kind==='protected'&&x.result==='failed'));
 const outage=await runReadonlySmoke({
  maxAttempts:1,retryDelayMs:0,
  transport:async()=>{throw Error('credential PRIVATE SECRET');}
 });
 assert.equal(outage.ok,false);
 assert.equal(outage.checks[0].status,null);
 assert.doesNotMatch(safeSummary(outage),/PRIVATE SECRET/);
 const limited=await runReadonlySmoke({
  maxAttempts:1,retryDelayMs:0,
  transport:async()=>new Response(null,{status:429})
 });
 assert.equal(limited.ok,false);
});
test('4.2-D remoto: orçamento de no máximo 2 tentativas e nenhum fallback para produção',async()=>{
 await assert.rejects(runReadonlySmoke({origin:'https://example.com'}),/BLOCKED/);
 await assert.rejects(runReadonlySmoke({maxAttempts:3}),/BLOCKED/);
 let count=0;
 const x=await runReadonlySmoke({
  maxAttempts:2,retryDelayMs:0,
  transport:async (_url,_options)=>{
   count++;
   if(count%2!==0)throw Error('temporary DNS outage');
   return new Response(null,{status:401});
  }
 });
 assert.equal(count,10);
 assert.equal(x.ok,false,'site / não deve devolver 401 na prova da página, exceto proteção na borda');
 assert.equal(x.checks.every(item=>item.attempts===2),true);
});
