/** Cardápio com interesse e campanhas (E6, 06/12/2026). Worker real sobre SQLite descartável, sem Cloudflare. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {build} from 'esbuild';
import {activeCampaigns,interestLabel,isCampaignActive,normalizeCampaigns} from '../src/campaigns.ts';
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
const catalog=[{id:'qi_drink',label:'Pedir mais uma bebida',enabled:true,featured:true,options:['Repetir a mesma bebida','Cerveja','Refrigerante']},
 {id:'qi_water',label:'Água',enabled:true}];
db.prepare('INSERT INTO restaurant_quick_catalog(restaurant_id,content_json,version,updated_at) VALUES(?,?,1,?)').run('rst_a',JSON.stringify(catalog),at);
// Cardápio interno ligado só no restaurante A, com um produto disponível e um esgotado.
const PROD='vmp_0123456789abcdef0123',SOLD='vmp_fedcba9876543210fedc';
db.prepare('INSERT INTO vertice_restaurant_modules(restaurant_id,menu_enabled,updated_at) VALUES(?,1,?)').run('rst_a',at);
db.prepare('INSERT INTO vertice_menu_categories(id,restaurant_id,name,created_at,updated_at) VALUES(?,?,?,?,?)').run('vmc_0123456789abcdef','rst_a','Lanches',at,at);
db.prepare('INSERT INTO vertice_menu_products(id,restaurant_id,category_id,name,price_cents,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').run(PROD,'rst_a','vmc_0123456789abcdef','Burger da casa',3900,at,at);
db.prepare("INSERT INTO vertice_menu_products(id,restaurant_id,category_id,name,price_cents,availability,created_at,updated_at) VALUES(?,?,?,?,?,'SOLD_OUT',?,?)").run(SOLD,'rst_a','vmc_0123456789abcdef','Torta',1500,at,at);
// Campanhas: uma sempre ativa na mesa 01, uma desligada, uma só para a mesa 99.
const ALL=[0,1,2,3,4,5,6];
const campaigns=[
 {id:'cmp_happyhour01',enabled:true,title:'Happy hour: chope em dobro',text:'Peça ao garçom.',days:ALL,start:'00:00',end:'23:59',tables:[],interest:true},
 {id:'cmp_desligada01',enabled:false,title:'Campanha desligada',text:'',days:ALL,start:'00:00',end:'23:59',tables:[],interest:true},
 {id:'cmp_varanda0001',enabled:true,title:'Só na varanda',text:'',days:ALL,start:'00:00',end:'23:59',tables:['99'],interest:true}
];
db.prepare('INSERT INTO restaurant_campaigns(restaurant_id,content_json,version,updated_at) VALUES(?,?,1,?)').run('rst_a',JSON.stringify(campaigns),at);
let ipSeq=0;
async function call(path:string,cookie:string,body?:unknown){
 const headers:Record<string,string>={cookie,'cf-connecting-ip':'198.51.100.'+(++ipSeq%200)};
 if(body!==undefined){headers.origin=origin;headers['content-type']='application/json';headers['idempotency-key']='idem-'+String(ipSeq).padStart(4,'0')+'-'+'z'.repeat(16);}
 const res=await worker.fetch(new Request(origin+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body)}),env,ctx);
 const value=await res.text();return {status:res.status,data:value?JSON.parse(value):null};
}
const guest=(t:string,g='1')=>'tooru_client=guest-token-'+t+g;
const Q=(t:string)=>'/api/v1/public/tags/'+tag(t)+'/quick-requests';


test('Campanhas: validação, dias, horário no fuso do restaurante e mesas',()=>{
 const base={id:'cmp_teste00001',enabled:true,title:'Almoço executivo',text:'',days:[1,2,3,4,5],start:'11:00',end:'15:00',tables:[],interest:true};
 assert.deepEqual(normalizeCampaigns([base]),[base]);
 for(const bad of [{title:'x'},{days:[]},{days:[7]},{start:'15:00',end:'11:00'},{start:'25:00'},{photoUrl:'http://sem-https.example/a.png'},{text:'<b>oi</b>'},{id:'qualquer'}])
  assert.equal(normalizeCampaigns([{...base,...bad}]),null,JSON.stringify(bad));
 assert.equal(normalizeCampaigns(Array.from({length:7},(_,i)=>({...base,id:'cmp_teste0000'+i}))),null,'no máximo 6');
 // Segunda, 12:30 em São Paulo = 15:30 UTC.
 const monday=new Date('2026-12-07T15:30:00.000Z'),sunday=new Date('2026-12-06T15:30:00.000Z');
 assert.equal(isCampaignActive(base,monday,'America/Sao_Paulo','01'),true);
 assert.equal(isCampaignActive(base,sunday,'America/Sao_Paulo','01'),false,'domingo fora');
 assert.equal(isCampaignActive(base,new Date('2026-12-07T18:01:00.000Z'),'America/Sao_Paulo','01'),false,'15:01 já terminou (o minuto final conta)');
 assert.equal(isCampaignActive({...base,tables:['Varanda']},monday,'America/Sao_Paulo','varanda'),true,'mesa sem diferenciar maiúsculas');
 assert.equal(isCampaignActive({...base,tables:['Varanda']},monday,'America/Sao_Paulo','01'),false);
 assert.equal(activeCampaigns(Array.from({length:5},(_,i)=>({...base,id:'cmp_ativa0000'+i})),monday,'America/Sao_Paulo','01').length,3,'no máximo 3 por vez');
 assert.equal(interestLabel('Campanha','Happy hour'),'Campanha: Happy hour');
 assert.equal(interestLabel('Interesse','Um nome de produto muito comprido para caber'),'Um nome de produto muito comprido para cab');
});
test('Página do cliente: só campanhas ativas para esta mesa; outro restaurante não vê nada',async()=>{
 const a=(await call('/api/v1/public/tags/'+tag('a'),guest('a'))).data;
 assert.deepEqual(a.campaigns,[{id:'cmp_happyhour01',title:'Happy hour: chope em dobro',text:'Peça ao garçom.',interest:true}]);
 const b=(await call('/api/v1/public/tags/'+tag('b'),guest('b'))).data;
 assert.deepEqual(b.campaigns,[]);
});
test('"Quero aproveitar" e "Tenho interesse" viram chamados com rótulo claro; inativo ou de outro restaurante é recusado',async()=>{
 let r=await call(Q('a'),guest('a'),{itemId:'cp_cmp_happyhour01'});
 assert.equal(r.status,201);assert.equal(r.data.itemId,'cp_cmp_happyhour01');
 r=await call(Q('a'),guest('a','2'),{itemId:'cp_cmp_happyhour01'});
 assert.equal(r.status,200);assert.equal(r.data.sharedOperationalRequest,true,'mesma mesa, mesmo chamado');
 assert.equal((await call(Q('a'),guest('a'),{itemId:'cp_cmp_desligada01'})).status,409);
 assert.equal((await call(Q('a'),guest('a'),{itemId:'cp_cmp_varanda0001'})).status,409,'campanha de outra mesa');
 assert.equal((await call(Q('a'),guest('a'),{itemId:'cp_cmp_happyhour01',option:'x'})).status,422);
 r=await call(Q('a'),guest('a'),{itemId:'mp_'+PROD});assert.equal(r.status,201);
 assert.equal((await call(Q('a'),guest('a'),{itemId:'mp_'+SOLD})).status,409,'esgotado');
 assert.equal((await call(Q('b'),guest('b'),{itemId:'mp_'+PROD})).status,409,'produto de outro restaurante');
 assert.equal((await call(Q('b'),guest('b'),{itemId:'cp_cmp_happyhour01'})).status,409,'campanha de outro restaurante');
 assert.equal((await call(Q('a'),guest('a'),{itemId:'mp_qualquer'})).status,422);
 const rows=db.prepare("SELECT item_id,item_label FROM quick_requests WHERE restaurant_id='rst_a' ORDER BY item_id").all() as any[];
 assert.deepEqual(rows.map(x=>[x.item_id,x.item_label]),[['cp_cmp_happyhour01','Campanha: Happy hour: chope em dobro'],['mp_'+PROD,'Interesse: Burger da casa']]);
 assert.equal(Number((db.prepare("SELECT COUNT(*) n FROM quick_requests WHERE restaurant_id='rst_b'").get() as any).n),0);
});
test('Telas: campanhas preservadas e cardápio sem fallback de interesse para chamados',()=>{
 const web=(f:string)=>readFileSync(new URL('apps/web/src/'+f,root),'utf8');
 assert.match(web('restaurante/Restaurante.tsx'),/\['campaigns','Campanhas',Megaphone\]/);
 assert.match(web('restaurante/CampaignsEditor.tsx'),/Mostrar botão “Quero aproveitar”/);
 assert.match(web('cliente/Cliente.tsx'),/<ClientCampaigns campaigns=\{restaurant\.campaigns\}/);
 assert.match(web('cliente/ClientCampaigns.tsx'),/'Quero aproveitar'/);
 assert.doesNotMatch(web('cliente/VerticePublicMenu.tsx'),/interestButton|onRequest\(id\)|Tenho interesse/);
 assert.match(web('cliente/VerticePublicMenu.tsx'),/Revisar pedido/);
 assert.match(web('cliente/VerticePublicMenu.tsx'),/Confirmar pedido/);
});

test('Cardápio com NFC ativo bloqueia interesse de cliente legado sem criar chamado nem pedido; rápidos e campanhas continuam disponíveis',async()=>{
 db.exec("UPDATE vertice_restaurant_modules SET orders_enabled=1,staff_enabled=1,kds_enabled=1 WHERE restaurant_id='rst_a'");
 db.prepare("INSERT INTO vertice_order_settings(restaurant_id,order_mode,nfc_needs_approval,updated_at) VALUES('rst_a','BOTH',1,?)").run(at);
 const n=Number((db.prepare("SELECT COUNT(*) n FROM quick_requests").get() as any).n);
 assert.equal((await call(Q('a'),guest('a'),{itemId:'mp_'+PROD})).status,409);
 assert.equal(Number((db.prepare("SELECT COUNT(*) n FROM quick_requests").get() as any).n),n);
 assert.equal(Number((db.prepare("SELECT COUNT(*) n FROM vertice_order_items").get() as any).n),0);
 assert.equal((await call(Q('a'),guest('a'),{itemId:'qi_water'})).status,201);
 assert.equal((await call(Q('a'),guest('a'),{itemId:'cp_cmp_happyhour01'})).status,200);
});
