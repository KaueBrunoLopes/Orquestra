import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import type {Env,Database} from '../src/platform.ts';

const compiled=await build({
 entryPoints:[new URL('../src/index.ts',import.meta.url).pathname],
 bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent'
});
assert.equal(compiled.outputFiles.length,1);
const worker=(await import('data:text/javascript;base64,'+
 Buffer.from(compiled.outputFiles[0].text).toString('base64'))).default as
 {fetch:(r:Request,env:Env,ctx:{waitUntil(v:Promise<unknown>):void})=>Promise<Response>};
let dbTouched=0;
const db={
 prepare:()=>{dbTouched++;throw Error('SECURITY_FAIL: privileged route contacted D1');},
 batch:async()=>{dbTouched++;throw Error('SECURITY_FAIL: privileged write attempted');}
} as Database;
const origin='https://orquestra-homolog.test';
const env:Env={
 DB:db,ROOMS:{idFromName:()=>{throw Error('ROOM ACCESSED WITHOUT AUTH');},get:()=>{throw Error('ROOM ACCESSED WITHOUT AUTH');}},
 APP_ORIGIN:origin,ENVIRONMENT:'homologation'
};
const ctx={waitUntil:()=>{}};
const fetchApi=(path:string,method='GET',headers:Record<string,string>={})=>
 worker.fetch(new Request(origin+path,{method,headers}),env,ctx);
const protectedPaths=[
 '/api/v1/admin/restaurants',
 '/api/v1/admin/restaurants/catalog',
 '/api/v1/admin/capacity-usage',
 '/api/v1/admin/system-status',
 '/api/v1/admin/overview',
 '/api/v1/restaurant/dashboard',
 '/api/v1/restaurant/stream'
];
test('R06 Worker real: 7 endpoints críticos negados sem cookie e sem ler D1',async()=>{
 for(const path of protectedPaths){
  const res=await fetchApi(path);
  assert.equal(res.status,401,path);
  const data=await res.json() as {error?:{code:string}};
  assert.equal(data.error?.code,'AUTH_REQUIRED',path);
  assert.equal(res.headers.get('cache-control'),'no-store');
  assert.equal(res.headers.get('x-content-type-options'),'nosniff');
  assert.equal(res.headers.get('referrer-policy'),'no-referrer');
  assert.equal(res.headers.get('set-cookie'),null);
 }
 assert.equal(dbTouched,0,'nenhuma consulta D1 antes de exigir autenticação');
});
test('R06 Worker real: upgrade WS sem sessão retorna 401 e nunca alcança Hub',async()=>{
 const res=await fetchApi('/api/v1/restaurant/stream','GET',{
  upgrade:'websocket',origin
 });
 assert.equal(res.status,401);
 assert.equal(dbTouched,0);
});
test('R06 Worker real: POST cross-origin não alcança camada administrativa',async()=>{
 const r=await fetchApi('/api/v1/admin/restaurants','POST',{
  origin:'https://malicioso.example.invalid'
 });
 assert.equal(r.status,403);
 const data=await r.json() as {error?:{code:string}};
 assert.equal(data.error?.code,'ORIGIN_REJECTED');
 assert.equal(dbTouched,0);
});
test('R06 Worker real: saúde pública só revela modo básico; não lê D1',async()=>{
 const r=await fetchApi('/api/v1/health');
 assert.equal(r.status,200);
 assert.deepEqual(await r.json(),{ok:true,version:'0.1.0',mode:'homologation'});
 assert.equal(r.headers.get('cache-control'),'no-store');
 assert.equal(dbTouched,0);
});
