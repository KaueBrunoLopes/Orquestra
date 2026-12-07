/** Clube de Benefícios (06/12/2026) — Worker real sobre SQLite descartável, sem acesso à Cloudflare.
 * Cobre: módulo desligado, regras, cadastro, acúmulo em compras diferentes, comanda repetida, idempotência,
 * código de resgate por WhatsApp, limite diário, concorrência, saldo insuficiente, desfazer (só gerente),
 * mudança de regras, pausa e desligamento sem perder saldo, vencimento, exclusão LGPD e isolamento. */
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
const {expireClubPoints}=await load('routes/verticeClubRoutes.ts');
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
 db.prepare('INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at,nfc_tag_id,tag_access_epoch) VALUES(?,?,?,?,1,?,?,1)').run('guest_'+t,rid,'occ_'+t,sha('guest-token-'+t),at,'tag_'+t);
 db.prepare('INSERT INTO restaurant_accounts(id,restaurant_id,password_hash) VALUES(?,?,?)').run('acc_'+t,rid,'x');
 db.prepare('INSERT INTO auth_sessions(id,restaurant_id,account_id,token_digest,created_at,expires_at,last_seen_at) VALUES(?,?,?,?,?,?,?)').run('rs_'+t,rid,'acc_'+t,sha('portal-token-'+t),at,later,at);
 db.prepare('INSERT INTO vertice_restaurant_modules(restaurant_id,menu_enabled,staff_enabled,updated_at) VALUES(?,?,?,?)').run(rid,0,1,at);
 db.prepare('INSERT INTO vertice_staff_devices(id,restaurant_id,device_token_digest,label,authorized_at) VALUES(?,?,?,?,?)').run('vsd_'+t,rid,sha('device-token-'+t),'Aparelho',at);
 for(const [who,role] of [['w','WAITER'],['m','MANAGER'],['k','KITCHEN']]){
  db.prepare("INSERT INTO vertice_staff_members(id,restaurant_id,display_name,role,pin_hash,pin_salt,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)").run(`vst_${t}${who}`,rid,`Pessoa ${who} ${t}`,role,'x'.repeat(64),'y'.repeat(24),at,at);
  db.prepare('INSERT INTO vertice_staff_sessions(id,restaurant_id,staff_id,device_id,token_digest,created_at,expires_at) VALUES(?,?,?,?,?,?,?)').run(`vss_${t}${who}`,rid,`vst_${t}${who}`,'vsd_'+t,sha(`staff-token-${t}${who}`),at,later);
 }
}
const staff=(t:string,who='w')=>`tooru_staff=staff-token-${t}${who}; tooru_vdev=device-token-${t}`;
const guest=(t:string)=>'tooru_client=guest-token-'+t;
const portal=(t:string)=>'tooru_rest=portal-token-'+t;
const staffCsrf=(t:string,who='w')=>sha('vertice-csrf:v1:staff-session:staff-token-'+t+who);
const clubCsrf=(t:string)=>sha('vertice-csrf:v1:restaurant-club:portal-token-'+t);
async function call(path:string,cookie:string,body?:unknown,csrf?:string|null,method?:string){
 const headers:Record<string,string>={cookie,'cf-connecting-ip':'198.51.100.'+Math.floor(Math.random()*200)};
 if(body!==undefined){headers.origin=origin;headers['content-type']='application/json';if(csrf)headers['x-csrf-token']=csrf;}
 const res=await worker.fetch(new Request(origin+path,{method:method??(body===undefined?'GET':'POST'),headers,body:body===undefined?undefined:JSON.stringify(body)}),env,ctx);
 const value=await res.text();return {status:res.status,data:value?JSON.parse(value):null};
}
let opSeq=0;const op=()=>'op-'+String(++opSeq).padStart(4,'0')+'-'+'x'.repeat(16);
const S='/api/v1/vertice/staff/club',R='/api/v1/restaurant/club',P=(t:string)=>'/api/v1/public/tags/'+tag(t)+'/club';
const phone='(11) 98888-7777';
const count=(sql:string,...a:any[])=>Number((db.prepare(sql).get(...a) as any).n);
const settings={active:true,programName:'Clube Sabor',earnMode:'AMOUNT',pointsPerReal:1,visitPoints:10,validityMonths:12,rulesNote:''};
const codeFrom=(url:string)=>decodeURIComponent(url).match(/é (\d{6})\./)![1];

test('Clube: fluxo completo, segurança, concorrência, regras, pausa, vencimento, LGPD e isolamento',async()=>{
 // Módulo desligado: nada responde, nem o NFC mostra o botão.
 assert.equal((await call(S,staff('a'))).status,404);
 assert.equal((await call(R,portal('a'))).status,404);
 assert.equal((await call(P('a'),guest('a'))).status,404);
 assert.equal((await call('/api/v1/public/tags/'+tag('a'),guest('a'))).data.clubName,null);
 db.exec("UPDATE vertice_restaurant_modules SET loyalty_enabled=1");
 // Módulo ligado = Clube ligado com as regras padrão, já visível no NFC (teste do proprietário, 06/12/2026).
 assert.equal((await call('/api/v1/public/tags/'+tag('a'),guest('a'))).data.clubName,'Clube de Benefícios');
 // Restaurante configura; sem CSRF é recusado.
 let r=await call(R,portal('a'));assert.equal(r.status,200);assert.equal(r.data.settings.active,true);assert.equal(r.data.csrfToken,clubCsrf('a'));
 const firstRevision=r.data.revision;
 assert.equal((await call(R+'/settings',portal('a'),{...settings,revision:firstRevision},null,'PUT')).status,403);
 r=await call(R+'/settings',portal('a'),{...settings,revision:firstRevision},clubCsrf('a'),'PUT');assert.equal(r.status,200,JSON.stringify(r.data));
 assert.equal(r.data.rulesVersion,1);
 assert.equal((await call(R+'/settings',portal('a'),{...settings,revision:firstRevision},clubCsrf('a'),'PUT')).status,409);
 const cheap=await call(R+'/rewards',portal('a'),{name:'Sobremesa grátis',description:'Uma sobremesa do dia',pointsCost:50,active:true},clubCsrf('a'));
 const pricey=await call(R+'/rewards',portal('a'),{name:'Jantar para dois',description:'',pointsCost:1000,active:true},clubCsrf('a'));
 assert.equal(cheap.status,201);assert.equal(pricey.status,201);
 assert.equal((await call('/api/v1/public/tags/'+tag('a'),guest('a'))).data.clubName,'Clube Sabor');
 // Cozinha não opera o Clube.
 assert.equal((await call(S,staff('a','k'))).status,403);
 // Cliente: número desconhecido, depois entra no Clube.
 let p=await call(P('a'),guest('a'));assert.equal(p.status,200);assert.equal(p.data.rewards.length,2);assert.equal(p.data.joinAvailable,true);
 assert.equal((await call(P('a')+'/balance',guest('a'),{phone})).data.member,false);
 assert.equal((await call(P('a')+'/join',guest('a'),{name:'Ana Teste',phone,acceptTerms:false})).status,422);
 p=await call(P('a')+'/join',guest('a'),{name:'Ana Teste',phone,acceptTerms:true});
 assert.equal(p.status,200,JSON.stringify(p.data));assert.equal(p.data.member,true);assert.equal(p.data.balance,0);
 assert.equal('name' in p.data,false);
 assert.equal(count('SELECT count(*) AS n FROM vertice_club_members'),1);
 assert.equal(count("SELECT count(*) AS n FROM vertice_club_members WHERE instr(name_cipher,'Ana Teste')>0 OR instr(phone_cipher,'98888')>0 OR instr(phone_lookup_digest,'98888')>0"),0);
 // Equipe localiza pelo WhatsApp e lança duas compras: 80 + 45 = 125 pontos.
 let s=await call(S+'/lookup',staff('a'),{phone:'11988887777'},staffCsrf('a'));
 assert.equal(s.status,200,JSON.stringify(s.data));assert.equal(s.data.member.name,'Ana Teste');assert.equal(s.data.member.phoneMasked,'••••7777');
 const memberId=s.data.member.id;
 assert.equal((await call(S+'/earn',staff('a'),{memberId,basis:'AMOUNT',amountCents:8000,operationId:op()},null)).status,403);
 const firstOp=op();
 s=await call(S+'/earn',staff('a'),{memberId,basis:'AMOUNT',amountCents:8000,reference:'Comanda 12',operationId:firstOp},staffCsrf('a'));
 assert.equal(s.status,201,JSON.stringify(s.data));assert.equal(s.data.points,80);assert.equal(s.data.member.balance,80);
 s=await call(S+'/earn',staff('a'),{memberId,basis:'AMOUNT',amountCents:8000,reference:'Comanda 12',operationId:firstOp},staffCsrf('a'));
 assert.equal(s.status,200);assert.equal(s.data.replayed,true);assert.equal(s.data.member.balance,80);
 s=await call(S+'/earn',staff('a'),{memberId,basis:'AMOUNT',amountCents:3000,reference:'Comanda 12',operationId:op()},staffCsrf('a'));
 assert.equal(s.data.error.code,'CLUB_REFERENCE_USED');
 s=await call(S+'/earn',staff('a'),{memberId,basis:'VISIT',operationId:op()},staffCsrf('a'));
 assert.equal(s.data.error.code,'CLUB_BASIS_DISABLED');
 s=await call(S+'/earn',staff('a'),{memberId,basis:'AMOUNT',amountCents:99,operationId:op()},staffCsrf('a'));
 assert.equal(s.data.error.code,'CLUB_AMOUNT_TOO_LOW');
 s=await call(S+'/earn',staff('a'),{memberId,basis:'AMOUNT',amountCents:4550,reference:'Comanda 13',operationId:op()},staffCsrf('a'));
 assert.equal(s.data.points,45);assert.equal(s.data.member.balance,125);
 // Quem sabe o número vê só pontos: sem nome e sem valores em reais.
 p=await call(P('a')+'/balance',guest('a'),{phone:'+55 11 98888-7777'});
 assert.equal(p.data.balance,125);assert.equal(JSON.stringify(p.data).includes('Ana'),false);assert.equal(JSON.stringify(p.data).includes('8000'),false);
 // Saldo insuficiente para a recompensa cara.
 s=await call(S+'/redeem-code',staff('a'),{memberId,rewardId:pricey.data.id},staffCsrf('a'));
 assert.equal(s.data.error.code,'CLUB_INSUFFICIENT_POINTS');
 // Código por WhatsApp: vai só dentro do link wa.me para o número do cliente.
 s=await call(S+'/redeem-code',staff('a'),{memberId,rewardId:cheap.data.id},staffCsrf('a'));
 assert.equal(s.status,200,JSON.stringify(s.data));assert.match(s.data.whatsappUrl,/^https:\/\/wa\.me\/5511988887777\?text=/);
 assert.equal('code' in s.data,false);
 const code=codeFrom(s.data.whatsappUrl);
 const wrong=code==='000000'?'111111':'000000';
 assert.equal((await call(S+'/redeem',staff('a'),{memberId,rewardId:cheap.data.id,code:wrong,operationId:op()},staffCsrf('a'))).data.error.code,'CLUB_CODE_INVALID');
 // Dois resgates ao mesmo tempo com o mesmo código: só um passa.
 const race=await Promise.all([1,2].map(()=>call(S+'/redeem',staff('a'),{memberId,rewardId:cheap.data.id,code,operationId:op()},staffCsrf('a'))));
 assert.deepEqual(race.map(x=>x.status).sort(),[201,409],JSON.stringify(race.map(x=>x.data)));
 const ok=race.find(x=>x.status===201)!;assert.equal(ok.data.member.balance,75);assert.equal(ok.data.pointsUsed,50);
 assert.equal(count("SELECT count(*) AS n FROM vertice_club_ledger WHERE kind='REDEEM'"),1);
 // Código já usado e limite de 1 resgate por dia.
 assert.equal((await call(S+'/redeem',staff('a'),{memberId,rewardId:cheap.data.id,code,operationId:op()},staffCsrf('a'))).data.error.code,'CLUB_CODE_EXPIRED');
 assert.equal((await call(S+'/redeem-code',staff('a'),{memberId,rewardId:cheap.data.id},staffCsrf('a'))).data.error.code,'CLUB_DAILY_LIMIT');
 // Editar a recompensa não muda o resgate feito.
 const rw=(await call(R,portal('a'))).data.rewards.find((x:any)=>x.id===cheap.data.id);
 assert.equal((await call(R+'/rewards/'+cheap.data.id,portal('a'),{name:'Sobremesa especial',description:'',pointsCost:70,active:true,revision:rw.revision},clubCsrf('a'),'PUT')).status,200);
 let hist=await call(S+'/members/'+memberId+'/history',staff('a','m'));
 const redeemEntry=hist.data.history.find((x:any)=>x.kind==='REDEEM');
 assert.equal(redeemEntry.rewardName,'Sobremesa grátis');assert.equal(redeemEntry.points,50);
 // Desfazer: garçom não pode; gerente pode, com motivo, uma vez só.
 const earn45=hist.data.history.find((x:any)=>x.kind==='EARN'&&x.points===45);
 assert.equal((await call(S+'/reverse',staff('a'),{entryId:earn45.id,reason:'Lançado errado',operationId:op()},staffCsrf('a'))).status,403);
 assert.equal((await call(S+'/reverse',staff('a','m'),{entryId:earn45.id,reason:'',operationId:op()},staffCsrf('a','m'))).data.error.code,'CLUB_REASON_REQUIRED');
 s=await call(S+'/reverse',staff('a','m'),{entryId:earn45.id,reason:'Lançado errado',operationId:op()},staffCsrf('a','m'));
 assert.equal(s.status,201,JSON.stringify(s.data));assert.equal(s.data.member.balance,30);
 assert.equal((await call(S+'/reverse',staff('a','m'),{entryId:earn45.id,reason:'De novo',operationId:op()},staffCsrf('a','m'))).data.error.code,'CLUB_ALREADY_REVERSED');
 // O lote de 80 já foi parcialmente usado no resgate: desfazer esse crédito deixaria saldo negativo.
 const earn80=hist.data.history.find((x:any)=>x.kind==='EARN'&&x.points===80);
 assert.equal((await call(S+'/reverse',staff('a','m'),{entryId:earn80.id,reason:'Teste',operationId:op()},staffCsrf('a','m'))).data.error.code,'CLUB_POINTS_ALREADY_USED');
 s=await call(S+'/reverse',staff('a','m'),{entryId:redeemEntry.id,reason:'Cliente desistiu',operationId:op()},staffCsrf('a','m'));
 assert.equal(s.data.member.balance,80);assert.equal(s.data.member.redeemedToday,false);
 // Mudança de regra: vale só para lançamentos novos.
 r=await call(R,portal('a'));
 r=await call(R+'/settings',portal('a'),{...settings,pointsPerReal:2,revision:r.data.revision},clubCsrf('a'),'PUT');
 assert.equal(r.data.rulesVersion,2);
 s=await call(S+'/earn',staff('a'),{memberId,basis:'AMOUNT',amountCents:1000,operationId:op()},staffCsrf('a'));
 assert.equal(s.data.points,20);assert.equal(s.data.member.balance,100);
 assert.deepEqual(db.prepare("SELECT points,rules_version,points_per_real FROM vertice_club_ledger WHERE kind='EARN' ORDER BY seq").all().map((x:any)=>[x.points,x.rules_version,x.points_per_real]),[[80,1,1],[45,1,1],[20,2,2]]);
 // Isolamento: o mesmo número em outro restaurante é outro cadastro; ninguém mexe no lançamento alheio.
 db.prepare("INSERT INTO vertice_club_settings(restaurant_id,active,program_name,updated_at) VALUES('rst_b',1,'Clube B',?)").run(at);
 assert.equal((await call(S+'/lookup',staff('b'),{phone},staffCsrf('b'))).data.member,null);
 assert.equal((await call(P('b')+'/balance',guest('b'),{phone})).data.member,false);
 assert.equal((await call(S+'/members/'+memberId+'/history',staff('b','m'))).status,404);
 assert.equal((await call(S+'/reverse',staff('b','m'),{entryId:earn80.id,reason:'Invasão',operationId:op()},staffCsrf('b','m'))).status,404);
 assert.equal((await call(R+'/members',portal('b'))).data.members.length,0);
 assert.equal((await call(P('a')+'/balance',guest('b'),{phone})).status,409);
 // Pausar o Clube ou desligar o módulo não apaga saldo.
 r=await call(R,portal('a'));
 await call(R+'/settings',portal('a'),{...settings,pointsPerReal:2,active:false,revision:r.data.revision},clubCsrf('a'),'PUT');
 assert.equal((await call(S,staff('a'))).data.error.code,'VERTICE_CLUB_PAUSED');
 assert.equal((await call(P('a'),guest('a'))).status,404);
 assert.equal((await call(R,portal('a'))).data.stats.pointsInCirculation,100);
 db.exec("UPDATE vertice_restaurant_modules SET loyalty_enabled=0 WHERE restaurant_id='rst_a'");
 assert.equal((await call(R,portal('a'))).status,404);
 db.exec("UPDATE vertice_restaurant_modules SET loyalty_enabled=1 WHERE restaurant_id='rst_a'");
 r=await call(R,portal('a'));
 await call(R+'/settings',portal('a'),{...settings,pointsPerReal:2,active:true,revision:r.data.revision},clubCsrf('a'),'PUT');
 assert.equal((await call(S+'/lookup',staff('a'),{phone},staffCsrf('a'))).data.member.balance,100);
 // Livro imutável e saldo nunca negativo, mesmo por SQL direto.
 assert.throws(()=>db.exec("UPDATE vertice_club_ledger SET points=999"),/IMMUTABLE/);
 assert.throws(()=>db.exec("DELETE FROM vertice_club_ledger"),/IMMUTABLE/);
 assert.throws(()=>db.exec("UPDATE vertice_club_members SET balance=-1"),/CHECK|MISMATCH/);
 assert.throws(()=>db.exec("UPDATE vertice_club_members SET balance=999"),/MISMATCH/);
 // Vencimento: 13 meses depois todos os lotes venceram; o Cron baixa por linha EXPIRE.
 const future=new Date(Date.now()+400*86_400_000).toISOString();
 assert.equal(await expireClubPoints(DB,future),1);
 assert.equal(count("SELECT count(*) AS n FROM vertice_club_ledger WHERE kind='EXPIRE'"),1);
 assert.equal(count("SELECT balance AS n FROM vertice_club_members WHERE id=?",memberId),0);
 assert.equal(await expireClubPoints(DB,future),0);
 // Exclusão a pedido do cliente (LGPD): apaga nome e WhatsApp; o livro fica sem dados pessoais.
 await call(S+'/earn',staff('a'),{memberId,basis:'AMOUNT',amountCents:500,operationId:op()},staffCsrf('a'));
 assert.equal((await call(R+'/members/'+memberId+'/delete',portal('a'),{confirm:true,reason:'Pedido do cliente'},clubCsrf('a'))).status,200);
 assert.equal(count("SELECT count(*) AS n FROM vertice_club_members WHERE id=? AND status='DELETED' AND name_cipher='' AND phone_cipher='' AND balance=0",memberId),1);
 assert.equal(count("SELECT count(*) AS n FROM vertice_club_ledger WHERE kind='REMOVE' AND points=10"),1);
 assert.equal((await call(S+'/lookup',staff('a'),{phone},staffCsrf('a'))).data.member,null);
 assert.equal((await call(P('a')+'/balance',guest('a'),{phone})).data.member,false);
 // Equipe também cadastra (com aceite do regulamento informado).
 assert.equal((await call(S+'/members',staff('a'),{name:'Bruno Teste',phone:'11977776666',consent:false},staffCsrf('a'))).status,422);
 s=await call(S+'/members',staff('a'),{name:'Bruno Teste',phone:'11977776666',consent:true},staffCsrf('a'));
 assert.equal(s.status,201);assert.equal(s.data.member.balance,0);
 // Sem a liberação jurídica do cadastro, não entra ninguém novo (consulta continua).
 (env as any).CUSTOMER_IDENTITY_LEGAL_APPROVED=undefined;
 assert.equal((await call(P('a')+'/join',guest('a'),{name:'Carla Teste',phone:'11966665555',acceptTerms:true})).data.error.code,'CLUB_JOIN_UNAVAILABLE');
 assert.equal((await call(P('a')+'/balance',guest('a'),{phone:'11977776666'})).data.member,true);
 (env as any).CUSTOMER_IDENTITY_LEGAL_APPROVED='true';
});

test('Clube: quem se identificou no NFC abre o Clube com nome e WhatsApp preenchidos, só no próprio celular',async()=>{
 const {protectIdentity}=await load('customerIdentity.ts');
 db.prepare('UPDATE vertice_restaurant_modules SET loyalty_enabled=1,staff_enabled=1 WHERE restaurant_id=?').run('rst_b');
 db.prepare("INSERT INTO vertice_club_settings(restaurant_id,active,program_name,updated_at) VALUES('rst_b',1,'Clube B',?) ON CONFLICT(restaurant_id) DO UPDATE SET active=1").run(at);
 assert.equal((await call(P('b'),guest('b'))).data.prefill,null,'sem identificação, nada preenchido');
 const prot=await protectIdentity(env.CUSTOMER_DATA_KEY,'rst_b',{name:'Bruno Ficticio',phone:'+5511955554444'});
 db.prepare('INSERT INTO restaurant_customers(id,restaurant_id,name_cipher,phone_cipher,phone_lookup_digest,first_seen_at,last_seen_at,visit_count) VALUES(?,?,?,?,?,?,?,1)')
  .run('cus_b1','rst_b',prot.nameCipher,prot.phoneCipher,prot.phoneLookupDigest,at,at);
 db.prepare("INSERT INTO customer_identifications(restaurant_id,client_session_id,table_session_id,customer_id,status,created_at) VALUES('rst_b','guest_b','occ_b','cus_b1','IDENTIFIED',?)").run(at);
 const p=await call(P('b'),guest('b'));
 assert.equal(p.status,200);assert.deepEqual(p.data.prefill,{name:'Bruno Ficticio',phone:'+5511955554444'});
 // Outro celular na mesma mesa não recebe os dados de quem se identificou.
 db.prepare('INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at,nfc_tag_id,tag_access_epoch) VALUES(?,?,?,?,1,?,?,1)').run('guest_b2','rst_b','occ_b',sha('guest-token-b2'),at,'tag_b');
 assert.equal((await call(P('b'),'tooru_client=guest-token-b2')).data.prefill,null);
 // Sem a liberação jurídica do cadastro, não devolve nada.
 (env as any).CUSTOMER_IDENTITY_LEGAL_APPROVED=undefined;
 assert.equal((await call(P('b'),guest('b'))).data.prefill,null);
 (env as any).CUSTOMER_IDENTITY_LEGAL_APPROVED='true';
 // Preencher não é entrar: continua sem cadastro até o cliente aceitar o regulamento.
 assert.equal(count("SELECT COUNT(*) n FROM vertice_club_members WHERE restaurant_id='rst_b' AND joined_via='CUSTOMER' AND joined_at>=?",at),0);
 assert.equal((await call(P('b')+'/join',guest('b'),{name:'Bruno Ficticio',phone:'(11) 95555-4444',acceptTerms:false})).status,422);
});

test('Clube: busca por nome ou parte do número e mensagens pelo WhatsApp do restaurante, sem vazar entre restaurantes',async()=>{
 db.prepare('UPDATE vertice_restaurant_modules SET loyalty_enabled=1,staff_enabled=1 WHERE restaurant_id=?').run('rst_b');
 db.prepare("INSERT INTO vertice_club_settings(restaurant_id,active,program_name,updated_at) VALUES('rst_b',1,'Clube B',?) ON CONFLICT(restaurant_id) DO UPDATE SET active=1").run(at);
 const join=async(name:string,ph:string)=>{const r=await call(S+'/members',staff('b'),{name,phone:ph,consent:true},staffCsrf('b'));assert.ok([200,201].includes(r.status),JSON.stringify(r.data));return r.data.member.id as string;};
 const carla=await join('Carla Souza','(21) 97777-1234'),caio=await join('Caio Lima','(31) 96666-5678');
 assert.equal((await call(S+'/earn',staff('b'),{memberId:carla,basis:'AMOUNT',amountCents:12000,operationId:op()},staffCsrf('b'))).status,201);
 assert.equal((await call(R+'/rewards',portal('b'),{name:'Café grátis',description:'',pointsCost:100,active:true},clubCsrf('b'))).status,201);
 const search=async(q:string,t='b')=>call(R+'/members?q='+encodeURIComponent(q),portal(t));
 let r=await search('car');assert.equal(r.status,200);assert.deepEqual(r.data.members.map((m:any)=>m.name),['Carla Souza']);
 r=await search('CA');assert.deepEqual(r.data.members.map((m:any)=>m.name).sort(),['Caio Lima','Carla Souza'],'sem diferença de maiúsculas');
 r=await search('souza carla');assert.deepEqual(r.data.members.map((m:any)=>m.id),[carla],'palavras em qualquer ordem');
 r=await search('1234');assert.deepEqual(r.data.members.map((m:any)=>m.id),[carla]);assert.equal(r.data.members[0].phoneMasked,'••••1234');
 r=await search('(31) 9666');assert.deepEqual(r.data.members.map((m:any)=>m.id),[caio]);
 assert.equal((await search('a')).status,422,'termo curto demais');
 assert.equal((await search('12')).status,422);
 assert.deepEqual((await search('Carla','a')).data.members,[],'outro restaurante não encontra');
 // Ficha do cliente traz o saldo junto do histórico.
 r=await call(R+'/members/'+carla,portal('b'));assert.equal(r.status,200);assert.equal(r.data.summary.balance,120);
 // Mensagens: só com CSRF, só assuntos do Clube, e só quando há o que avisar.
 const msg=(id:string,kind:unknown,csrf:string|null=clubCsrf('b'),t='b')=>call(R+'/members/'+id+'/message',portal(t),{kind},csrf);
 assert.equal((await msg(carla,'REWARDS',null)).status,403);
 r=await msg(carla,'REWARDS');assert.equal(r.status,200,JSON.stringify(r.data));
 assert.ok(r.data.whatsappUrl.startsWith('https://wa.me/5521977771234?text='));
 const text=decodeURIComponent(r.data.whatsappUrl.split('text=')[1]);
 assert.match(text,/Olá, Carla! Com seus 120 pontos no Clube B você já pode trocar por: Café grátis\./);
 assert.equal(r.data.phoneMasked,'••••1234');
 r=await msg(carla,'BALANCE');assert.equal(r.status,200);assert.match(r.data.text,/Você tem 120 pontos no Clube B\. Até a próxima visita!/);
 assert.equal((await msg(caio,'REWARDS')).data.error.code,'CLUB_NO_REWARD_READY');
 assert.equal((await msg(carla,'EXPIRING')).data.error.code,'CLUB_NOTHING_EXPIRING','pontos valem 12 meses');
 assert.equal((await msg(carla,'PROMO')).status,422,'sem mensagem livre de marketing');
 assert.equal((await msg(carla,'BALANCE',clubCsrf('a'),'a')).status,404,'cliente de outro restaurante');
 // Equipe com PIN também envia; cozinha não.
 r=await call(S+'/members/'+carla+'/message',staff('b'),{kind:'BALANCE'},staffCsrf('b'));assert.equal(r.status,200);
 assert.equal((await call(S+'/members/'+carla+'/message',staff('b','k'),{kind:'BALANCE'},staffCsrf('b','k'))).status,403);
 // O registro fica sem dados pessoais.
 assert.equal(count("SELECT count(*) AS n FROM audit_logs WHERE action='VERTICE_CLUB_MESSAGE_LINK' AND restaurant_id='rst_b'"),3);
 assert.equal(count("SELECT count(*) AS n FROM audit_logs WHERE action='VERTICE_CLUB_MESSAGE_LINK' AND (instr(COALESCE(metadata,''),'1234')>0 OR instr(target_id,'1234')>0)"),0);
});

test('Clube no painel do restaurante: lançar, trocar e desfazer só com o PIN individual de quem atende',async()=>{
 const {createStaffPinHash}=await load('verticeStaffSeats.ts');
 const pepper=env.STAFF_PIN_PEPPER;
 const setPin=async(id:string,pin:string)=>db.prepare('UPDATE vertice_staff_members SET pin_hash=?,failed_pin_attempts=0,locked_until=NULL WHERE id=?')
  .run(await createStaffPinHash(pin,pepper,new Uint8Array(16).fill(id.length)),id);
 // IDs no formato real (vst_ + UUID): o login recusa outros formatos antes de olhar o banco.
 const W='vst_b0000000-0000-4000-8000-000000000001',M='vst_b0000000-0000-4000-8000-000000000002',K='vst_b0000000-0000-4000-8000-000000000003',A='vst_a0000000-0000-4000-8000-000000000004';
 for(const [id,rid,role] of [[W,'rst_b','WAITER'],[M,'rst_b','MANAGER'],[K,'rst_b','KITCHEN'],[A,'rst_a','WAITER']])
  db.prepare("INSERT INTO vertice_staff_members(id,restaurant_id,display_name,role,pin_hash,pin_salt,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)").run(id,rid,'Pessoa '+role,role,'x'.repeat(64),'y'.repeat(24),at,at);
 await setPin(W,'482913');await setPin(M,'715264');await setPin(K,'305918');await setPin(A,'482913');
 const D=R+'/desk';
 const carla=(await call(R+'/members?q=carla',portal('b'))).data.members[0].id as string;
 // Lista quem pode atender (cozinha fora) sem expor nada do PIN.
 let r=await call(D,portal('b'));assert.equal(r.status,200);
 const listed=r.data.staff.map((s:any)=>s.id);
 assert.ok(listed.includes(W)&&listed.includes(M)&&!listed.includes(K)&&!listed.includes(A));
 assert.ok(!JSON.stringify(r.data).includes('pbkdf2'));
 const login=(staffId:string,pin:string,csrf:string|null=clubCsrf('b'),t='b')=>call(D+'/login',portal(t),{staffId,pin},csrf);
 assert.equal((await login(W,'482913',null)).status,403,'sem CSRF');
 assert.equal((await login(K,'305918')).status,401,'cozinha não opera o Clube');
 assert.equal((await login(A,'482913')).status,401,'funcionário de outro restaurante');
 r=await login(W,'000111');assert.equal(r.status,401);
 assert.equal(count("SELECT failed_pin_attempts AS n FROM vertice_staff_members WHERE id=?",W),1,'erro conta no mesmo bloqueio do /equipe');
 r=await login(W,'482913');assert.equal(r.status,201,JSON.stringify(r.data));
 assert.equal(r.data.operator.canReverse,false);
 assert.equal(count("SELECT failed_pin_attempts AS n FROM vertice_staff_members WHERE id=?",W),0);
 const waiter=r.data.operator.pass as string;
 const manager=(await login(M,'715264')).data.operator.pass as string;
 const desk=async(path:string,pass:string|null,body?:unknown,csrf:string|null=clubCsrf('b'),t='b')=>{
  const headers:Record<string,string>={cookie:portal(t)};if(pass)headers['x-club-operator']=pass;
  if(body!==undefined){headers.origin=origin;headers['content-type']='application/json';if(csrf)headers['x-csrf-token']=csrf;}
  const res=await worker.fetch(new Request(origin+D+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body)}),env,ctx);
  return {status:res.status,data:await res.json() as any};
 };
 // Sem passe, passe adulterado ou de outro restaurante/sessão: pede o PIN de novo.
 assert.equal((await desk('/info',null)).data.error.code,'CLUB_DESK_PIN_REQUIRED');
 assert.equal((await desk('/info',waiter.slice(0,-2)+'xx')).status,401);
 assert.equal((await desk('/info',waiter,undefined,null,'a')).status,401,'passe do restaurante B não vale no A');
 db.prepare('INSERT INTO auth_sessions(id,restaurant_id,account_id,token_digest,created_at,expires_at,last_seen_at) VALUES(?,?,?,?,?,?,?)').run('rs_b2','rst_b','acc_b',sha('portal-token-b2'),at,later,at);
 r=await worker.fetch(new Request(origin+D+'/info',{headers:{cookie:'tooru_rest=portal-token-b2','x-club-operator':waiter}}),env,ctx);
 assert.equal(r.status,401,'passe preso à sessão do painel que digitou o PIN');
 r=await desk('/info',waiter);assert.equal(r.status,200);assert.equal(r.data.canReverse,false);assert.equal(r.data.rewards[0].name,'Café grátis');
 // Lança pontos: CSRF obrigatório e o lançamento fica no nome de quem digitou o PIN.
 assert.equal((await desk('/earn',waiter,{memberId:carla,basis:'AMOUNT',amountCents:3000,operationId:op()},null)).status,403);
 r=await desk('/lookup',waiter,{phone:'(21) 97777-1234'});assert.equal(r.status,200);assert.equal(r.data.member.id,carla);
 const before=r.data.member.balance as number;
 r=await desk('/earn',waiter,{memberId:carla,basis:'AMOUNT',amountCents:3000,operationId:op()});assert.equal(r.status,201,JSON.stringify(r.data));
 assert.equal(r.data.member.balance,before+30);
 const entry=db.prepare("SELECT id,actor_type,actor_ref FROM vertice_club_ledger WHERE restaurant_id='rst_b' AND member_id=? AND kind='EARN' ORDER BY seq DESC LIMIT 1").get(carla) as any;
 assert.deepEqual([entry.actor_type,entry.actor_ref],['STAFF',W]);
 // Resgate pelo código do WhatsApp, como no /equipe.
 const reward=(await desk('/info',waiter)).data.rewards[0].id;
 r=await desk('/redeem-code',waiter,{memberId:carla,rewardId:reward});assert.equal(r.status,200,JSON.stringify(r.data));
 r=await desk('/redeem',waiter,{memberId:carla,rewardId:reward,code:codeFrom(r.data.whatsappUrl),operationId:op()});assert.equal(r.status,201,JSON.stringify(r.data));
 assert.equal(r.data.member.balance,before+30-100);
 // Desfazer: atendente não, gerente sim (com motivo).
 assert.equal((await desk('/reverse',waiter,{entryId:entry.id,reason:'Valor digitado errado',operationId:op()})).status,403);
 r=await desk('/reverse',manager,{entryId:entry.id,reason:'Valor digitado errado',operationId:op()});assert.equal(r.status,201,JSON.stringify(r.data));
 assert.equal(r.data.member.balance,before-100);
 // Passe vencido com assinatura válida é recusado.
 const b64=(v:Buffer|string)=>Buffer.from(v).toString('base64url');
 const {createHmac}=await import('node:crypto');
 const pinHash=(db.prepare("SELECT pin_hash FROM vertice_staff_members WHERE id=?").get(W) as any).pin_hash;
 const body=b64(JSON.stringify({r:'rst_b',a:'rs_b',s:W,e:Date.now()-1000,p:sha('club-desk-pin:'+pinHash)}));
 const expired='v1.'+body+'.'+b64(createHmac('sha256','club-desk:v1:'+pepper).update('v1.'+body).digest());
 assert.equal((await desk('/info',expired)).status,401);
 // Trocar o PIN ou desativar a pessoa derruba o passe na hora.
 await setPin(W,'482914');
 assert.equal((await desk('/info',waiter)).status,401,'PIN trocado');
 db.prepare("UPDATE vertice_staff_members SET status='DISABLED' WHERE id=?").run(M);
 assert.equal((await desk('/info',manager)).status,401,'pessoa desativada');
 db.prepare("UPDATE vertice_staff_members SET status='ACTIVE' WHERE id=?").run(M);
 // Erros seguidos bloqueiam o PIN (o mesmo bloqueio do /equipe).
 for(let i=0;i<5;i++)assert.equal((await login(M,'999000')).status,401);
 assert.equal((await login(M,'715264')).status,423);
 assert.equal(count("SELECT count(*) AS n FROM vertice_staff_audit WHERE restaurant_id='rst_b' AND action='CLUB_DESK_PIN_FAILED'"),6);
 // Sem a Equipe ligada, o balcão não abre.
 db.prepare('UPDATE vertice_restaurant_modules SET staff_enabled=0 WHERE restaurant_id=?').run('rst_b');
 assert.equal((await call(D,portal('b'))).data.error.code,'VERTICE_CLUB_DESK_UNAVAILABLE');
 db.prepare('UPDATE vertice_restaurant_modules SET staff_enabled=1 WHERE restaurant_id=?').run('rst_b');
});


test('UX13: pontos do caixa usam a comanda quitada e valor do servidor; uma vez por comanda',async()=>{
 const rid='rst_b',cookie=staff('b','m'),csrf=staffCsrf('b','m');
 db.exec("UPDATE vertice_restaurant_modules SET menu_enabled=1,orders_enabled=1,kds_enabled=1,billing_enabled=1,loyalty_enabled=1 WHERE restaurant_id='rst_b'");
 db.prepare("INSERT OR REPLACE INTO vertice_order_settings(restaurant_id,order_mode,nfc_needs_approval,updated_at) VALUES(?,'BOTH',0,?)").run(rid,at);
 const cid='vmc_22222222-2222-4222-8222-222222222222',pid='vmp_22222222-2222-4222-8222-222222222222';
 db.prepare("INSERT INTO vertice_menu_categories(id,restaurant_id,name,created_at,updated_at) VALUES(?,?,'Pratos',?,?)").run(cid,rid,at,at);
 db.prepare("INSERT INTO vertice_menu_products(id,restaurant_id,category_id,name,price_cents,created_at,updated_at) VALUES(?,?,?,'Prato',2000,?,?)").run(pid,rid,cid,at,at);
 db.prepare("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES('tbl_cash',?,'Caixa',?)").run(rid,at);
 db.prepare("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES('occ_cash',?,'tbl_cash',?)").run(rid,at);
 const member=await call(S+'/members',cookie,{name:'Cliente caixa',phone:'11999998888',consent:true},csrf);assert.equal(member.status,201,JSON.stringify(member.data));
 const orderPath='/api/v1/vertice/orders/tables/tbl_cash';const oc=await call(orderPath+'/context',cookie);assert.equal(oc.status,200,JSON.stringify(oc.data));
 const ord=await call(orderPath+'/rounds',cookie,{idempotencyKey:op(),expectedVersion:0,occupancyRef:oc.data.occupancyRef,items:[{productId:pid,productRevision:1,quantity:1,seatNumber:1,note:''}]},csrf);assert.equal(ord.status,201,JSON.stringify(ord.data));
 const checkId=ord.data.checkId;
 const memberRow=db.prepare('SELECT name_cipher,phone_cipher,phone_lookup_digest FROM vertice_club_members WHERE restaurant_id=? AND id=?').get(rid,member.data.member.id) as any;
 db.prepare('INSERT INTO restaurant_customers(id,restaurant_id,name_cipher,phone_cipher,phone_lookup_digest,first_seen_at,last_seen_at) VALUES(?,?,?,?,?,?,?)').run('customer_cash',rid,memberRow.name_cipher,memberRow.phone_cipher,memberRow.phone_lookup_digest,at,at);
 db.prepare('INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)').run('tag_cash',rid,'tbl_cash',tag('cash'),at);
 db.prepare('INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at,nfc_tag_id,tag_access_epoch) VALUES(?,?,?,?,1,?,?,1)').run('guest_cash',rid,'occ_cash',sha('guest-cash-token'),at,'tag_cash');
 db.prepare("INSERT INTO customer_identifications(restaurant_id,client_session_id,table_session_id,customer_id,status,created_at) VALUES(?,?,?,?,'IDENTIFIED',?)").run(rid,'guest_cash','occ_cash','customer_cash',at);
 const linked=await call(S+'/checkout/'+checkId,cookie);assert.equal(linked.status,200,JSON.stringify(linked.data));assert.equal(linked.data.members[0].id,member.data.member.id);assert.equal(linked.data.credited,false);assert.equal((await call(S+'/checkout/'+checkId,staff('b'))).status,403);assert.equal((await call(S+'/checkout/'+checkId,staff('a','m'))).status,404);
 const earn={memberId:member.data.member.id,basis:'AMOUNT',amountCents:999999,reference:checkId,checkId,operationId:op()};
 assert.equal((await call(S+'/earn',cookie,earn,csrf)).status,409);
 const kitchen='/api/v1/vertice/kitchen/',q=await call(kitchen+'queue',cookie);assert.equal(q.status,200,JSON.stringify(q.data));const it=q.data.items.find((x:any)=>x.tableId==='tbl_cash');
 for(let i=0;i<it.flow.length-1;i++){const r=await call(kitchen+'items/'+it.id+'/advance',cookie,{expectedRevision:it.revision+i,idempotencyKey:op()},csrf);assert.equal(r.status,201,JSON.stringify(r.data));}
 const finance='/api/v1/vertice/finance/checks/'+checkId,bill=await call(finance,cookie);assert.equal(bill.data.balanceCents,2000);
 const pay=await call(finance+'/entries',cookie,{kind:'PAYMENT',amountCents:2000,reason:'Recebimento externo',paymentMethod:'PIX',expectedRevision:bill.data.revision,idempotencyKey:op(),closeParticipants:1},csrf);assert.equal(pay.status,201,JSON.stringify(pay.data));
 const r=await call(S+'/earn',cookie,earn,csrf);assert.equal(r.status,201,JSON.stringify(r.data));assert.equal(r.data.points,20);
 assert.equal((await call(S+'/earn',cookie,earn,csrf)).status,200);
 assert.equal((await call(S+'/earn',cookie,{...earn,operationId:op()},csrf)).data.error.code,'CLUB_REFERENCE_USED');
 assert.equal(count("SELECT count(*) AS n FROM vertice_club_ledger WHERE restaurant_id=? AND reference=?",rid,checkId),1);
 assert.equal((await call(S+'/checkout/'+checkId,cookie)).data.credited,true);
 assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
});
