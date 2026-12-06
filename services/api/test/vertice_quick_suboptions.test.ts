/** Subgrupos dentro das opções do botão próprio (06/12/2026). Worker real sobre SQLite descartável, sem Cloudflare. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {build} from 'esbuild';
import {callRouting,normalizeQuickCatalog,publicQuickItems,quickRequestTarget} from '../src/quickCatalog.ts';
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
let ipSeq=0;
async function call(path:string,cookie:string,body?:unknown){
 const headers:Record<string,string>={cookie,'cf-connecting-ip':'198.51.100.'+(++ipSeq%200)};
 if(body!==undefined){headers.origin=origin;headers['content-type']='application/json';headers['idempotency-key']='idem-'+String(ipSeq).padStart(4,'0')+'-'+'s'.repeat(16);}
 const res=await worker.fetch(new Request(origin+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body)}),env,ctx);
 const value=await res.text();return {status:res.status,data:value?JSON.parse(value):null};
}
const guest=(t:string,g='1')=>'tooru_client=guest-token-'+t+g;
const Q=(t:string)=>'/api/v1/public/tags/'+tag(t)+'/quick-requests';

test('Subgrupos: um por opção, na mesma ordem; vazio vira "sem subgrupo"',()=>{
 const base={id:'qi_drink',label:'Pedir mais uma bebida',enabled:true,featured:true,options:['Cerveja','Suco']};
 assert.deepEqual(normalizeQuickCatalog([{...base,suboptions:[[' Heineken ','Brahma'],[]]}])![0].suboptions,[['Heineken','Brahma'],[]]);
 assert.equal(normalizeQuickCatalog([{...base,suboptions:[[],[]]}])![0].suboptions,undefined,'tudo vazio não é guardado');
 for(const bad of [[['Heineken']],[['H'],[]],[['Heineken','heineken'],[]],[Array.from({length:11},(_,i)=>'Marca '+i),[]],[['<b>x</b>'],[]],'Heineken'])
  assert.equal(normalizeQuickCatalog([{...base,suboptions:bad}]),null,JSON.stringify(bad));
 const item=normalizeQuickCatalog([{...base,suboptions:[['Heineken','Stella Artois Puro Malte 600'],[]]}])![0];
 assert.deepEqual(publicQuickItems([item])[0],{id:'qi_drink',label:'Pedir mais uma bebida',featured:true,options:['Cerveja','Suco'],suboptions:[['Heineken','Stella Artois Puro Malte 600'],[]]});
 assert.equal(quickRequestTarget(item,'Cerveja'),null,'opção com subgrupo exige o item');
 assert.deepEqual(quickRequestTarget(item,'cerveja','heineken'),{itemId:'qi_drink.o1.s1',label:'Cerveja: Heineken',option:'Cerveja',optionIndex:0,sub:'Heineken'});
 assert.equal(quickRequestTarget(item,'Cerveja','Stella Artois Puro Malte 600')!.label,'Cerveja: Stella Artois Puro Malte 600');
 assert.equal(quickRequestTarget(item,'Cerveja','Corona'),null);
 assert.equal(quickRequestTarget(item,'Suco','Laranja'),null,'opção sem subgrupo não aceita item');
 assert.deepEqual(quickRequestTarget(item,'Suco'),{itemId:'qi_drink.o2',label:'Pedir mais uma bebida: Suco',option:'Suco',optionIndex:1,sub:null});
 assert.deepEqual(callRouting([{...item,sector:'BAR'}],'QUICK','qi_drink.o1.s2'),{sector:'BAR',slaMinutes:5,urgent:false},'setor do item de origem');
});
test('Subgrupos: NFC recebe a lista e a equipe recebe "Opção: item"; sem item ou item inexistente é recusado',async()=>{
 const tagData=(await call('/api/v1/public/tags/'+tag('a'),guest('a'))).data;
 assert.deepEqual(tagData.quickItems.find((i:any)=>i.id==='qi_drink').suboptions,[[],['Heineken','Brahma','Stella Artois'],['Coca-Cola','Guaraná']]);
 assert.equal((await call(Q('a'),guest('a'),{itemId:'qi_drink',option:'Cerveja'})).status,409);
 assert.equal((await call(Q('a'),guest('a'),{itemId:'qi_drink',option:'Cerveja',sub:'Corona'})).status,409);
 assert.equal((await call(Q('a'),guest('a'),{itemId:'qi_drink',sub:'Brahma'})).status,422,'item sem opção');
 assert.equal((await call(Q('a'),guest('a'),{itemId:'qi_water',option:'x',sub:'y'})).status,409);
 let r=await call(Q('a'),guest('a'),{itemId:'qi_drink',option:'Cerveja',sub:'Brahma'});assert.equal(r.status,201);assert.equal(r.data.itemId,'qi_drink.o2.s2');
 r=await call(Q('a'),guest('a','2'),{itemId:'qi_drink',option:'Cerveja',sub:'Brahma'});assert.equal(r.data.sharedOperationalRequest,true,'mesma mesa, mesmo item: agrupa');
 r=await call(Q('a'),guest('a'),{itemId:'qi_drink',option:'Cerveja',sub:'Heineken'});assert.equal(r.status,201,'outro item é outro chamado');
 r=await call(Q('a'),guest('a'),{itemId:'qi_drink',option:'Repetir a mesma bebida'});assert.equal(r.status,201,'opção sem subgrupo continua igual');
 const rows=db.prepare("SELECT item_id,item_label FROM quick_requests WHERE restaurant_id='rst_a' ORDER BY item_id").all() as any[];
 assert.deepEqual(rows.map(x=>[x.item_id,x.item_label]),[['qi_drink.o1','Repetir a mesma bebida'],['qi_drink.o2.s1','Cerveja: Heineken'],['qi_drink.o2.s2','Cerveja: Brahma']]);
});
test('Subgrupos: item removido do catálogo no meio do caminho não grava chamado',async()=>{
 db.prepare("UPDATE restaurant_quick_catalog SET content_json=? WHERE restaurant_id='rst_a'").run(JSON.stringify(catalog.map(i=>i.id==='qi_drink'?{...i,suboptions:[[],['Heineken'],['Coca-Cola','Guaraná']]}:i)));
 assert.equal((await call(Q('a'),guest('a'),{itemId:'qi_drink',option:'Cerveja',sub:'Stella Artois'})).status,409);
});
test('Telas: NFC abre a lista do subgrupo e o painel edita os itens de cada opção',()=>{
 const web=(f:string)=>readFileSync(new URL('apps/web/src/'+f,root),'utf8');
 const page=web('cliente/Cliente.tsx');
 assert.match(page,/kicker="ESCOLHA O ITEM"/);
 assert.match(page,/if\(subs\(i\)\.length\)setSubFor\(i\);else void requestQuick\(item\.id,opts\[i\]\);/);
 assert.match(web('restaurante/QuickCatalogEditor.tsx'),/Subgrupos \(opcional\): itens dentro de cada opção/);
});
