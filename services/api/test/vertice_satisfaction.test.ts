/** Pesquisa de satisfação (E7, 06/12/2026). Worker real sobre SQLite descartável, sem Cloudflare. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {build} from 'esbuild';
import {normalizeSatisfaction,summarizeSatisfaction} from '../src/satisfaction.ts';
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
async function call(path:string,cookie:string,body?:unknown,method?:string){
 const headers:Record<string,string>={cookie,'cf-connecting-ip':'198.51.100.'+(++ipSeq%200)};
 if(body!==undefined){headers.origin=origin;headers['content-type']='application/json';headers['idempotency-key']='idem-'+String(ipSeq).padStart(4,'0')+'-'+'z'.repeat(16);}
 const res=await worker.fetch(new Request(origin+path,{method:method??(body===undefined?'GET':'POST'),headers,body:body===undefined?undefined:JSON.stringify(body)}),env,ctx);
 const value=await res.text();return {status:res.status,data:value?JSON.parse(value):null};
}
const guest=(t:string,g='1')=>'tooru_client=guest-token-'+t+g;
const portal=(t:string)=>'tooru_rest=portal-token-'+t;
const S=(t:string)=>'/api/v1/public/tags/'+tag(t)+'/satisfaction',REQ=(t:string)=>'/api/v1/public/tags/'+tag(t)+'/requests',R='/api/v1/restaurant/satisfaction';
const count=(sql:string,...a:any[])=>Number((db.prepare(sql).get(...a) as any).n);

test('Satisfação: nota de 1 a 5, até 3 marcadores da lista, sem repetir',()=>{
 assert.deepEqual(normalizeSatisfaction({rating:5,tags:['COMIDA','AMBIENTE']}),{rating:5,tags:['COMIDA','AMBIENTE']});
 assert.deepEqual(normalizeSatisfaction({rating:3}),{rating:3,tags:[]});
 for(const bad of [{rating:0},{rating:6},{rating:4.5},{rating:'5'},{rating:5,tags:['X']},{rating:5,tags:['COMIDA','COMIDA']},{rating:5,tags:['COMIDA','AMBIENTE','TEMPO','PRECO']},{rating:5,tags:'COMIDA'}])
  assert.equal(normalizeSatisfaction(bad as any),null,JSON.stringify(bad));
 const s=summarizeSatisfaction([{rating:5,tags_json:'["COMIDA"]'},{rating:4,tags_json:'["COMIDA","AMBIENTE"]'},{rating:2,tags_json:'["TEMPO"]'},{rating:9,tags_json:'[]'},{rating:3,tags_json:'quebrado'}]);
 assert.deepEqual(s,{count:4,average:3.5,distribution:[0,1,1,1,1],liked:{COMIDA:2,AMBIENTE:1},improve:{TEMPO:1}});
});
test('Satisfação: desligada por padrão; só quem pediu a conta responde, uma vez por celular',async()=>{
 assert.equal((await call(S('a'),guest('a'),{rating:5})).status,409,'desligada');
 let r=await call(R,portal('a'));assert.equal(r.status,200);assert.equal(r.data.enabled,false);
 assert.equal((await call(R,portal('a'),{enabled:'sim'},'PUT')).status,422);
 r=await call(R,portal('a'),{enabled:true},'PUT');assert.deepEqual(r.data,{enabled:true});
 assert.equal(count("SELECT COUNT(*) n FROM audit_logs WHERE action='SATISFACTION_UPDATED' AND restaurant_id='rst_a'"),1);
 assert.equal((await call(S('a'),guest('a'),{rating:5})).status,409,'sem pedir a conta');
 assert.equal((await call(REQ('a'),guest('a'))).data.survey,null,'sem conta, sem pesquisa');
 assert.equal((await call(REQ('a'),guest('a'),{type:'BILL'})).status,201);
 assert.deepEqual((await call(REQ('a'),guest('a'))).data.survey,{answered:false});
 assert.equal((await call(S('a'),guest('a'),{rating:7})).status,422);
 r=await call(S('a'),guest('a'),{rating:2,tags:['TEMPO']});assert.equal(r.status,201);
 r=await call(S('a'),guest('a'),{rating:5});assert.equal(r.status,200);assert.equal(r.data.replayed,true,'segunda resposta não sobrescreve');
 assert.deepEqual((await call(REQ('a'),guest('a'))).data.survey,{answered:true});
 // Outro celular da mesma mesa entra na mesma conta (participante) e também pode responder.
 assert.equal((await call(REQ('a'),guest('a','2'),{type:'BILL'})).status,200);
 assert.equal((await call(S('a'),guest('a','2'),{rating:5,tags:['COMIDA','ATENDIMENTO']})).status,201);
 const rows=db.prepare("SELECT rating,tags_json,table_id FROM satisfaction_responses WHERE restaurant_id='rst_a' ORDER BY rating").all() as any[];
 assert.deepEqual(rows.map(x=>[x.rating,x.tags_json,x.table_id]),[[2,'["TEMPO"]','tbl_a'],[5,'["COMIDA","ATENDIMENTO"]','tbl_a']]);
 assert.throws(()=>db.prepare("UPDATE satisfaction_responses SET rating=5").run(),/SATISFACTION_IMMUTABLE/);
 r=await call(R,portal('a'));
 assert.deepEqual(r.data.summary,{count:2,average:3.5,distribution:[0,1,0,0,1],liked:{COMIDA:1,ATENDIMENTO:1},improve:{TEMPO:1}});
});
test('Satisfação: cada restaurante só vê e liga a própria pesquisa',async()=>{
 const b=(await call(R,portal('b'))).data;
 assert.equal(b.enabled,false);assert.equal(b.summary.count,0);
 assert.equal((await call(REQ('b'),guest('b'),{type:'BILL'})).status,201);
 assert.equal((await call(S('b'),guest('b'),{rating:5})).status,409,'restaurante B não ligou');
 assert.equal((await call(S('b'),guest('a'),{rating:5})).status>=400,true,'celular de A na tag de B');
 assert.equal((await call(R,'',undefined)).status,401);
});
test('Telas: estrelas no agradecimento da conta e aba Satisfação no painel; Google independente da nota',()=>{
 const web=(f:string)=>readFileSync(new URL('apps/web/src/'+f,root),'utf8');
 const thanks=web('cliente/BillThankYou.tsx');
 assert.match(thanks,/\{survey&&onSurvey&&<SatisfactionSurvey/);
 assert.match(thanks,/\{reviewUrl&&<div className="client-farewell-review">/,'o link do Google não depende da nota');
 assert.doesNotMatch(web('cliente/SatisfactionSurvey.tsx'),/reviewUrl|href=/,'a pesquisa nunca decide quem vê o Google');
 assert.match(web('restaurante/Restaurante.tsx'),/\['satisfaction','Satisfação',Star\]/);
 assert.match(web('restaurante/SatisfactionPanel.tsx'),/continua aparecendo para todos, qualquer que seja a nota/);
});
