/** Fila de espera (E7, 06/12/2026). Worker real sobre SQLite descartável, sem Cloudflare. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {build} from 'esbuild';
import {normalizeWaitlistJoin,waitlistWhatsapp} from '../src/waitlist.ts';
import {qrMatrix,qrSvgPath} from '../../../apps/web/src/shared/qr.ts';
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
 const headers:Record<string,string>={cookie,'cf-connecting-ip':'203.0.113.'+(++ipSeq%200)};
 if(body!==undefined){headers.origin=origin;headers['content-type']='application/json';}
 const res=await worker.fetch(new Request(origin+path,{method:method??(body===undefined?'GET':'POST'),headers,body:body===undefined?undefined:JSON.stringify(body)}),env,ctx);
 const value=await res.text();return {status:res.status,data:value?JSON.parse(value):null,cookie:res.headers.get('set-cookie')};
}
const portal=(t:string)=>'tooru_rest=portal-token-'+t;
const R='/api/v1/restaurant/waitlist';
const fila=(set:string|null)=>{const m=/tooru_fila=([^;]*)/.exec(set??'');assert.ok(m&&m[1],'cookie da entrada');return 'tooru_fila='+m![1];};

test('Fila: nome, pessoas e telefone opcional validados; link do WhatsApp para a equipe',()=>{
 assert.deepEqual(normalizeWaitlistJoin({name:'  Ana   Souza ',partySize:4}),{name:'Ana Souza',partySize:4,phone:null});
 assert.deepEqual(normalizeWaitlistJoin({name:'Bia',partySize:2,phone:'(11) 98888-7777'}),{name:'Bia',partySize:2,phone:'11988887777'});
 for(const bad of [{name:'A',partySize:2},{name:'x'.repeat(41),partySize:2},{name:'<b>Ana</b>',partySize:2},{name:'Ana',partySize:0},{name:'Ana',partySize:31},{name:'Ana',partySize:2.5},{name:'Ana',partySize:2,phone:'123'},{name:'Ana',partySize:2,phone:11988887777}])
  assert.equal(normalizeWaitlistJoin(bad as any),null,JSON.stringify(bad));
 assert.equal(waitlistWhatsapp(null,'X'),null);
 assert.match(waitlistWhatsapp('11988887777','Restaurante a')!,/^https:\/\/wa\.me\/5511988887777\?text=Ol%C3%A1/);
});
test('Fila: QR Code próprio com tamanho, padrões de posição e margem corretos',()=>{
 const link='https://restaurante.toorusolucoes.com.br/fila/wl_0123456789abcdef0123456789abcdef0123';
 const m=qrMatrix(link);
 assert.equal(m.length,37,'versão 5 (37 módulos) para um link de ~80 caracteres');
 assert.equal(qrMatrix('A').length,21,'versão 1');
 const finder=(x:number,y:number)=>[0,1,2,3,4,5,6].every(i=>m[y][x+i]&&m[y+6][x+i]&&m[y+i][x]&&m[y+i][x+6])&&m[y+3][x+3]&&!m[y+1][x+1];
 assert.ok(finder(0,0)&&finder(30,0)&&finder(0,30),'três quadrados de posição');
 assert.ok(m.every((row,y)=>y<8||y>28||row[6]===(y%2===0)),'linha de sincronismo');
 assert.deepEqual(qrMatrix(link),m,'determinístico');
 assert.equal(qrSvgPath(m).size,45,'margem de 4 módulos');
 assert.throws(()=>qrMatrix('x'.repeat(200)),/QR_TOO_LONG/);
});
test('Fila: fechada por padrão; restaurante abre e ganha link próprio',async()=>{
 let r=await call(R,portal('a'));assert.equal(r.status,200);assert.deepEqual({...r.data,entries:r.data.entries.length},{enabled:false,publicId:null,seatedRecently:0,entries:0});
 assert.equal((await call(R,portal('a'),{enabled:'sim'},'PUT')).status,422);
 r=await call(R,portal('a'),{enabled:true},'PUT');assert.equal(r.data.enabled,true);assert.match(r.data.publicId,/^wl_[0-9a-f-]{36}$/);
 const first=r.data.publicId;
 r=await call(R,portal('a'),{enabled:false},'PUT');assert.equal(r.data.publicId,first,'o link não muda ao fechar e reabrir');
 await call(R,portal('a'),{enabled:true},'PUT');
 assert.equal(Number((db.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action='WAITLIST_UPDATED'").get() as any).n),3);
 assert.equal((await call('/api/v1/public/queue/wl_00000000-0000-0000-0000-000000000000','')).status,404);
});
test('Fila: cliente entra, vê a posição, é chamado e sai; outro restaurante não enxerga',async()=>{
 const id=(await call(R,portal('a'))).data.publicId as string,Q='/api/v1/public/queue/'+id;
 let r=await call(Q,'');assert.deepEqual(r.data,{restaurant:'Restaurante a',logoUrl:null,primaryColor:'#8B0F14',accentColor:'#F4EDE4',enabled:true,waiting:0,averageWaitMinutes:null,mine:null});
 assert.equal((await call(Q,'',{name:'A',partySize:2})).status,422);
 r=await call(Q,'',{name:'Ana',partySize:4,phone:'(11) 98888-7777'});assert.equal(r.status,201);
 assert.deepEqual(r.data.mine,{status:'WAITING',name:'Ana',partySize:4,position:1,calledAt:null});
 const ana=fila(r.cookie);
 assert.match(r.cookie!,/HttpOnly/);
 r=await call(Q,ana,{name:'Ana de novo',partySize:2});assert.equal(r.data.replayed,true,'mesmo celular não entra duas vezes');
 r=await call(Q,'',{name:'Bruno',partySize:2});const bruno=fila(r.cookie);assert.equal(r.data.mine.position,2);
 r=await call(Q,bruno);assert.equal(r.data.mine.position,2);assert.equal(r.data.waiting,2);
 // Painel: lista na ordem, com WhatsApp só de quem informou telefone; B não vê nada de A.
 r=await call(R,portal('a'));
 assert.deepEqual(r.data.entries.map((e:any)=>[e.name,e.partySize,e.status,!!e.whatsappUrl]),[['Ana',4,'WAITING',true],['Bruno',2,'WAITING',false]]);
 const [anaId,brunoId]=r.data.entries.map((e:any)=>e.id);
 assert.equal((await call(R,portal('b'))).data.entries.length,0);
 assert.equal((await call(`${R}/${anaId}/call`,portal('b'),{})).status,409,'restaurante B não chama cliente de A');
 r=await call(`${R}/${anaId}/call`,portal('a'),{});assert.deepEqual(r.data,{id:anaId,status:'CALLED'});
 r=await call(Q,ana);assert.equal(r.data.mine.status,'CALLED');assert.equal(r.data.mine.position,null);assert.ok(r.data.mine.calledAt);
 r=await call(Q,bruno);assert.equal(r.data.mine.position,1,'quem foi chamado sai da contagem');
 assert.equal((await call(`${R}/${anaId}/call`,portal('a'),{})).status,200,'chamar de novo');
 assert.equal((await call(`${R}/${anaId}/seat`,portal('a'),{})).status,200);
 assert.equal((await call(`${R}/${anaId}/remove`,portal('a'),{})).status,409,'quem sentou não volta');
 assert.throws(()=>db.prepare(`UPDATE waitlist_entries SET status='WAITING' WHERE id=?`).run(anaId),/WAITLIST_TERMINAL/);
 r=await call(Q,ana);assert.equal(r.data.mine.status,'SEATED');
 r=await call(Q+'/leave',bruno,{});assert.equal(r.data.left,true);assert.match(r.cookie!,/tooru_fila=;/);
 assert.equal((db.prepare('SELECT status FROM waitlist_entries WHERE id=?').get(brunoId) as any).status,'LEFT');
 assert.equal((await call(`${R}/${brunoId}/seat`,portal('a'),{})).status,409);
 // Fechada: não aceita entradas novas.
 await call(R,portal('a'),{enabled:false},'PUT');
 assert.equal((await call(Q,'',{name:'Carla',partySize:2})).status,409);
 await call(R,portal('a'),{enabled:true},'PUT');
});
test('Fila: espera estimada só com 3 ou mais chamados nas últimas 3 horas, sem dados pessoais',async()=>{
 await call(R,portal('b'),{enabled:true},'PUT');
 const id=(await call(R,portal('b'))).data.publicId as string,Q='/api/v1/public/queue/'+id;
 const ago=(min:number)=>new Date(Date.now()-min*60000).toISOString();
 const add=(n:number,joined:number,called:number)=>db.prepare(`INSERT INTO waitlist_entries(id,restaurant_id,token_digest,name,party_size,status,created_at,called_at) VALUES(?,?,?,?,2,'SEATED',?,?)`).run('wle_pace_'+n,'rst_b','d'.repeat(63)+n,'Pessoa '+n,ago(joined),ago(called));
 add(1,60,50);add(2,40,28);
 assert.equal((await call(Q,'')).data.averageWaitMinutes,null,'com 2 chamados ainda não estima');
 add(3,30,16);
 assert.equal((await call(Q,'')).data.averageWaitMinutes,12,'média de 10, 12 e 14 minutos');
 add(4,600,590);
 assert.equal((await call(Q,'')).data.averageWaitMinutes,12,'chamado de mais de 3 horas não entra');
 const body=JSON.stringify((await call(Q,'')).data);assert.ok(!body.includes('Pessoa'),'sem nomes de outros clientes');
});

test('Fila: nome e telefone apagados 2 dias depois da entrada',async()=>{
 const old=new Date(Date.now()-3*86400000).toISOString();
 db.prepare(`INSERT INTO waitlist_entries(id,restaurant_id,token_digest,name,party_size,phone,status,created_at) VALUES('wle_antiga01','rst_a','digest-antigo','Antigo',2,'11977776666','WAITING',?)`).run(old);
 await call(R,portal('a'));
 assert.equal(db.prepare(`SELECT 1 FROM waitlist_entries WHERE id='wle_antiga01'`).get(),undefined);
 const api=readFileSync(new URL('services/api/src/index.ts',root),'utf8');
 assert.match(api.slice(api.indexOf('async function purge(env:Env)')),/DELETE FROM waitlist_entries WHERE rowid IN\(SELECT rowid FROM waitlist_entries WHERE created_at<\? LIMIT 500\)/);
});
test('Telas: página /fila, aba Fila de espera com QR e ações',()=>{
 const web=(f:string)=>readFileSync(new URL('apps/web/src/'+f,root),'utf8');
 assert.match(web('main.tsx'),/path\.startsWith\('\/fila\/'\)\)return <Fila/);
 assert.match(web('restaurante/Restaurante.tsx'),/\['waitlist','Fila de espera',ListOrdered\]/);
 const panel=web('restaurante/WaitlistPanel.tsx');
 for(const text of ['Chamar','Sentou','Imprimir','Copiar link'])assert.ok(panel.includes(text),text);
 assert.match(web('fila/Fila.tsx'),/Nome e telefone ficam guardados por até 2 dias/);
});
