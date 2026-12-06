import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import type {Database,Env,Prepared,RoomsNamespace} from '../src/platform.ts';

/**
 * 4.1-A — testa o roteador HTTP REAL do Worker, não apenas as strings SQL.
 *
 * O D1 é substituído por uma base simulada com A e B, já que o teste não deve
 * tocar em dados remotos. Os testes SQL reais das migrations continuam no CI.
 * O proxy do upgrade WS é observado; o handshake WS real é de Cloudflare.
 */
// O Worker utiliza TypeScript com propriedades em construtores. Node strip-only
// não compila esse recurso; bundling igual ao deploy evita alterar código do Worker.
const bundled=await build({entryPoints:[new URL('../src/index.ts',import.meta.url).pathname],
 bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent'});
assert.ok(bundled.outputFiles?.length===1);
const worker=(await import('data:text/javascript;base64,'+
 Buffer.from(bundled.outputFiles![0].text).toString('base64'))).default as
 {fetch:(request:Request,env:Env,ctx:{waitUntil(p:Promise<unknown>):void})=>Promise<Response>};

const ORIGIN='https://orquestra-homolog.test';
const publicA='tag_a_abcdefghijklmnopqrstuv';
const publicB='tag_b_abcdefghijklmnopqrstuv';
const sha=(v:string)=>createHash('sha256').update(v).digest('hex');
type R=Record<string,any>;
type SqlCall={sql:string;args:unknown[];op:'first'|'all'};
type Operator={id:string;restaurant_id:string;account_id:string;expires_at:string;revoked_at:string|null;status:string;timezone:string;name:string;logo_url:null;primary_color:string;accent_color:string};
type Guest={id:string;restaurant_id:string;table_session_id:string;table_id:string;session_epoch:number;table_epoch:number;table_status:string;restaurant_status:string;revoked_at:string|null;closed_at:string|null;nfc_tag_id:string;tag_access_epoch:number;current_tag_epoch:number;session_tag_status:string;session_tag_retired_at:null};
class FixtureDb implements Database {
 calls:SqlCall[]=[];
 batches=0;
 operators=new Map<string,Operator>();
 admins=new Map<string,R>();
 guests=new Map<string,Guest>();
 constructor(){
  for(const t of ['a','b']){
   this.operators.set(sha('operator-'+t),{
    id:'rs_'+t,restaurant_id:'rst_'+t,account_id:'account_'+t,
    expires_at:'2099-01-01T00:00:00.000Z',revoked_at:null,status:'ACTIVE',
    timezone:'America/Sao_Paulo',name:'Restaurante '+t.toUpperCase(),
    logo_url:null,primary_color:'#8B0F14',accent_color:'#F4EDE4'
   });
   this.guests.set(sha('guest-'+t),{
    id:'cli_'+t,restaurant_id:'rst_'+t,table_session_id:'occ_'+t,table_id:'tbl_'+t,
    session_epoch:1,table_epoch:1,table_status:'ACTIVE',restaurant_status:'ACTIVE',
    revoked_at:null,closed_at:null,nfc_tag_id:'nfc_'+t,tag_access_epoch:1,
    current_tag_epoch:1,session_tag_status:'ACTIVE',session_tag_retired_at:null
   });
  }
  this.admins.set(sha('admin-not-mfa'),{id:'admin_session_1',admin_id:'admin_1',
   mfa_verified:0,expires_at:'2099-01-01T00:00:00.000Z',revoked_at:null,status:'ACTIVE'});
  this.admins.set(sha('admin-mfa'),{id:'admin_session_2',admin_id:'admin_1',
   mfa_verified:1,expires_at:'2099-01-01T00:00:00.000Z',revoked_at:null,status:'ACTIVE'});
 }
 private rows(sql:string,args:unknown[]):R[]{
  if(sql.includes('FROM auth_sessions s JOIN restaurants r ON r.id=s.restaurant_id')){
   const row=this.operators.get(String(args[0]));return row?[row]:[];
  }
  if(sql.includes('FROM admin_sessions s JOIN admin_accounts a ON a.id=s.admin_id')){
   const row=this.admins.get(String(args[0]));return row?[row]:[];
  }
  if(sql.includes('FROM client_sessions cs')&&sql.includes('WHERE cs.token_digest=?')){
   const row=this.guests.get(String(args[0]));return row?[row]:[];
  }
  if(sql.includes('SELECT n.id FROM nfc_tags n WHERE n.public_tag_id=?')){
   const t=String(args[0])===publicA?'a':String(args[0])===publicB?'b':null;
   return t && args[1]==='tbl_'+t && args[2]==='rst_'+t ? [{id:'nfc_'+t}]:[];
  }
  if(sql.includes('SELECT t.id,t.label,t.status,ts.id AS occupancy_id')){
   const t=String(args[0]).replace('rst_','');
   return ['a','b'].includes(t)?[{id:'tbl_'+t,label:'Mesa 01',status:'ACTIVE',
    occupancy_id:'occ_'+t,opened_at:'2026-11-21T15:00:00.000Z',pending_count:1}]:[];
  }
  if(sql.includes("json_extract(e.payload,'$.payload.occupancyId')"))return [];
  if(sql.includes('SELECT r.id,r.table_session_id,r.type,r.created_at,t.id AS table_id')){
   const t=String(args[0]).replace('rst_','');
   return ['a','b'].includes(t)?[{id:'req_'+(t==='a'?'aaaaaaaa':'bbbbbbbb'),table_session_id:'occ_'+t,
    type:'WAITER',created_at:'2026-11-21T15:01:00.000Z',table_id:'tbl_'+t,table_label:'Mesa 01'}]:[];
  }
  if(sql.includes("SELECT q.id,q.table_session_id,'QUICK' AS type")){
   const t=String(args[0]).replace('rst_','');
   return ['a','b'].includes(t)?[{id:'qreq_'+(t==='a'?'aaaaaaaa':'bbbbbbbb'),
    table_session_id:'occ_'+t,type:'QUICK',itemId:'qi_water',itemLabel:'Água',
    created_at:'2026-11-21T15:02:00.000Z',table_id:'tbl_'+t,table_label:'Mesa 01'}]:[];
  }
  // Chamados inteligentes (E5): catálogo do próprio restaurante (vazio = padrão Salão, 5 minutos).
  if(sql.includes('SELECT content_json FROM restaurant_quick_catalog WHERE restaurant_id=?'))return [];
  if(sql.includes('SELECT last_version FROM restaurant_event_counters')){
   return [{last_version:1}];
  }
  if(sql.includes('SELECT r.*,ts.table_id FROM service_requests r')){
   const t=String(args[1]).replace('rst_','');
   return args[0]==='req_'+(t==='a'?'aaaaaaaa':'bbbbbbbb')?[{
    id:args[0],restaurant_id:args[1],table_session_id:'occ_'+t,table_id:'tbl_'+t,type:'WAITER',status:'PENDING'}]:[];
  }
  if(sql.includes('SELECT q.*,ts.table_id,ts.closed_at AS table_closed FROM quick_requests q')){
   const t=String(args[1]).replace('rst_','');
   return args[0]==='qreq_'+(t==='a'?'aaaaaaaa':'bbbbbbbb')?[{
    id:args[0],restaurant_id:args[1],table_session_id:'occ_'+t,table_id:'tbl_'+t,table_closed:null,status:'PENDING'}]:[];
  }
  if(sql.includes('SELECT enabled,review_url,version FROM restaurant_google_review_settings')){
   return [{enabled:1,review_url:'https://g.page/r/'+String(args[0])+'/review',version:1}];
  }
  if(sql.includes('SELECT enabled,url,version FROM tooru_contact_settings WHERE id=1')){
   return [{enabled:0,url:'',version:1}];
  }
  throw new Error('4.1-A: consulta não simulada: '+sql.slice(0,175));
 }
 prepare(sql:string):Prepared{
  let args:unknown[]=[];
  const db=this;
  const prepared:Prepared={
   bind(...values:unknown[]){args=values;return prepared;},
   async first<T>(){db.calls.push({sql,args,op:'first'});return (db.rows(sql,args)[0]??null) as T|null;},
   async all<T>(){db.calls.push({sql,args,op:'all'});return {results:db.rows(sql,args) as T[]};},
   async run(){throw new Error('Não esperado: a chamada HTTP de teste não deve fazer gravações');}
  };
  return prepared;
 }
 async batch(_queries:Prepared[]){this.batches++;throw new Error('Tentativa inesperada de escrita no teste negativo');}
}
function fixture(){
 const db=new FixtureDb();
 const forwarded:Array<{room:string;url:string;headers:Headers}>=[];
 const rooms:RoomsNamespace={
  idFromName(name:string){return name;},
  get(id:unknown){return {fetch:async(input:string|Request,init?:RequestInit)=>{
   const request=typeof input==='string'?new Request(input,init):input;
   forwarded.push({room:String(id),url:request.url,headers:request.headers});
   return new Response('simulated-websocket-proxy',{status:200});
  }};}
 };
 const env:Env={DB:db,ROOMS:rooms,APP_ORIGIN:ORIGIN,ENVIRONMENT:'homolog'};
 const ctx={waitUntil(){throw Error('Nunca se deve publicar um evento nestes testes negativos');}};
 const get=(path:string,token?:string,role='tooru_rest',extra:Record<string,string>={})=>
  worker.fetch(new Request(ORIGIN+'/api/v1'+path,{headers:{...(token?{cookie:role+'='+token}:{}),...extra}}),env,ctx);
 const post=(path:string,token?:string,extra:Record<string,string>={})=>
  worker.fetch(new Request(ORIGIN+'/api/v1'+path,{method:'POST',
   headers:{'content-type':'application/json',origin:ORIGIN,...(token?{cookie:'tooru_rest='+token}:{}),...extra},
   body:'{}'}),env,ctx);
 return {db,forwarded,get,post};
}
const codes=async(res:Response)=>(await res.json() as {error?:{code:string}}).error?.code;

test('4.1-A: dois operadores recebem apenas painel próprio, apesar de cabeçalho tenant forjado',async()=>{
 const {get,db}=fixture();
 for(const [t,foreign] of [['a','b'],['b','a']]){
  const res=await get('/restaurant/dashboard','operator-'+t,'tooru_rest',{'x-restaurant-id':'rst_'+foreign});
  assert.equal(res.status,200);
  const data=await res.json() as {restaurant:string;tables:Array<{id:string}>;pendingRequests:Array<{id:string}>};
  assert.equal(data.restaurant,'Restaurante '+t.toUpperCase());
  assert.deepEqual(data.tables.map(x=>x.id),['tbl_'+t]);
  assert.deepEqual(new Set(data.pendingRequests.map(x=>x.id)),
   new Set(['req_'+(t==='a'?'aaaaaaaa':'bbbbbbbb'),'qreq_'+(t==='a'?'aaaaaaaa':'bbbbbbbb')]));
  assert.equal(JSON.stringify(data).includes('tbl_'+foreign),false);
 }
 assert.equal(db.batches,0);
});

test('4.1-A: outro tenant não conclui chamado nem pedido rápido, mesmo conhecendo o ID',async()=>{
 const {post,db}=fixture();
 for(const [t,foreign] of [['a','b'],['b','a']]){
  const foreignId=foreign==='a'?'aaaaaaaa':'bbbbbbbb';
  for(const path of ['/restaurant/requests/req_'+foreignId+'/complete',
   '/restaurant/quick-requests/qreq_'+foreignId+'/complete']){
   const res=await post(path,'operator-'+t,{'x-restaurant-id':'rst_'+foreign});
   assert.equal(res.status,404,path);
   assert.equal(await codes(res),'REQUEST_NOT_FOUND');
  }
 }
 assert.equal(db.batches,0,'nenhuma operação cruzada deve atingir o lote de gravação');
});

test('4.1-A: WebSocket público exige sessão + origem e ignora IDs adulterados pelo cliente',async()=>{
 const {get,forwarded,db}=fixture();
 const upgrade={origin:ORIGIN,upgrade:'websocket'};
 assert.equal((await get('/restaurant/stream',undefined,'tooru_rest',upgrade)).status,401);
 assert.equal((await get('/restaurant/stream','operator-a','tooru_rest',{origin:'https://attacker.example',upgrade:'websocket'})).status,403);
 assert.equal((await get('/restaurant/stream','operator-a')).status,426);
 const ok=await get('/restaurant/stream','operator-a','tooru_rest',{...upgrade,'x-session-id':'fake-b','x-restaurant-id':'rst_b'});
 assert.equal(ok.status,200,'proxy simulado substitui o handshake WS real');
 assert.equal(forwarded.length,1);
 assert.equal(forwarded[0].room,'rst_a');
 assert.equal(forwarded[0].headers.get('x-session-id'),'rs_a');
 assert.equal(forwarded[0].headers.get('x-restaurant-id'),'rst_a');
 assert.equal(forwarded[0].headers.get('upgrade'),'websocket');
 assert.equal(forwarded[0].url,'https://internal/connect');
 db.operators.get(sha('operator-a'))!.revoked_at='2026-11-21T16:00:00.000Z';
 assert.equal((await get('/restaurant/stream','operator-a','tooru_rest',upgrade)).status,401);
 assert.equal(forwarded.length,1);
});

test('4.1-A: chamadas administrativas exigem MFA e operadores não recebem acesso administrativo',async()=>{
 const {get}=fixture();
 assert.equal((await get('/admin/tooru-contact')).status,401);
 assert.equal((await get('/admin/tooru-contact','operator-a')).status,401);
 const noMfa=await get('/admin/tooru-contact','admin-not-mfa','tooru_admin');
 assert.equal(noMfa.status,403);
 assert.equal(await codes(noMfa),'MFA_REQUIRED');
 const authorized=await get('/admin/tooru-contact','admin-mfa','tooru_admin');
 assert.equal(authorized.status,200);
 assert.deepEqual((await authorized.json() as {settings:{enabled:boolean;url:string}}).settings,{enabled:false,url:''});
});

test('4.1-A: cookie do cliente da mesa A não abre pedidos da tag B',async()=>{
 const {get,db}=fixture();
 const res=await get('/public/tags/'+publicB+'/requests','guest-a','tooru_client');
 assert.equal(res.status,409);
 assert.equal(await codes(res),'CLIENT_TABLE_MISMATCH');
 assert.equal(db.batches,0);
 assert.equal(db.calls.some(x=>x.sql.includes('JOIN request_participants')),false,
  'nenhum dado de participantes pode ser consultado depois da falha de vínculo');
});

test('4.1-A: sessão revogada, sem cookie e origem externa não autorizam ações',async()=>{
 const {get,post,db}=fixture();
 assert.equal((await get('/restaurant/dashboard')).status,401);
 const wrongOrigin=await post('/restaurant/requests/req_aaaaaaaa/complete','operator-a',{origin:'https://attacker.example'});
 assert.equal(wrongOrigin.status,403);
 assert.equal(await codes(wrongOrigin),'ORIGIN_REJECTED');
 db.operators.get(sha('operator-b'))!.expires_at='2020-01-01T00:00:00.000Z';
 const expired=await get('/restaurant/dashboard','operator-b');
 assert.equal(expired.status,401);
 assert.equal(await codes(expired),'AUTH_EXPIRED');
 assert.equal(db.batches,0);
});
