import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

const bundled=await build({entryPoints:[new URL('../src/customerRoutes.ts',import.meta.url).pathname],
 bundle:true,platform:'node',target:'node22',format:'esm',write:false,logLevel:'silent'});
const exports=await import('data:text/javascript;base64,'+
 Buffer.from(bundled.outputFiles![0].text).toString('base64'));
const handle=exports.handleCustomerRoute as (req:Request,url:URL,env:any,deps:any)=>Promise<Response|null>;
const testSecret=Buffer.alloc(32,49).toString('base64url');
const TAG='tag_abcdefghijklmnopqrstuv';
const ORIGIN='https://orquestra-homolog.example';
const fail=(status:number,code:string):never=>{throw Object.assign(new Error(code),{status,code});};

function setup(){
 const calls:Array<{sql:string;args:unknown[]}>=[];
 let customer:Record<string,unknown>|null=null;
 let body:Record<string,unknown>={};
 let tenant='rst_a';
 const db={
  prepare:(sql:string)=>({bind:(...args:unknown[])=>({sql,args})}),
  batch:async(items:Array<{sql:string;args:unknown[]}>)=>{
   calls.push(...items);
   return items.map((_,index)=>({meta:{changes:index===1?1:0}}));
  }
 };
 const deps={
  clientAuth:async()=>({id:'cli_a',restaurant_id:'rst_a',table_session_id:'occ_a'}),
  restaurantAuth:async()=>({id:'rs_a',restaurant_id:tenant}),
  readBody:async()=>body,
  one:async (_db:unknown,sql:string,...args:unknown[])=>{
   if(sql.includes('FROM restaurant_customer_settings'))return {enabled:1,version:1};
   if(sql.includes('FROM customer_identifications'))return null;
   if(sql.includes('FROM restaurant_customers WHERE restaurant_id=? AND id=?'))return args[0]===tenant && args[1]==='cust_a' && customer?.restaurant_id===tenant?customer:null;
   return null;
  },
  all:async()=>[],
  exec:async()=>({meta:{changes:1}}),
  throttlePublic:async()=>{},
  throttle:async()=>{},
  fail,
  json:(obj:unknown,status=200)=>new Response(JSON.stringify(obj),{status}),
  now:()=> '2026-11-21T22:00:00.000Z',
  changes:(result:{meta?:{changes?:number}})=>result.meta?.changes??0,
  randomId:(prefix:string)=>prefix+'00000000-0000-4000-8000-000000000001'
 };
 return {
  calls,db,deps,
  setBody:(value:Record<string,unknown>)=>{body=value;},
  setCustomer:(row:Record<string,unknown>)=>{customer=row;},
  setTenant:(id:string)=>{tenant=id;}
 };
}

function request(path:string,method='GET'){
 const url=new URL(ORIGIN+'/api/v1/'+path);
 return {url,request:new Request(url,{method})};
}

test('3.9-D: chave sem aprovação não habilita NFC nem alteração de configuração',async()=>{
 const f=setup(),env={DB:f.db,CUSTOMER_DATA_KEY:testSecret};
 const tag=request('public/tags/'+TAG+'/identification');
 const state=await handle(tag.request,tag.url,env,f.deps);
 assert.deepEqual(await state!.json(),{enabled:false,completed:false,identified:false});
 const post=request('public/tags/'+TAG+'/identification','POST');
 f.setBody({action:'IDENTIFY',name:'Nome Exemplo',phone:'11999999999'});
 await assert.rejects(handle(post.request,post.url,env,f.deps),(e:any)=>e.status===409&&e.code==='CUSTOMER_IDENTIFICATION_UNAVAILABLE');
 const setting=request('restaurant/customer-identification');
 const read=await handle(setting.request,setting.url,env,f.deps);
 const settings=await read!.json();
 assert.equal(settings.configured,false);
 assert.equal(settings.keyConfigured,true);
 assert.equal(settings.privacyApproved,false);
 const update=request('restaurant/customer-identification','PUT');
 f.setBody({enabled:true,version:1});
 await assert.rejects(handle(update.request,update.url,env,f.deps),(e:any)=>e.status===403&&e.code==='CUSTOMER_PRIVACY_APPROVAL_REQUIRED');
});

test('3.9-D: sem cookie operacional válido não deve existir acesso à coleta',async()=>{
 const f=setup(),env={DB:f.db,CUSTOMER_DATA_KEY:testSecret,CUSTOMER_IDENTITY_LEGAL_APPROVED:'true'};
 f.deps.clientAuth=async()=>fail(401,'CLIENT_SESSION_REQUIRED');
 const route=request('public/tags/'+TAG+'/identification','POST');
 f.setBody({action:'IDENTIFY',name:'Ana',phone:'11999999999'});
 await assert.rejects(handle(route.request,route.url,env,f.deps),(e:any)=>e.status===401);
 assert.equal(f.calls.length,0);
});

test('3.9-D: outro restaurante não encontra nem remove cadastro alheio',async()=>{
 const f=setup(),env={DB:f.db,CUSTOMER_DATA_KEY:testSecret};
 f.setCustomer({id:'cust_a',restaurant_id:'rst_a',name_cipher:'opaque',phone_cipher:'opaque'});
 f.setTenant('rst_b');
 f.setBody({intent:'DELETE_CUSTOMER',confirmName:'Ana'});
 const route=request('restaurant/customers/cust_a','DELETE');
 await assert.rejects(handle(route.request,route.url,env,f.deps),(e:any)=>e.status===404&&e.code==='CUSTOMER_NOT_FOUND');
 assert.equal(f.calls.length,0);
});

test('3.9-D: exclusão exige nome exato, desvincula e não toca em chamados',async()=>{
 // Proteção criptográfica real do registro de fixture (nenhuma PII em logs).
 const cryptoBundle=await build({entryPoints:[new URL('../src/customerIdentity.ts',import.meta.url).pathname],
 bundle:true,platform:'node',target:'node22',format:'esm',write:false,logLevel:'silent'});
 const {protectIdentity}=await import('data:text/javascript;base64,'+Buffer.from(cryptoBundle.outputFiles[0].text).toString('base64'));
 const record=await protectIdentity(testSecret,'rst_a',{name:'Cliente Exemplo',phone:'+5511999999999'});
 const f=setup(),env={DB:f.db,CUSTOMER_DATA_KEY:testSecret};
 f.setCustomer({id:'cust_a',restaurant_id:'rst_a',name_cipher:record.nameCipher,phone_cipher:record.phoneCipher});
 const route=request('restaurant/customers/cust_a','DELETE');
 f.setBody({intent:'DELETE_CUSTOMER',confirmName:'Nome incorreto'});
 await assert.rejects(handle(route.request,route.url,env,f.deps),(e:any)=>e.status===422&&e.code==='CUSTOMER_DELETE_CONFIRMATION');
 assert.equal(f.calls.length,0);
 f.setBody({intent:'DELETE_CUSTOMER',confirmName:'Cliente Exemplo'});
 const outcome=await handle(route.request,route.url,env,f.deps);
 assert.deepEqual(await outcome!.json(),{deleted:true});
 assert.equal(f.calls.length,3);
 assert.match(f.calls[0].sql,/UPDATE customer_identifications SET status='SKIPPED',customer_id=NULL/);
 assert.match(f.calls[1].sql,/DELETE FROM restaurant_customers WHERE restaurant_id=\?/);
 assert.match(f.calls[2].sql,/INSERT INTO audit_logs/);
 assert.ok(f.calls[2].args.includes('CUSTOMER_DELETED'));
 assert.ok(f.calls[2].args.includes('CUSTOMER'));
 assert.ok(!f.calls.some(c=>c.sql.includes('service_requests')||c.sql.includes('quick_requests')||c.sql.includes('client_sessions')));
 assert.ok(!f.calls.flatMap(c=>c.args).includes('Cliente Exemplo'));
 assert.ok(!f.calls.flatMap(c=>c.args).includes('+5511999999999'));
});
