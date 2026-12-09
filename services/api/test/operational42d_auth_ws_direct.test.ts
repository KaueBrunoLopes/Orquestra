import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {build} from 'esbuild';
import {digest} from '../src/crypto.ts';
import type {Env,Database,Prepared} from '../src/platform.ts';

/** R01/R02 — Worker compilado real, autenticação por cookie real e D1/DO
 * substituídos por fixtures isoladas. Nenhuma credencial, rede ou dado real.
 * Complementa a reconexão do frontend e a outbox já exercitadas no CI.
 */
const compiled=await build({entryPoints:[new URL('../src/index.ts',import.meta.url).pathname],
 bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent'});
assert.equal(compiled.outputFiles.length,1);
const worker=(await import('data:text/javascript;base64,'+
 Buffer.from(compiled.outputFiles[0].text).toString('base64'))).default as
 {fetch:(r:Request,env:Env,ctx:{waitUntil(p:Promise<unknown>):void})=>Promise<Response>};
type Row=Record<string,any>;
const ORIGIN='https://orquestra-homolog.test';
const NOW='2026-11-21T20:00:00Z';
const requestsByTenant=new Map([
 ['rst_a',[{id:'req_a',table_session_id:'visit_a',type:'BILL',created_at:NOW,table_id:'tbl_a',table_label:'Mesa A'}]],
 ['rst_b',[{id:'req_b',table_session_id:'visit_b',type:'WAITER',created_at:NOW,table_id:'tbl_b',table_label:'Mesa B'}]]
]);

class AuthDb implements Database {
 sessions=new Map<string,Row>();
 admin:Row|null=null;
 queryTenants:Array<{sql:string;tenant:string}>=[];
 prepare(query:string):Prepared {
  let args:unknown[]=[];
  const db=this,q=query.replace(/\s+/g,' ').trim();
  const p:Prepared={
   bind(...values){args=values;return p;},
   async first<T>(){
    if(q.includes('FROM auth_sessions s JOIN restaurants r')){
     const row=db.sessions.get(String(args[0]));
     return (row??null) as T|null;
    }
    if(q.includes('FROM admin_sessions s JOIN admin_accounts a')){
     return ((db.admin?.token_digest===args[0]?db.admin:null) as T|null);
    }
    // Chamados inteligentes (E5): o painel lê o catálogo do próprio restaurante para setor e prazo.
    if(q.startsWith('SELECT content_json FROM restaurant_quick_catalog WHERE restaurant_id=?')){
     db.queryTenants.push({sql:'quick-catalog',tenant:String(args[0])});
     return null;
    }
    if(q.startsWith('SELECT last_version FROM restaurant_event_counters')){
     db.queryTenants.push({sql:'version',tenant:String(args[0])});
     return ({last_version:String(args[0])==='rst_a'?4:8} as T);
    }
    if(q.startsWith('SELECT enabled,url,version FROM tooru_contact_settings')){
     return ({enabled:0,url:null,version:1} as T);
    }
    if(q.startsWith('SELECT 1 AS ready'))return ({ready:1} as T);
    throw Error('Fixture: unexpected FIRST SQL '+q.slice(0,140));
   },
   async all<T>(){
    if(q.includes("WHERE t.restaurant_id=? AND t.service_kind='TABLE' ORDER BY t.label")){
     const tenant=String(args[0]);db.queryTenants.push({sql:'tables',tenant});
     return {results:[{id:'tbl_'+tenant.slice(-1),label:'Mesa '+tenant.slice(-1),
      status:'ACTIVE',occupancy_id:'visit_'+tenant.slice(-1),opened_at:NOW,
      pending_count:1}] as T[]};
    }
    if(q.includes('FROM event_outbox e')&&q.includes("e.event_type='menu.viewed'")){
     db.queryTenants.push({sql:'menu',tenant:String(args[0])});
     return {results:[] as T[]};
    }
    if(q.includes('FROM service_requests r')&&q.includes('ORDER BY CASE WHEN r.type')){
     const tenant=String(args[0]);db.queryTenants.push({sql:'requests',tenant});
     return {results:(requestsByTenant.get(tenant)??[]) as T[]};
    }
    if(q.includes('FROM quick_requests q')&&q.includes('ORDER BY q.created_at')){
     db.queryTenants.push({sql:'quick',tenant:String(args[0])});
     return {results:[] as T[]};
    }
    if(q.includes('FROM restaurants ORDER BY name LIMIT 200')){
     return {results:[{id:'rst_a',name:'Synthetic A'},{id:'rst_b',name:'Synthetic B'}] as T[]};
    }
    throw Error('Fixture: unexpected ALL SQL '+q.slice(0,140));
   },
   async run(){throw Error('Fixture must not write on read-only routes');}
  };
  return p;
 }
 async batch(){throw Error('Fixture batch must not be called');}
}
async function setup(){
 const db=new AuthDb();
 const creds:{token:string;session:string;tenant:string}[]=[];
 for(const tenant of ['rst_a','rst_b']){
  for(let i=1;i<=2;i++){
   const token='synthetic_'+tenant+'_'+i;
   const session='rs_'+tenant.slice(-1)+'_'+i;
   db.sessions.set(await digest(token),{
    id:session,restaurant_id:tenant,account_id:'acc_'+tenant,
    expires_at:'2099-01-01T00:00:00Z',revoked_at:null,
    status:'ACTIVE',name:'Restaurante Fictício '+tenant,
    primary_color:'#8b1014',accent_color:'#f4ede4',logo_url:null,timezone:'America/Sao_Paulo'
   });
   creds.push({token,session,tenant});
  }
 }
 const hubCalls:Array<{restaurant:string;session:string;upgrade:string|null}>=[];
 const env:Env={
  DB:db,APP_ORIGIN:ORIGIN,ENVIRONMENT:'homologation',
  ROOMS:{
   idFromName:(tenant:string)=>tenant,
   get:(id:unknown)=>({fetch:async(input,init)=>{
    const headers=new Headers(init?.headers);
    hubCalls.push({restaurant:String(id),session:headers.get('x-session-id'),
     upgrade:headers.get('upgrade')});
    return Response.json({accepted:true,synthetic:true});
   }})
  }
 };
 const ctx={waitUntil:()=>{}};
 const get=(path:string,token:string,headers:Record<string,string>={})=>
  worker.fetch(new Request(ORIGIN+'/api/v1'+path,{headers:{
   cookie:'tooru_rest='+token,...headers
  }}),env,ctx);
 return {db,creds,env,get,hubCalls};
}
test('4.2-D HTTP autenticado: A/B mesmo tenant veem mesma fila; C/D só enxergam outro restaurante',async()=>{
 const x=await setup();
 const snapshots=[];
 for(const session of x.creds){
  const response=await x.get('/restaurant/dashboard?restaurant_id='+
   (session.tenant==='rst_a'?'rst_b':'rst_a'),session.token);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'no-store');
  const result=await response.json() as {pendingRequests:Row[];snapshotVersion:number;tables:Row[]};
  assert.equal(result.pendingRequests.length,1);
  assert.equal(result.pendingRequests[0].id,session.tenant==='rst_a'?'req_a':'req_b');
  assert.equal(result.tables[0].id,'tbl_'+session.tenant.slice(-1));
  snapshots.push(result);
 }
 assert.deepEqual(snapshots[0].pendingRequests,snapshots[1].pendingRequests);
 assert.deepEqual(snapshots[2].pendingRequests,snapshots[3].pendingRequests);
 // 6 consultas por painel (5 de antes + catálogo de setores/prazos do E5), todas do tenant da sessão.
 assert.equal(x.db.queryTenants.length,24);
 for(let i=0;i<4;i++)
  assert.equal(x.db.queryTenants.slice(i*6,(i+1)*6).every(o=>o.tenant===x.creds[i].tenant),true);
});
test('4.2-D WebSocket autenticado: Worker encaminha sessionId e restaurantId ao Hub correto',async()=>{
 const x=await setup();
 for(const op of x.creds){
  const r=await x.get('/restaurant/stream',op.token,{
   upgrade:'websocket',origin:ORIGIN
  });
  assert.equal(r.status,200); // HTTP 101 real exige runtime Workers; a fixture apenas confirma encaminhamento.
 }
 assert.equal(x.hubCalls.length,4);
 assert.deepEqual(x.hubCalls.map(c=>c.restaurant),['rst_a','rst_a','rst_b','rst_b']);
 assert.deepEqual(x.hubCalls.map(c=>c.session),x.creds.map(c=>c.session));
 assert.ok(x.hubCalls.every(c=>c.upgrade==='websocket'));
});
test('4.2-D WS: origem inválida e ausência de upgrade negadas mesmo para operador autenticado',async()=>{
 const x=await setup();const token=x.creds[0].token;
 const noUpgrade=await x.get('/restaurant/stream',token,{origin:ORIGIN});
 assert.equal(noUpgrade.status,426);
 const wrongOrigin=await x.get('/restaurant/stream',token,{
  upgrade:'websocket',origin:'https://malicious.example.invalid'
 });
 assert.equal(wrongOrigin.status,403);
 assert.equal(x.hubCalls.length,0);
});
test('4.2-D sessão revogada e expirada: dashboard e WS negados sem consultar dados de tenant',async()=>{
 const x=await setup();
 const expired=x.db.sessions.get(await digest(x.creds[0].token))!;
 expired.revoked_at=NOW;
 const expiredOther=x.db.sessions.get(await digest(x.creds[2].token))!;
 expiredOther.expires_at='2001-01-01T00:00:00Z';
 for(const token of [x.creds[0].token,x.creds[2].token]){
  assert.equal((await x.get('/restaurant/dashboard',token)).status,401);
  assert.equal((await x.get('/restaurant/stream',token,{
   upgrade:'websocket',origin:ORIGIN
  })).status,401);
 }
 assert.equal(x.db.queryTenants.length,0);
 assert.equal(x.hubCalls.length,0);
 // Segundo operador do mesmo restaurante permanece autorizado.
 assert.equal((await x.get('/restaurant/dashboard',x.creds[1].token)).status,200);
});
test('4.2-D MFA real: Admin sem MFA bloqueado, sessão operador não acessa Admin',async()=>{
 const x=await setup();
 assert.equal((await x.get('/admin/tooru-contact',x.creds[0].token)).status,401);
 const token='synthetic_admin_cookie';
 x.db.admin={token_digest:await digest(token),mfa_verified:0,
  expires_at:'2099-01-01T00:00:00Z',revoked_at:null,status:'ACTIVE',id:'as_fixture',admin_id:'adm_fixture'};
 assert.equal((await x.get('/admin/tooru-contact',token,{'cookie':'tooru_admin='+token})).status,403);
 x.db.admin.mfa_verified=1;
 assert.equal((await x.get('/admin/tooru-contact',token,{'cookie':'tooru_admin='+token})).status,200);
});
test('4.2-D carga HTTP local: 4 operadores × 25 GETs, zero erro; p95 é SINTÉTICO',async()=>{
 const x=await setup();
 const durations:number[]=[];
 for(let wave=0;wave<25;wave++){
  const results=await Promise.all(x.creds.map(async op=>{
   const start=performance.now();
   const r=await x.get('/restaurant/dashboard',op.token);
   const elapsed=performance.now()-start;
   assert.equal(r.status,200);
   const body=await r.json() as {pendingRequests:Row[]};
   assert.equal(body.pendingRequests[0].id,op.tenant==='rst_a'?'req_a':'req_b');
   return elapsed;
  }));
  durations.push(...results);
 }
 durations.sort((a,b)=>a-b);
 const p95=durations[Math.ceil(durations.length*0.95)-1];
 assert.equal(durations.length,100);
 assert.ok(Number.isFinite(p95)&&p95>=0);
 console.log('4.2-D carga HTTP local: 100 respostas 200, p95 fixture '+p95.toFixed(2)+' ms (NÃO é SLA Cloudflare)');
});
