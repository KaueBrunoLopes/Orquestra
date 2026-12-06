/** Indicadores (E8, 06/12/2026). Worker real sobre SQLite descartável, sem Cloudflare. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {build} from 'esbuild';
import {localHourHistogram,parseIndicatorPeriod,percent,rankedLabels,roundMinutes} from '../src/indicators.ts';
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
 db.prepare('INSERT INTO restaurant_accounts(id,restaurant_id,password_hash) VALUES(?,?,?)').run('acc_'+t,rid,'x');
 db.prepare('INSERT INTO auth_sessions(id,restaurant_id,account_id,token_digest,created_at,expires_at,last_seen_at) VALUES(?,?,?,?,?,?,?)').run('rs_'+t,rid,'acc_'+t,sha('portal-token-'+t),at,later,at);
}
let ipSeq=0;
async function call(path:string,cookie:string){
 const res=await worker.fetch(new Request(origin+path,{headers:{cookie,'cf-connecting-ip':'198.51.100.'+(++ipSeq%200)}}),env,ctx);
 const value=await res.text();return {status:res.status,data:value?JSON.parse(value):null};
}
const portal=(t:string)=>'tooru_rest=portal-token-'+t;
const I='/api/v1/restaurant/indicators';
const ago=(minutes:number)=>new Date(Date.now()-minutes*60000).toISOString();
const month=(iso:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).format(new Date(iso)).slice(0,7);
let seq=0;
function request(rid:string,type:string,createdMin:number,doneAfter:number|null){
 const created=ago(createdMin),done=doneAfter===null?null:new Date(Date.parse(created)+doneAfter*60000).toISOString();
 db.prepare('INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at,completed_at) VALUES(?,?,?,?,?,?,?,?)')
  .run('req_'+(++seq),rid,'occ_'+rid.slice(4),type,done?'ATTENDED':'CLOSED',month(created),created,done);
}
function quick(rid:string,itemId:string,label:string,createdMin:number,doneAfter:number){
 const created=ago(createdMin),done=new Date(Date.parse(created)+doneAfter*60000).toISOString();
 db.prepare('INSERT INTO quick_requests(id,restaurant_id,table_session_id,item_id,item_label,status,retention_month,created_at,completed_at) VALUES(?,?,?,?,?,?,?,?,?)')
  .run('qr_'+(++seq),rid,'occ_'+rid.slice(4),itemId,label,'ATTENDED',month(created),created,done);
}
// Restaurante A: 2 garçom (3 e 9 min), 1 conta (2 min), 1 conta antiga (40 dias, fora de qualquer período), pedidos rápidos, interesse e campanha.
request('rst_a','WAITER',60,3);request('rst_a','WAITER',120,9);request('rst_a','BILL',30,2);request('rst_a','BILL',40*1440,1);
quick('rst_a','agua','Água sem gás',50,4);quick('rst_a','agua','Água sem gás',3*1440,4);quick('rst_a','gelo','Gelo',70,1);
quick('rst_a','mp_prd_x','Interesse: Bolo de pote',80,2);quick('rst_a','cp_cmp_happyhour','Campanha: Chope em dobro',90,2);
// Restaurante B: um único chamado, para provar o isolamento.
request('rst_b','WAITER',10,1);

test('Indicadores: período só 1, 7 ou 30 dias (padrão 7) e contas auxiliares',()=>{
 assert.equal(parseIndicatorPeriod(null),7);assert.equal(parseIndicatorPeriod('30'),30);assert.equal(parseIndicatorPeriod('1'),1);
 for(const bad of ['0','2','365','abc','7.5'])assert.equal(parseIndicatorPeriod(bad),null,bad);
 // 15h UTC = 12h em São Paulo; chaves inválidas são ignoradas.
 const h=localHourHistogram([{hour:'2026-12-06T15',n:3},{hour:'2026-12-06T02',n:1},{hour:'quebrado',n:9}],'America/Sao_Paulo');
 assert.equal(h.length,24);assert.equal(h[12],3);assert.equal(h[23],1);assert.equal(h.reduce((a,b)=>a+b,0),4);
 assert.equal(roundMinutes(null),null);assert.equal(roundMinutes(4.66),4.7);assert.equal(percent(1,0),null);assert.equal(percent(2,3),67);
 assert.deepEqual(rankedLabels([{label:'B',n:2},{label:'A',n:2},{label:'C',n:5},{label:'',n:9}],2),[{label:'C',count:5},{label:'A',count:2}]);
});

test('Indicadores: chamados, tempos e horários do período, sem blocos de módulos desligados',async()=>{
 assert.equal((await call(I+'?days=2',portal('a'))).status,422);
 assert.equal((await call(I,'')).status,401);
 const r=await call(I,portal('a'));
 assert.equal(r.status,200);assert.equal(r.data.period,7);
 const c=r.data.calls;
 assert.deepEqual({total:c.total,waiter:c.waiter,bill:c.bill,quick:c.quick,attended:c.attended},{total:8,waiter:2,bill:1,quick:5,attended:8});
 assert.equal(c.averageMinutes,3.4);// (3+9+2+4+4+1+2+2)/8 = 3,375
 assert.equal(c.onTimePercent,88,'7 de 8 em até 5 minutos');
 assert.equal(c.byHour.reduce((a:number,b:number)=>a+b,0),8);
 assert.deepEqual(c.topQuick,[{label:'Água sem gás',count:2},{label:'Gelo',count:1}],'interesse e campanha ficam fora dos pedidos rápidos');
 assert.equal(r.data.menuInterest,null);assert.equal(r.data.campaigns,null);
 assert.equal(r.data.satisfaction,null);assert.equal(r.data.waitlist,null);assert.equal(r.data.club,null);
 const day=await call(I+'?days=1',portal('a'));
 assert.equal(day.data.calls.total,7,'o pedido de 3 dias atrás sai do período de 24 horas');
 const month30=await call(I+'?days=30',portal('a'));
 assert.equal(month30.data.calls.total,8,'a conta de 40 dias atrás nunca entra');
 const b=await call(I,portal('b'));
 assert.equal(b.data.calls.total,1,'restaurante B não vê nada do A');assert.deepEqual(b.data.calls.topQuick,[]);
});

test('Indicadores: cada bloco aparece com o módulo ligado, só com contagens',async()=>{
 db.prepare('INSERT INTO vertice_restaurant_modules(restaurant_id,menu_enabled,staff_enabled,loyalty_enabled,updated_at) VALUES(?,?,?,?,?)').run('rst_a',1,1,1,at);
 db.prepare('INSERT INTO restaurant_campaigns(restaurant_id,content_json,version,updated_at) VALUES(?,?,1,?)')
  .run('rst_a',JSON.stringify([{id:'cmp_happyhour',title:'Chope em dobro',text:'Das 17h às 19h.',enabled:true,interest:true,days:[0,1,2,3,4,5,6],start:'00:00',end:'23:59',tables:[]}]),at);
 db.prepare('INSERT INTO restaurant_satisfaction_settings(restaurant_id,enabled,updated_at) VALUES(?,1,?)').run('rst_a',at);
 db.prepare("INSERT INTO satisfaction_responses(id,restaurant_id,client_session_id,table_id,rating,tags_json,created_at) VALUES('sr_1','rst_a','cs_1','tbl_a',5,'[]',?),('sr_2','rst_a','cs_2','tbl_a',4,'[]',?)").run(ago(20),ago(25));
 db.prepare("INSERT INTO restaurant_waitlist_settings(restaurant_id,enabled,public_id,updated_at) VALUES('rst_a',1,'wl_publicoficticio0001',?)").run(at);
 const entry=(id:string,status:string,createdMin:number,calledAfter:number|null)=>db.prepare('INSERT INTO waitlist_entries(id,restaurant_id,token_digest,name,party_size,phone,status,created_at,called_at,finished_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
  .run(id,'rst_a',sha(id),'Pessoa Ficticia',2,'11999990000',status,ago(createdMin),calledAfter===null?null:new Date(Date.parse(ago(createdMin))+calledAfter*60000).toISOString(),status==='WAITING'?null:ago(1));
 entry('wle_um0001','SEATED',100,10);entry('wle_dois02','SEATED',80,20);entry('wle_tres03','LEFT',60,null);entry('wle_quat04','WAITING',5,null);
 db.prepare("INSERT INTO vertice_club_members(id,restaurant_id,name_cipher,phone_cipher,phone_lookup_digest,status,balance,seq,terms_version,joined_via,joined_at,last_activity_at) VALUES('vcm_um','rst_a','x','x','d1','ACTIVE',30,2,1,'STAFF',?,?),('vcm_velho','rst_a','x','x','d2','ACTIVE',0,0,1,'STAFF',?,?)").run(ago(500),ago(400),ago(60*1440),ago(60*1440));
 const ledger=db.prepare('INSERT INTO vertice_club_ledger(id,restaurant_id,member_id,seq,kind,points,delta,balance_after,earn_basis,amount_cents,expires_at,reward_id,reward_name,actor_type,operation_id,occurred_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
 ledger.run('vcl_1','rst_a','vcm_um',1,'EARN',50,50,50,'AMOUNT',5000,later,null,null,'STAFF','op-earn-0000000001',ago(450));
 ledger.run('vcl_2','rst_a','vcm_um',2,'REDEEM',20,-20,30,null,null,null,'vcr_x','Sobremesa','STAFF','op-redeem-00000001',ago(400));
 const r=await call(I,portal('a'));
 assert.equal(r.status,200);
 assert.deepEqual(r.data.menuInterest,[{label:'Interesse: Bolo de pote',count:1}]);
 assert.deepEqual(r.data.campaigns,[{label:'Campanha: Chope em dobro',count:1}]);
 assert.deepEqual(r.data.satisfaction,{count:2,average:4.5,distribution:[0,0,0,1,1]});
 assert.deepEqual(r.data.waitlist,{hours:48,joined:4,seated:2,gaveUp:1,averageWaitMinutes:15});
 assert.deepEqual(r.data.club,{members:2,newMembers:1,pointsEarned:50,redemptions:1});
 assert.equal((await call(I+'?days=1',portal('a'))).data.waitlist.hours,24);
 const text=JSON.stringify(r.data);
 for(const secret of ['Pessoa Ficticia','11999990000','tbl_a','vcm_um'])assert.ok(!text.includes(secret),'sem dado pessoal: '+secret);
 const b=await call(I,portal('b'));
 assert.equal(b.data.satisfaction,null);assert.equal(b.data.waitlist,null);assert.equal(b.data.club,null,'módulos são por restaurante');
});

test('Campanhas: o painel conta o interesse do mês (regressão do ESCAPE vazio no SQLite)',async()=>{
 const r=await call('/api/v1/restaurant/campaigns',portal('a'));
 assert.equal(r.status,200,JSON.stringify(r.data));
 assert.deepEqual(r.data.interestThisMonth,{cmp_happyhour:1});
});
