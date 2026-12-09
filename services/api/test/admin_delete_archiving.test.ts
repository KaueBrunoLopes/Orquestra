import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {digest} from '../src/crypto.ts';
import type {Env,Database,Prepared} from '../src/platform.ts';

/** API REAL compilada, apenas D1/Hub em memória. Nada remoto ou destrutivo. */
const compiled=await build({
 entryPoints:[new URL('../src/index.ts',import.meta.url).pathname],
 bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent'
});
const worker=(await import('data:text/javascript;base64,'+
 Buffer.from(compiled.outputFiles[0].text).toString('base64'))).default as
 {fetch:(req:Request,env:Env,ctx:{waitUntil(task:Promise<unknown>):void})=>Promise<Response>};
const ORIGIN='https://orquestra-homolog.test';
const ADMIN='test-only-admin-session';

type State={
 restaurants:Record<string,{slug:string;name:string;deleted_at:string|null;status:string}>;
 tables:Record<string,{restaurant_id:string;label:string;deleted_at:string|null;status:string}>;
 retiredTags:Set<string>;
 revokedAuth:Set<string>;
 statements:string[];
 auditActions:string[];
};

function fixture(mfa=true){
 const state:State={
  restaurants:{
   rst_a:{slug:'restaurante-a',name:'Restaurante A',deleted_at:null,status:'ACTIVE'},
   rst_b:{slug:'restaurante-b',name:'Restaurante B',deleted_at:null,status:'ACTIVE'}
  },
  tables:{
   tbl_a:{restaurant_id:'rst_a',label:'01',deleted_at:null,status:'ACTIVE'},
   tbl_b:{restaurant_id:'rst_b',label:'02',deleted_at:null,status:'ACTIVE'}
  },
  retiredTags:new Set(),revokedAuth:new Set(),statements:[],auditActions:[]
 };
 let adminDigest='';
 const db:Database={
  prepare(sql:string):Prepared{
   let args:unknown[]=[];
   const q=sql.replace(/\s+/g,' ').trim();
   const p:Prepared={
    bind(...params:unknown[]){args=params;return p;},
    async first<T>(){
     if(q.includes('FROM admin_sessions s JOIN admin_accounts a')){
      return (adminDigest===args[0]?{
       id:'as_test',admin_id:'adm_test',mfa_verified:mfa?1:0,
       status:'ACTIVE',expires_at:'2099-01-01T00:00:00.000Z',revoked_at:null
      }:null) as T|null;
     }
     if(q.startsWith('SELECT id,slug,name,deleted_at FROM restaurants WHERE id=?')){
      const r=state.restaurants[String(args[0])];
      return (r?{id:String(args[0]),...r}:null) as T|null;
     }
     if(q.startsWith('SELECT t.id,t.restaurant_id,t.label,t.deleted_at,r.deleted_at AS restaurant_deleted')){
      const id=String(args[0]),t=state.tables[id];
      return (t?{id,...t,restaurant_deleted:state.restaurants[t.restaurant_id].deleted_at}:null) as T|null;
     }
     throw Error('SQL first não previsto: '+q.slice(0,110));
    },
    async all<T>(){
     if(q.startsWith('SELECT * FROM event_outbox WHERE delivered_at IS NULL')){
      return {results:[] as T[]};
     }
     throw Error('SQL all não previsto: '+q.slice(0,110));
    },
    async run(){
     state.statements.push(q);
     if(q.startsWith('INSERT INTO audit_logs')){
      const action=args.find(value=>value==='TABLE_ARCHIVED'||value==='RESTAURANT_ARCHIVED');
      if(typeof action==='string')state.auditActions.push(action);
     }
     if(q.startsWith("UPDATE restaurants SET status='SUSPENDED',deleted_at=?")){
      const [at,id,slug]=args.map(String),r=state.restaurants[id];
      if(!r||r.deleted_at||r.slug!==slug)return {meta:{changes:0}};
      r.deleted_at=at;r.status='SUSPENDED';return {meta:{changes:1}};
     }
     if(q.startsWith("UPDATE tables SET status='BLOCKED',disabled_at=COALESCE(disabled_at,?),deleted_at=?")){
      const at=String(args[1]),id=String(args[2]),t=state.tables[id];
      if(!t||t.deleted_at)return {meta:{changes:0}};
      t.deleted_at=at;t.status='BLOCKED';return {meta:{changes:1}};
     }
     if(q.startsWith("UPDATE tables SET status='BLOCKED',disabled_at=COALESCE(disabled_at,?),deleted_at=COALESCE")){
      for(const [id,t] of Object.entries(state.tables)){
       if(t.restaurant_id===args[2]&&!t.deleted_at){t.deleted_at=String(args[1]);t.status='BLOCKED';}
      }
     }
     if(q.startsWith("UPDATE nfc_tags SET status='BLOCKED'")){
      state.retiredTags.add(q.includes('WHERE table_id=?')?String(args[2]):String(args[2]));
     }
     if(q.startsWith('UPDATE auth_sessions SET revoked_at=')){
      state.revokedAuth.add(String(args[1]));
     }
     if(/^DELETE\s+FROM\s+/i.test(q))throw Error('Exclusão física proibida em arquivamento');
     return {meta:{changes:1}};
    }
   };
   return p;
  },
  async batch(statements:Prepared[]){
   const result=[];
   for(const statement of statements)result.push(await statement.run());
   return result;
  }
 };
 const waitTasks:Promise<unknown>[]=[];
 const ctx={waitUntil(task:Promise<unknown>){waitTasks.push(task);}};
 const env={DB:db,ROOMS:{idFromName:()=>'',get:()=>({fetch:async()=>Response.json({delivered:0})})},
  APP_ORIGIN:ORIGIN,ENVIRONMENT:'homologation'} as Env;
 const request=(path:string,body:unknown,headers:Record<string,string>={})=>worker.fetch(
  new Request(ORIGIN+path,{method:'DELETE',headers:{
   origin:ORIGIN,cookie:'tooru_admin='+ADMIN,'content-type':'application/json',...headers
  },body:JSON.stringify(body)}),env,ctx);
 return {state,request,waitTasks,initialize:async()=>{adminDigest=await digest(ADMIN);}};
}
async function code(response:Response){
 return (await response.json() as {error:{code:string}}).error.code;
}

test('Admin DELETE: confirmação exata, MFA e Origin são obrigatórios',async()=>{
 const f=fixture();await f.initialize();
 const r=await f.request('/api/v1/admin/restaurants/rst_a',{intent:'ARCHIVE_RESTAURANT',confirmSlug:'errado'});
 assert.equal(r.status,422);assert.equal(await code(r),'RESTAURANT_DELETE_CONFIRMATION');
 assert.equal(f.state.statements.length,0);
 const other=fixture(false);await other.initialize();
 const denied=await other.request('/api/v1/admin/restaurants/rst_a',{intent:'ARCHIVE_RESTAURANT',confirmSlug:'restaurante-a'});
 assert.equal(denied.status,403);assert.equal(await code(denied),'MFA_REQUIRED');
 const cross=await f.request('/api/v1/admin/tables/tbl_a',{intent:'ARCHIVE_TABLE',confirmLabel:'01'},
  {origin:'https://malicioso.example.invalid'});
 assert.equal(cross.status,403);assert.equal(await code(cross),'ORIGIN_REJECTED');
 const missing=await f.request('/api/v1/admin/tables/tbl_a',{intent:'ARCHIVE_TABLE',confirmLabel:'incorreto'});
 assert.equal(missing.status,422);assert.equal(await code(missing),'TABLE_DELETE_CONFIRMATION');
 assert.equal(f.state.statements.length,0);
});

test('Admin DELETE mesa: arquiva só a mesa A, revoga NFC, fecha ocupação e mantém o outro restaurante',async()=>{
 const f=fixture();await f.initialize();
 const res=await f.request('/api/v1/admin/tables/tbl_a',{intent:'ARCHIVE_TABLE',confirmLabel:'01'});
 assert.equal(res.status,200);
 assert.deepEqual(await res.json(),{archived:true,historyPreserved:true,nfcRetired:true});
 await Promise.all(f.waitTasks);
 assert.ok(f.state.tables.tbl_a.deleted_at);
 assert.equal(f.state.tables.tbl_a.status,'BLOCKED');
 assert.equal(f.state.tables.tbl_b.deleted_at,null);
 assert.equal(f.state.restaurants.rst_a.deleted_at,null);
 assert.ok(f.state.retiredTags.has('tbl_a'));
 assert.ok(f.state.statements.some(q=>q.includes('UPDATE service_requests SET status=\'CLOSED\'')));
 assert.ok(f.state.statements.some(q=>q.includes('UPDATE quick_requests SET status=\'CLOSED\'')));
 assert.ok(f.state.auditActions.includes('TABLE_ARCHIVED'));
 const repeat=await f.request('/api/v1/admin/tables/tbl_a',{intent:'ARCHIVE_TABLE',confirmLabel:'01'});
 assert.equal(repeat.status,404);
});

test('Admin DELETE restaurante: arquiva A sem atingir B, revoga sessões, mesas e NFC',async()=>{
 const f=fixture();await f.initialize();
 const res=await f.request('/api/v1/admin/restaurants/rst_a',{
  intent:'ARCHIVE_RESTAURANT',confirmSlug:'restaurante-a'
 });
 assert.equal(res.status,200);
 assert.deepEqual(await res.json(),{archived:true,historyPreserved:true,nfcRetired:true});
 await Promise.all(f.waitTasks);
 assert.equal(f.state.restaurants.rst_a.status,'SUSPENDED');
 assert.ok(f.state.restaurants.rst_a.deleted_at);
 assert.equal(f.state.restaurants.rst_b.deleted_at,null);
 assert.ok(f.state.tables.tbl_a.deleted_at);
 assert.equal(f.state.tables.tbl_b.deleted_at,null);
 assert.ok(f.state.revokedAuth.has('rst_a'));
 assert.ok(f.state.retiredTags.has('rst_a'));
 assert.ok(f.state.auditActions.includes('RESTAURANT_ARCHIVED'));
 assert.ok(f.state.statements.every(q=>!/^DELETE\s+FROM\s+/i.test(q)));
 assert.equal((await f.request('/api/v1/admin/restaurants/rst_a',
  {intent:'ARCHIVE_RESTAURANT',confirmSlug:'restaurante-a'})).status,404);
});

test('Admin UI: dois botões acessíveis, confirmação dupla e filtro de catálogo/overview',()=>{
 const admin=readFileSync(new URL('../../../apps/web/src/admin/Admin.tsx',import.meta.url),'utf8');
 const catalog=readFileSync(new URL('../src/adminCatalog.ts',import.meta.url),'utf8');
 const overview=readFileSync(new URL('../src/adminOverview.ts',import.meta.url),'utf8');
 const migration=readFileSync(new URL('../../../database/migrations/0014_safe_admin_archiving.sql',import.meta.url),'utf8');
 for(const text of ['Excluir mesa','Excluir restaurante','ARCHIVE_TABLE','ARCHIVE_RESTAURANT',
  'onClick={()=>void deleteTable(table)}','onClick={()=>void deleteRestaurant()'])
  assert.ok(admin.includes(text),text);
 assert.match(admin,/const typed=window\.prompt/);
 assert.match(admin,/await askConfirm\('EXCLUIR/);
 assert.match(catalog,/r\.deleted_at IS NULL/);
 assert.match(catalog,/t\.deleted_at IS NULL/);
 assert.match(overview,/restaurants WHERE deleted_at IS NULL/);
 assert.match(migration,/prevent_restaurant_unarchive/);
 assert.match(migration,/prevent_table_unarchive/);
});
