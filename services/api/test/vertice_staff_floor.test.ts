/** Vértice — painel individual da equipe: mesas e chamados (somente leitura) e módulos no /me.
 * Worker real (bundle esbuild) sobre SQLite em memória com TODAS as migrations; dados 100% sintéticos.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readdirSync,readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {build} from 'esbuild';

const srcPath=(file:string)=>decodeURIComponent(new URL('../src/'+file,import.meta.url).pathname).replace(/^\/([A-Za-z]:)/,'$1');
async function load(file:string){
 const out=await build({entryPoints:[srcPath(file)],bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent'});
 return import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'));
}

// ---------- Worker real + SQLite com migrations ----------
const root=new URL('../../../',import.meta.url);
const sqlite=new DatabaseSync(':memory:');
sqlite.exec('PRAGMA foreign_keys=ON');
const migrationsDir=new URL('database/migrations/',root);
for(const file of readdirSync(migrationsDir).filter(f=>f.endsWith('.sql')).sort())
 sqlite.exec(readFileSync(new URL(file,migrationsDir),'utf8'));

type Bound={sql:string;values:unknown[]};
const norm=(v:unknown)=>v===undefined?null:typeof v==='boolean'?(v?1:0):v;
function prepared(sql:string,values:unknown[]=[]):any{
 return {
  sql,values,
  bind:(...v:unknown[])=>prepared(sql,v.map(norm)),
  first:async()=>sqlite.prepare(sql).get(...(values as any[]))??null,
  all:async()=>({results:sqlite.prepare(sql).all(...(values as any[]))}),
  run:async()=>({meta:{changes:Number(sqlite.prepare(sql).run(...(values as any[])).changes)}})
 };
}
const DB={
 prepare:(sql:string)=>prepared(sql),
 // D1 batch é transacional: tudo ou nada.
 batch:async(list:Bound[])=>{
  sqlite.exec('BEGIN');
  try{
   const out=list.map(q=>({meta:{changes:Number(sqlite.prepare(q.sql).run(...(q.values as any[])).changes)}}));
   sqlite.exec('COMMIT');return out;
  }catch(e){sqlite.exec('ROLLBACK');throw e;}
 }
};
const ORIGIN='https://orquestra-homolog.test';
const PEPPER='pepper-sintetico-somente-para-teste-local-0123456789';
const env:any={DB,ROOMS:{idFromName:(n:string)=>n,get:()=>({fetch:async()=>new Response('ok')})},
 APP_ORIGIN:ORIGIN,ENVIRONMENT:'homologation'};
const ctx={waitUntil:(p:Promise<unknown>)=>{p.catch(()=>{});}};
const worker=(await load('index.ts')).default as {fetch:(r:Request,e:unknown,c:unknown)=>Promise<Response>};

const sha=(v:string)=>createHash('sha256').update(v).digest('hex');
const now=new Date().toISOString(),later=new Date(Date.now()+86400_000).toISOString();
for(const t of ['a','b']){
 sqlite.prepare('INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)').run('rst_'+t,'rest-'+t,'Restaurante '+t.toUpperCase(),now);
 sqlite.prepare('INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)').run('tbl_'+t,'rst_'+t,'01',now);
 sqlite.prepare('INSERT INTO restaurant_accounts(id,restaurant_id,password_hash) VALUES(?,?,?)').run('acc_'+t,'rst_'+t,'x');
 sqlite.prepare('INSERT INTO auth_sessions(id,restaurant_id,account_id,token_digest,created_at,expires_at,last_seen_at) VALUES(?,?,?,?,?,?,?)')
  .run('rs_'+t,'rst_'+t,'acc_'+t,sha('portal-token-'+t),now,later,now);
}
const legacyCount=()=>sqlite.prepare('SELECT (SELECT count(*) FROM auth_sessions)+(SELECT count(*) FROM table_sessions)+(SELECT count(*) FROM service_requests) AS n').get() as {n:number};
const legacyBefore=legacyCount().n;

type Jar=Record<string,string>;
async function call(method:string,path:string,{jar={},body,portal,csrf,site}:{jar?:Jar;body?:unknown;portal?:'a'|'b';csrf?:string|null;site?:string}={}){
 const cookies={...jar,...(portal?{tooru_rest:'portal-token-'+portal}:{})};
 const headers:Record<string,string>={'cf-connecting-ip':'198.51.100.7'};
 if(Object.keys(cookies).length)headers.cookie=Object.entries(cookies).map(([k,v])=>`${k}=${v}`).join('; ');
 if(method!=='GET'){
  headers.origin=ORIGIN;headers['content-type']='application/json';
  if(site)headers['sec-fetch-site']=site;
  const token=portal?cookies.tooru_rest:cookies.tooru_staff;
  const scope=portal?'restaurant-staff-management':'staff-session';
  if(csrf!==null&&token)headers['x-csrf-token']=csrf??sha('vertice-csrf:v1:'+scope+':'+token);
  if(portal&&cookies.tooru_staff)headers['x-staff-csrf-token']=sha('vertice-csrf:v1:staff-session:'+cookies.tooru_staff);
 }
 const res=await worker.fetch(new Request(ORIGIN+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)}),env,ctx);
 const setCookies=res.headers.getSetCookie?.()??[];
 const text=await res.text();
 return {status:res.status,data:text?JSON.parse(text):null,setCookies};
}
const cookieValue=(set:string[],name:string)=>{
 const hit=set.find(c=>c.startsWith(name+'='));
 return hit?hit.slice(name.length+1).split(';')[0]:undefined;
};
const enableStaff=(t:'a'|'b',on:0|1)=>sqlite.prepare(`INSERT INTO vertice_restaurant_modules(restaurant_id,staff_enabled,updated_at) VALUES(?,?,?)
 ON CONFLICT(restaurant_id) DO UPDATE SET staff_enabled=excluded.staff_enabled`).run('rst_'+t,on,now);


const month=now.slice(0,7);
function seedFloor(){
 // A: mesa 01 ocupada com chamado de garçom, conta e pedido rápido; mesa 02 livre; mesa 03 arquivada.
 sqlite.prepare('INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)').run('tbl_a2','rst_a','02',now);
 sqlite.prepare('INSERT INTO tables(id,restaurant_id,label,created_at,deleted_at) VALUES(?,?,?,?,?)').run('tbl_a3','rst_a','03',now,now);
 sqlite.prepare('INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)').run('ts_a','rst_a','tbl_a',now);
 sqlite.prepare('INSERT INTO service_requests(id,restaurant_id,table_session_id,type,retention_month,created_at) VALUES(?,?,?,?,?,?)').run('req_00000000-0000-4000-8000-0000000000a1','rst_a','ts_a','WAITER',month,'2026-12-05T12:00:00.000Z');
 sqlite.prepare('INSERT INTO service_requests(id,restaurant_id,table_session_id,type,retention_month,created_at) VALUES(?,?,?,?,?,?)').run('req_00000000-0000-4000-8000-0000000000b1','rst_a','ts_a','BILL',month,'2026-12-05T12:05:00.000Z');
 sqlite.prepare('INSERT INTO quick_requests(id,restaurant_id,table_session_id,item_id,item_label,retention_month,created_at) VALUES(?,?,?,?,?,?,?)').run('qreq_00000000-0000-4000-8000-0000000000d1','rst_a','ts_a','water','Água',month,'2026-12-05T11:00:00.000Z');
 // B: outro restaurante, nunca pode aparecer para A.
 sqlite.prepare('INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)').run('ts_b','rst_b','tbl_b',now);
 sqlite.prepare('INSERT INTO service_requests(id,restaurant_id,table_session_id,type,retention_month,created_at) VALUES(?,?,?,?,?,?)').run('req_00000000-0000-4000-8000-0000000000c1','rst_b','ts_b','WAITER',month,now);
}
const snapshot=()=>JSON.stringify(['table_sessions','service_requests','quick_requests','client_sessions'].map(t=>sqlite.prepare('SELECT * FROM '+t+' ORDER BY id').all()));

test('Vértice equipe: garçom vê mesas e chamados do próprio restaurante, sem dados de cliente, e atende só garçom/pedido rápido',async()=>{
 enableStaff('a',1);
 env.STAFF_PIN_PEPPER=PEPPER;
 seedFloor();
 const waiter=await call('POST','/api/v1/restaurant/vertice/staff',{portal:'a',body:{displayName:'Garçom Fictício',role:'WAITER',pin:'482915'}});
 const cook=await call('POST','/api/v1/restaurant/vertice/staff',{portal:'a',body:{displayName:'Cozinha Fictícia',role:'KITCHEN',pin:'739104'}});
 assert.equal(waiter.status,201);assert.equal(cook.status,201);
 const pairing=await call('POST','/api/v1/restaurant/vertice/devices/pairings',{portal:'a',body:{label:'Celular salão'}});
 const paired=await call('POST','/api/v1/vertice/devices/pair',{body:{restaurantSlug:'rest-a',code:pairing.data.code}});
 const device={tooru_vdev:cookieValue(paired.setCookies,'tooru_vdev')!};
 const login=async(id:string,pin:string)=>({...device,tooru_staff:cookieValue((await call('POST','/api/v1/vertice/staff/login',{jar:device,body:{staffId:id,pin}})).setCookies,'tooru_staff')!});
 const ws=await login(waiter.data.id,'482915'),ks=await login(cook.data.id,'739104');

 // Sem sessão: nada.
 assert.equal((await call('GET','/api/v1/vertice/staff/floor')).status,401);
 assert.equal((await call('GET','/api/v1/vertice/staff/floor',{jar:device})).status,401);

 // /me informa os módulos contratados (aqui, só a equipe ligada).
 const me=await call('GET','/api/v1/vertice/staff/me',{jar:ws});
 assert.deepEqual(me.data.modules,{menu:false,orders:false,kds:false,billing:false,manualPrint:false,loyalty:false});

 const before=snapshot();
 const floor=await call('GET','/api/v1/vertice/staff/floor',{jar:ws});
 assert.equal(floor.status,200);
 assert.deepEqual(floor.data.tables.map((t:any)=>[t.label,t.occupied,t.waiterPending,t.billPending,t.quickPending]),[['01',true,1,1,1],['02',false,0,0,0]]);
 // Prioridade igual ao painel do restaurante: conta, garçom, pedido rápido.
 assert.deepEqual(floor.data.requests.map((r:any)=>[r.type,r.tableLabel,r.itemLabel]),[['BILL','01',null],['WAITER','01',null],['QUICK','01','Água']]);
 const dump=JSON.stringify(floor.data);
 for(const leak of ['rst_b','req_00000000-0000-4000-8000-0000000000c1','ts_b','customer','phone','Names'])assert.equal(dump.includes(leak),false,leak);
 assert.equal(snapshot(),before,'leitura não altera mesas nem chamados');
 assert.equal((await call('POST','/api/v1/vertice/staff/floor',{jar:ws,body:{}})).status,405);

 // Cozinha não tem VIEW_TABLES por padrão.
 const denied=await call('GET','/api/v1/vertice/staff/floor',{jar:ks});
 assert.equal(denied.status,403);assert.equal(denied.data.error.code,'STAFF_PERMISSION_DENIED');
 // Override individual retira a permissão do garçom imediatamente.
 sqlite.prepare('INSERT INTO vertice_staff_overrides(restaurant_id,staff_id,permission,allowed,updated_at) VALUES(?,?,?,?,?)').run('rst_a',waiter.data.id,'VIEW_TABLES',0,now);
 assert.equal((await call('GET','/api/v1/vertice/staff/floor',{jar:ws})).status,403);
 sqlite.prepare('DELETE FROM vertice_staff_overrides WHERE staff_id=?').run(waiter.data.id);

 // Marcar como atendido (decisão de 05/12/2026): garçom e pedido rápido; conta continua no painel do restaurante.
 const attend=(id:string,jar:Record<string,string>,opts:{csrf?:string|null}={})=>call('POST','/api/v1/vertice/calls/'+id+'/attend',{jar,body:{},...opts});
 assert.equal((await attend('req_00000000-0000-4000-8000-0000000000a1',{})).status,401);
 assert.equal((await attend('req_00000000-0000-4000-8000-0000000000a1',ws,{csrf:null})).status,403,'CSRF obrigatório');
 assert.equal((await attend('req_00000000-0000-4000-8000-0000000000a1',ks)).status,403,'cozinha sem VIEW_TABLES');
 assert.equal((await attend('req_00000000-0000-4000-8000-0000000000c1',ws)).status,404,'chamado de outro restaurante');
 const bill=await attend('req_00000000-0000-4000-8000-0000000000b1',ws);
 assert.equal(bill.status,422);assert.equal(bill.data.error.code,'STAFF_BILL_IN_RESTAURANT_PANEL');
 assert.equal((await call('GET','/api/v1/vertice/calls/req_00000000-0000-4000-8000-0000000000a1/attend',{jar:ws})).status,405);
 const okWaiter=await attend('req_00000000-0000-4000-8000-0000000000a1',ws);
 assert.equal(okWaiter.status,200);assert.deepEqual(okWaiter.data,{status:'ATTENDED',tableReleased:false});
 assert.equal((await attend('req_00000000-0000-4000-8000-0000000000a1',ws)).status,409,'segunda vez: já atendido');
 const okQuick=await attend('qreq_00000000-0000-4000-8000-0000000000d1',ws);assert.equal(okQuick.status,200);
 const row=sqlite.prepare("SELECT status,completed_by_session_id FROM service_requests WHERE id='req_00000000-0000-4000-8000-0000000000a1'").get() as any;
 assert.equal(row.status,'ATTENDED');assert.match(row.completed_by_session_id,/^vss_/);
 assert.equal((sqlite.prepare("SELECT count(*) AS n FROM request_events WHERE request_id='req_00000000-0000-4000-8000-0000000000a1' AND action='ATTENDED' AND actor_type='STAFF'").get() as any).n,1);
 assert.equal((sqlite.prepare("SELECT count(*) AS n FROM quick_request_events WHERE request_id='qreq_00000000-0000-4000-8000-0000000000d1' AND action='ATTENDED'").get() as any).n,1);
 assert.deepEqual((sqlite.prepare("SELECT action FROM vertice_staff_audit WHERE actor_type='STAFF' AND actor_ref=? AND action LIKE '%ATTENDED' ORDER BY action").all(waiter.data.id) as any[]).map(r=>r.action),['QUICK_REQUEST_ATTENDED','WAITER_CALL_ATTENDED']);
 // Nada além do próprio chamado mudou: mesa aberta, conta pendente, chamado do restaurante B intacto.
 assert.equal((sqlite.prepare("SELECT closed_at FROM table_sessions WHERE id='ts_a'").get() as any).closed_at,null);
 assert.equal((sqlite.prepare("SELECT status FROM service_requests WHERE id='req_00000000-0000-4000-8000-0000000000b1'").get() as any).status,'PENDING');
 assert.equal((sqlite.prepare("SELECT status FROM service_requests WHERE id='req_00000000-0000-4000-8000-0000000000c1'").get() as any).status,'PENDING');
 assert.ok((sqlite.prepare("SELECT count(*) AS n FROM event_outbox WHERE restaurant_id='rst_a' AND event_type='sync.required'").get() as any).n>=2);
 assert.equal((sqlite.prepare("SELECT count(*) AS n FROM event_outbox WHERE restaurant_id='rst_b'").get() as any).n,0);
 assert.deepEqual((await call('GET','/api/v1/vertice/staff/floor',{jar:ws})).data.requests.map((r:any)=>r.type),['BILL']);
 // Override retira a permissão: atender também é recusado.
 sqlite.prepare("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,retention_month,created_at) VALUES('req_00000000-0000-4000-8000-0000000000a2','rst_a','ts_a','WAITER',?,?)").run(month,now);
 sqlite.prepare('INSERT INTO vertice_staff_overrides(restaurant_id,staff_id,permission,allowed,updated_at) VALUES(?,?,?,?,?)').run('rst_a',waiter.data.id,'VIEW_TABLES',0,now);
 assert.equal((await attend('req_00000000-0000-4000-8000-0000000000a2',ws)).status,403);
 sqlite.prepare('DELETE FROM vertice_staff_overrides WHERE staff_id=?').run(waiter.data.id);

 // Mesa liberada some da fila de chamados.
 sqlite.prepare("UPDATE table_sessions SET closed_at=? WHERE id='ts_a'").run(now);
 const closed=await call('GET','/api/v1/vertice/staff/floor',{jar:ws});
 assert.equal(closed.data.requests.length,0);assert.equal(closed.data.tables[0].occupied,false);

 // Módulo equipe desligado: indisponível.
 enableStaff('a',0);
 const off=await call('GET','/api/v1/vertice/staff/floor',{jar:ws});
 assert.equal(off.status,404);assert.equal(off.data.error.code,'VERTICE_STAFF_NOT_AVAILABLE');
 assert.equal((sqlite.prepare('PRAGMA foreign_key_check').all()).length,0);
});
