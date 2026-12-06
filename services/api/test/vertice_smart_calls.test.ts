/** Chamados inteligentes (E5, 06/12/2026): setor, prazo e urgência por item. Worker real sobre SQLite descartável. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {build} from 'esbuild';
import {callRouting,normalizeQuickCatalog} from '../src/quickCatalog.ts';
import {isLate,lateMinutes,routingFromPayload,routingOf,sortCalls} from '../../../apps/web/src/shared/calls.ts';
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
const catalog=[{id:'qi_drink',label:'Pedir mais uma bebida',enabled:true,featured:true,options:['Cerveja','Refrigerante'],sector:'BAR',slaMinutes:3,urgent:true},
 {id:'qi_water',label:'Água',enabled:true}];
db.prepare('INSERT INTO restaurant_quick_catalog(restaurant_id,content_json,version,updated_at) VALUES(?,?,1,?)').run('rst_a',JSON.stringify(catalog),at);
let ipSeq=0;
async function call(path:string,cookie:string,body?:unknown){
 const headers:Record<string,string>={cookie,'cf-connecting-ip':'198.51.100.'+(++ipSeq%200)};
 if(body!==undefined){headers.origin=origin;headers['content-type']='application/json';headers['idempotency-key']='idem-'+String(ipSeq).padStart(4,'0')+'-'+'z'.repeat(16);}
 const res=await worker.fetch(new Request(origin+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body)}),env,ctx);
 const value=await res.text();return {status:res.status,data:value?JSON.parse(value):null};
}
const guest=(t:string,g='1')=>'tooru_client=guest-token-'+t+g;
const Q=(t:string)=>'/api/v1/public/tags/'+tag(t)+'/quick-requests';


test('Catálogo aceita setor, prazo de 1 a 60 min e urgente; guarda só o que foge do padrão',()=>{
 const base={id:'qi_x01',label:'Gelo',enabled:true};
 assert.deepEqual(normalizeQuickCatalog([{...base,sector:'SALAO',slaMinutes:5,urgent:false}]),[base]);
 assert.deepEqual(normalizeQuickCatalog([{...base,sector:'COZINHA',slaMinutes:12,urgent:true}]),[{...base,sector:'COZINHA',slaMinutes:12,urgent:true}]);
 for(const bad of [{sector:'GARAGEM'},{slaMinutes:0},{slaMinutes:61},{slaMinutes:2.5},{slaMinutes:'5'},{urgent:'sim'}])
  assert.equal(normalizeQuickCatalog([{...base,...bad}]),null,JSON.stringify(bad));
});
test('Roteamento: opção usa o item de origem; conta vai ao Caixa; item apagado cai no padrão',()=>{
 const items=normalizeQuickCatalog(catalog)!;
 assert.deepEqual(callRouting(items,'QUICK','qi_drink.o2'),{sector:'BAR',slaMinutes:3,urgent:true});
 assert.deepEqual(callRouting(items,'QUICK','qi_water'),{sector:'SALAO',slaMinutes:5,urgent:false});
 assert.deepEqual(callRouting(items,'QUICK','qi_apagado'),{sector:'SALAO',slaMinutes:5,urgent:false});
 assert.deepEqual(callRouting(items,'BILL',null),{sector:'CAIXA',slaMinutes:5,urgent:false});
 assert.deepEqual(callRouting(items,'WAITER',null),{sector:'SALAO',slaMinutes:5,urgent:false});
});
test('Fila: atrasados primeiro, depois urgentes, depois conta, garçom e rápidos por ordem de chegada',()=>{
 const t0=Date.parse('2026-12-06T12:00:00.000Z'),ago=(m:number)=>new Date(t0-m*60000).toISOString();
 const calls=[
  {id:'bill',type:'BILL',createdAt:ago(1)},
  {id:'waiter',type:'WAITER',createdAt:ago(2)},
  {id:'urgent',type:'QUICK',createdAt:ago(1),sector:'BAR' as const,slaMinutes:3,urgent:true},
  {id:'late',type:'QUICK',createdAt:ago(9),sector:'COZINHA' as const,slaMinutes:5,urgent:false},
  {id:'quick',type:'QUICK',createdAt:ago(0)}
 ];
 assert.deepEqual(sortCalls(calls,t0).map(c=>c.id),['late','urgent','bill','waiter','quick']);
 assert.equal(isLate(calls[3],t0),true);assert.equal(lateMinutes(calls[3],t0),4);
 assert.equal(isLate(calls[2],t0),false);
 assert.equal(routingOf({type:'BILL',createdAt:ago(0)}).sector,'CAIXA');
 // Tempo real: só aceita valores válidos.
 assert.deepEqual(routingFromPayload('QUICK',{sector:'BAR',slaMinutes:3,urgent:true}),{sector:'BAR',slaMinutes:3,urgent:true});
 assert.deepEqual(routingFromPayload('QUICK',{sector:'X',slaMinutes:999,urgent:'1'}),{});
});
test('Chamado do botão de bebida chega à equipe com setor Bar, prazo 3 min e urgente',async()=>{
 const r=await call(Q('a'),guest('a'),{itemId:'qi_drink',option:'Cerveja'});
 assert.equal(r.status,201);
 const ev=db.prepare("SELECT payload FROM event_outbox WHERE restaurant_id='rst_a' AND event_type='request.created' ORDER BY created_at DESC LIMIT 1").get() as any;
 const payload=JSON.parse(ev.payload).payload??JSON.parse(ev.payload);
 assert.equal(payload.itemId,'qi_drink.o1');
 assert.deepEqual([payload.sector,payload.slaMinutes,payload.urgent],['BAR',3,true]);
});
test('Telas: filtro por setor no /equipe, marcação de atraso no painel e campos no editor',()=>{
 const web=(f:string)=>readFileSync(new URL('apps/web/src/'+f,root),'utf8');
 const floor=web('restaurante/StaffFloor.tsx'),panel=web('restaurante/Restaurante.tsx'),editor=web('restaurante/QuickCatalogEditor.tsx');
 assert.match(floor,/aria-label="Filtrar chamados por setor"/);
 assert.match(floor,/sortCalls\(/);assert.match(floor,/localStorage\.setItem\(SECTOR_KEY/);
 assert.match(panel,/sortCalls\(data\.pendingRequests/);assert.match(panel,/restaurant-call-late/);
 assert.match(editor,/Setor que atende/);assert.match(editor,/Prazo \(minutos\)/);assert.match(editor,/<span>Urgente<\/span>/);
});
