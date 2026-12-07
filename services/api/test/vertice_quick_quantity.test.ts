/** Quantidade nas opções do botão próprio (07/12/2026). Worker real sobre SQLite descartável, sem Cloudflare. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {build} from 'esbuild';

const root=new URL('../../../',import.meta.url),dir=new URL('database/migrations/',root);
const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');
for(const f of readdirSync(dir).filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync(new URL(f,dir),'utf8'));
type Bound={sql:string;args:any[]};
function prepare(sql:string,args:any[]=[]):any{return {sql,args,bind:(...v:any[])=>prepare(sql,v.map(x=>x===undefined?null:typeof x==='boolean'?Number(x):x)),
 first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),
 run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}})};}
const DB={prepare,batch:async(list:Bound[])=>{
 await Promise.resolve();
 db.exec('BEGIN');try{const result=list.map(q=>({meta:{changes:Number(db.prepare(q.sql).run(...q.args).changes)}}));db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}
}};
const src=(f:string)=>decodeURIComponent(new URL('../src/'+f,import.meta.url).pathname).replace(/^\/([A-Za-z]:)/,'$1');
async function load(entry:string){
 const out=await build({entryPoints:[src(entry)],bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent'});
 return import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'));
}
const worker=(await load('index.ts')).default;
const origin='https://orquestra-homolog.test',at=new Date().toISOString(),later=new Date(Date.now()+86400_000).toISOString();
const env={DB,APP_ORIGIN:origin,ENVIRONMENT:'homologation',STAFF_PIN_PEPPER:'synthetic-fixture-only-not-a-real-secret',
 CUSTOMER_DATA_KEY:Buffer.alloc(32,9).toString('base64url'),CUSTOMER_IDENTITY_LEGAL_APPROVED:'true',
 ROOMS:{idFromName:(s:string)=>s,get:()=>({fetch:async()=>new Response('ok')})}};
const ctx={waitUntil:(_p:Promise<unknown>)=>{}};
const sha=(v:string)=>createHash('sha256').update(v).digest('hex');
const tag=(t:string)=>'tag-'+t+'-abcdefghijklmnopqrstuvwxyz012345';
for(const t of ['a','b']){
 const rid='rst_'+t;
 db.prepare('INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)').run(rid,'rest-'+t,'Restaurante '+t,at);
 db.prepare('INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)').run('tbl_'+t,rid,'01',at);
 db.prepare('INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)').run('tag_'+t,rid,'tbl_'+t,tag(t),at);
 db.prepare('INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)').run('occ_'+t,rid,'tbl_'+t,at);
 for(const g of ['1','2'])db.prepare('INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at,nfc_tag_id,tag_access_epoch) VALUES(?,?,?,?,1,?,?,1)').run('guest_'+t+g,rid,'occ_'+t,sha('guest-token-'+t+g),at,'tag_'+t);
}
const catalog=[{id:'qi_drink',label:'Pedir mais uma bebida',enabled:true,featured:true,sector:'BAR',options:['Repetir a mesma bebida','Cerveja','Refrigerante'],
  suboptions:[[],['Heineken','Brahma','Stella Artois'],['Coca-Cola','Guaraná']]},
 {id:'qi_water',label:'Água',enabled:true}];
db.prepare('INSERT INTO restaurant_quick_catalog(restaurant_id,content_json,version,updated_at) VALUES(?,?,1,?)').run('rst_a',JSON.stringify(catalog),at);
db.prepare('INSERT INTO restaurant_accounts(id,restaurant_id,password_hash) VALUES(?,?,?)').run('acc_a','rst_a','x');
db.prepare('INSERT INTO auth_sessions(id,restaurant_id,account_id,token_digest,created_at,expires_at,last_seen_at) VALUES(?,?,?,?,?,?,?)').run('rs_a','rst_a','acc_a',sha('portal-token-a'),at,later,at);
let ipSeq=0;
async function call(path:string,cookie:string,body?:unknown,key?:string){
 const headers:Record<string,string>={cookie,'cf-connecting-ip':'198.51.100.'+(++ipSeq%200)};
 if(body!==undefined){headers.origin=origin;headers['content-type']='application/json';headers['idempotency-key']=key??'idem-'+String(ipSeq).padStart(4,'0')+'-'+'q'.repeat(16);}
 const res=await worker.fetch(new Request(origin+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body)}),env,ctx);
 const value=await res.text();return {status:res.status,data:value?JSON.parse(value):null};
}
const guest=(t:string,g='1')=>'tooru_client=guest-token-'+t+g;
const Q=(t:string)=>'/api/v1/public/tags/'+tag(t)+'/quick-requests';
const qty=(item:string)=>(db.prepare("SELECT quantity FROM quick_requests WHERE restaurant_id='rst_a' AND item_id=? AND status='PENDING'").get(item) as any)?.quantity;
const events=(type:string)=>Number((db.prepare("SELECT count(*) AS n FROM event_outbox WHERE restaurant_id='rst_a' AND event_type=?").get(type) as any).n);

test('Quantidade: só nas opções do botão próprio, de 1 a 10',async()=>{
 for(const bad of [0,11,2.5,'2',null])
  assert.equal((await call(Q('a'),guest('a'),{itemId:'qi_drink',option:'Cerveja',sub:'Heineken',quantity:bad})).data.error.code,'INVALID_QUICK_QUANTITY',JSON.stringify(bad));
 assert.equal((await call(Q('a'),guest('a'),{itemId:'qi_water',quantity:2})).data.error.code,'INVALID_QUICK_QUANTITY','item simples não tem quantidade');
 assert.equal(qty('qi_drink.o2.s1'),undefined,'nada gravado');
});
test('Quantidade: novo pedido igual da mesma mesa soma, sem contar duas vezes a mesma tentativa',async()=>{
 let r=await call(Q('a'),guest('a'),{itemId:'qi_drink',option:'Cerveja',sub:'Heineken',quantity:2});
 assert.equal(r.status,201);assert.equal(r.data.quantity,2);assert.equal(qty('qi_drink.o2.s1'),2);
 const createdBefore=events('request.created');
 // Outro celular da mesma mesa pede mais 3: o mesmo chamado passa a 5 e o painel recebe um aviso.
 const key='idem-repeat-'+'k'.repeat(20);
 r=await call(Q('a'),guest('a','2'),{itemId:'qi_drink',option:'Cerveja',sub:'Heineken',quantity:3},key);
 assert.equal(r.status,200);assert.equal(r.data.quantity,5);assert.equal(r.data.sharedOperationalRequest,true);
 assert.equal(events('request.quantity'),1);assert.equal(events('request.created'),createdBefore,'não cria outro chamado');
 // Rede caiu e o celular reenviou a mesma tentativa: não soma de novo.
 r=await call(Q('a'),guest('a','2'),{itemId:'qi_drink',option:'Cerveja',sub:'Heineken',quantity:3},key);
 assert.equal(r.data.replayed,true);assert.equal(qty('qi_drink.o2.s1'),5);assert.equal(events('request.quantity'),1);
 // Mesma chave com outra quantidade é outra tentativa: recusa.
 assert.equal((await call(Q('a'),guest('a','2'),{itemId:'qi_drink',option:'Cerveja',sub:'Heineken',quantity:4},key)).status,409);
 // Sem quantidade continua valendo 1.
 r=await call(Q('a'),guest('a'),{itemId:'qi_drink',option:'Repetir a mesma bebida'});assert.equal(r.status,201);assert.equal(qty('qi_drink.o1'),1);
 // O NFC sabe quanto já foi pedido; o painel e a equipe recebem a quantidade.
 const mine=(await call(Q('a'),guest('a'))).data;
 assert.equal(mine.pendingQuantities['qi_drink.o2.s1'],5);
 const dash=(await call('/api/v1/restaurant/dashboard','tooru_rest=portal-token-a')).data;
 assert.equal(dash.pendingRequests.find((p:any)=>p.itemId==='qi_drink.o2.s1').quantity,5);
 // Teto de 99 por chamado.
 db.prepare("UPDATE quick_requests SET quantity=95 WHERE item_id='qi_drink.o2.s1'").run();
 r=await call(Q('a'),guest('a'),{itemId:'qi_drink',option:'Cerveja',sub:'Heineken',quantity:10});assert.equal(r.data.quantity,99);
 // Depois de atendido, um pedido novo começa outro chamado com a própria quantidade.
 const id=(db.prepare("SELECT id FROM quick_requests WHERE item_id='qi_drink.o2.s1' AND status='PENDING'").get() as any).id;
 const csrf=dash.csrfToken;
 const done=await worker.fetch(new Request(origin+'/api/v1/restaurant/quick-requests/'+id+'/complete',{method:'POST',headers:{cookie:'tooru_rest=portal-token-a',origin,'content-type':'application/json',...(csrf?{'x-csrf-token':csrf}:{})},body:'{}'}),env,ctx);
 assert.equal(done.status,200,await done.clone().text());
 r=await call(Q('a'),guest('a'),{itemId:'qi_drink',option:'Cerveja',sub:'Heineken',quantity:1});assert.equal(r.status,201);assert.equal(qty('qi_drink.o2.s1'),1);
 // Histórico mostra a quantidade.
 const month=at.slice(0,7);
 const hist=(await call('/api/v1/restaurant/history?month='+month,'tooru_rest=portal-token-a')).data;
 assert.ok(hist.requests.some((x:any)=>x.item==='99× Cerveja: Heineken'),JSON.stringify(hist.requests.map((x:any)=>x.item)));
});
test('Quantidade: mesa de outro restaurante não soma no chamado de outra',async()=>{
 const r=await call(Q('b'),guest('b'),{itemId:'qi_drink',option:'Cerveja',sub:'Heineken',quantity:2});
 assert.equal(r.status,409,'restaurante b não tem esse botão');
 assert.equal(qty('qi_drink.o2.s1'),1);
});
test('Painel: pedidos rápidos da mesma mesa num card só, na posição do mais prioritário; quantidade chega ao vivo',async()=>{
 const {groupCalls,quickLabel,applyRestaurantEvent}=await import('../../../apps/web/src/restaurante/live.ts');
 const c=(id:string,type:string,table:string)=>({id,type,table_id:table});
 const groups=groupCalls([c('b1','BILL','t2'),c('q1','QUICK','t1'),c('w1','WAITER','t1'),c('q2','QUICK','t2'),c('q3','QUICK','t1')]);
 assert.deepEqual(groups.map((g:any[])=>g.map(x=>x.id)),[['b1'],['q1','q3'],['w1'],['q2']]);
 assert.equal(quickLabel({itemLabel:'Cerveja: Heineken',quantity:3}),'3× Cerveja: Heineken');
 assert.equal(quickLabel({itemLabel:'Água',quantity:1}),'Água');
 const snap:any={restaurant:'R',tables:[{id:'t1',label:'01',status:'ACTIVE',occupancy_id:'o1',opened_at:at,pending_count:1}],
  pendingRequests:[{id:'q1',table_id:'t1',table_label:'01',type:'QUICK',created_at:at,itemId:'qi_drink.o2.s1',itemLabel:'Cerveja: Heineken',quantity:2}],serverTime:at,snapshotVersion:4,expiresAt:later};
 const ev=(payload:any,version=5)=>({eventId:'e',restaurantId:'r',type:'request.quantity',version,payload});
 const r=applyRestaurantEvent(snap,ev({itemId:'qi_drink.o2.s1',tableId:'t1',added:3}));
 assert.equal(r.kind,'delta');assert.equal(r.newRequest,true,'toca o alerta');assert.equal(r.snapshot.pendingRequests[0].quantity,5);
 assert.equal(applyRestaurantEvent(snap,ev({itemId:'qi_outro',tableId:'t1',added:1})).kind,'sync','pedido desconhecido: confere no servidor');
 assert.equal(applyRestaurantEvent(snap,ev({itemId:'qi_drink.o2.s1',tableId:'t1',added:0})).kind,'sync');
});
