// Simulação do piloto Vértice (etapas 3 a 13 + impressão manual) contra o Worker real
// com binding D1 local do Wrangler/Miniflare e as 30 migrações. Sem Cloudflare remota.
// Todos os dados são fictícios. Tudo passa pelas rotas HTTP reais, exceto o que o piloto
// já pressupõe pronto: restaurante cadastrado com mesas/tags e uma sessão de admin TOORU
// com MFA verificado (o login do admin já está homologado e não é objeto deste piloto).
import assert from 'node:assert/strict';
import {createHash,createHmac,randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync,readdirSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {createRequire} from 'node:module';
import {getPlatformProxy} from 'wrangler';
import {build} from 'esbuild';
for(const k of ['CLOUDFLARE_API_TOKEN','CLOUDFLARE_ACCOUNT_ID','CF_API_TOKEN','CF_ACCOUNT_ID'])delete process.env[k];
process.env.WRANGLER_SEND_METRICS='false';process.env.CI='1';

const evidence={startedAt:new Date().toISOString(),steps:[],checks:0};
let current=null;
function step(id,title){current={id,title,checks:[]};evidence.steps.push(current);console.log('\n== '+id+' — '+title);}
function ok(cond,label,detail){
 evidence.checks++;current.checks.push(label);
 assert.ok(cond,label+(detail!==undefined?' :: '+JSON.stringify(detail):''));
 console.log('  ✓ '+label);
}
const eq=(a,b,label,detail)=>ok(a===b,label+' (esperado '+JSON.stringify(b)+', obtido '+JSON.stringify(a)+')',detail);

const sha=v=>createHash('sha256').update(v).digest('hex');
function base32Decode(s){const a='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits=0,acc=0;const out=[];for(const c of s){acc=(acc<<5)|a.indexOf(c);bits+=5;if(bits>=8){bits-=8;out.push((acc>>>bits)&255);}}return Buffer.from(out);}
function totp(secret,offsetSteps=0){
 const counter=Math.floor(Date.now()/30000)+offsetSteps,buf=Buffer.alloc(8);buf.writeBigUInt64BE(BigInt(counter));
 const mac=createHmac('sha1',base32Decode(secret)).update(buf).digest(),off=mac[19]&15;
 return String(((mac.readUInt32BE(off)&0x7fffffff)%1000000)).padStart(6,'0');
}
const key=(p)=>(p+'-'+randomBytes(8).toString('hex')).padEnd(24,'0').slice(0,40);

const dir=mkdtempSync(join(tmpdir(),'vertice-pilot-'));
let proxy;
try{
 const config=join(dir,'wrangler.toml'),migrations=resolve('database/migrations');
 writeFileSync(config,['name = "vertice-pilot-sim"','compatibility_date = "2026-11-25"','[[d1_databases]]','binding = "DB"','database_name = "pilot"','database_id = "00000000-0000-0000-0000-000000000098"','migrations_dir = '+JSON.stringify(migrations),''].join('\n'));
 const bin=join(dirname(createRequire(import.meta.url).resolve('wrangler/package.json')),'bin','wrangler.js');
 const applied=spawnSync(process.execPath,[bin,'d1','migrations','apply','pilot','--local','--config',config],{encoding:'utf8',timeout:120000});
 assert.equal(applied.status,0,applied.stderr||applied.stdout);
 proxy=await getPlatformProxy({configPath:config,persist:{path:join(dir,'.wrangler','state','v3')}});
 const DB=proxy.env.DB;
 const run=(q,...a)=>DB.prepare(q).bind(...a).run(),first=(q,...a)=>DB.prepare(q).bind(...a).first();
 const all=async(q,...a)=>(await DB.prepare(q).bind(...a).all()).results;
 const n=async(q,...a)=>Number((await first(q,...a))?.n??0);
 const expected=readdirSync(migrations).filter(f=>f.endsWith('.sql')).sort();
 const bundle=async f=>{const out=await build({entryPoints:[resolve('services/api/src/'+f)],bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent'});return import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'));};
 const worker=(await bundle('index.ts')).default,{hashPassword}=await bundle('crypto.ts');
 const origin='https://vertice-pilot.test';
 // Chaves geradas como o proprietário gerou na homologação (formato validado pelo painel).
 const env={DB,APP_ORIGIN:origin,PUBLIC_TAG_ORIGIN:origin,ENVIRONMENT:'homologation',
  STAFF_PIN_PEPPER:randomBytes(48).toString('base64url'),STAFF_MFA_ENCRYPTION_KEY:randomBytes(32).toString('base64url'),
  ROOMS:{idFromName:s=>s,get:()=>({fetch:async()=>new Response('ok')})}};

 // ---------- "Navegadores" com cookies próprios ----------
 let ipSeq=10;
 function browser(name){
  const jar={},ip='198.51.100.'+(ipSeq++);
  async function call(method,path,body,headers={}){
   const waits=[],h={cookie:Object.entries(jar).map(([k,v])=>k+'='+v).join('; '),'cf-connecting-ip':ip,...headers};
   if(method!=='GET'){h.origin=origin;h['content-type']='application/json';}
   const res=await worker.fetch(new Request(origin+path,{method,headers:h,body:method==='GET'||method==='DELETE'?undefined:JSON.stringify(body??{})}),env,{waitUntil:p=>waits.push(p),passThroughOnException(){}});
   for(const c of res.headers.getSetCookie?.()??[]){const [pair]=c.split(';');const i=pair.indexOf('=');const k=pair.slice(0,i),v=pair.slice(i+1);if(/Max-Age=0/.test(c)||!v)delete jar[k];else jar[k]=v;}
   const raw=await res.text();await Promise.allSettled(waits);
   let data=null;try{data=raw?JSON.parse(raw):null;}catch{data=raw;}
   return {status:res.status,data,code:data?.error?.code??data?.error};
  }
  return {name,jar,ip,get:(p,h)=>call('GET',p,undefined,h),post:(p,b,h)=>call('POST',p,b,h),patch:(p,b,h)=>call('PATCH',p,b,h)};
 }
 const admin=browser('admin'),pc=browser('computador-gerencia'),phone=browser('celular-salao'),tablet=browser('tablet-cozinha'),cash=browser('caixa'),otherRest=browser('restaurante-b');

 // ---------- S0: base que já existe na homologação ----------
 step('S0','Base fictícia: restaurante de teste, restaurante de controle, mesas, tags e admin MFA');
 const at=new Date().toISOString(),later=new Date(Date.now()+8*3600000).toISOString();
 eq((await all('SELECT name FROM d1_migrations ORDER BY id')).length,expected.length,'D1 local com todas as migrações');
 const tags={};
 const passwords={};
 for(const [rid,slug,name] of [['rst_piloto','piloto-ficticio','Restaurante Piloto Fictício'],['rst_controle','controle-ficticio','Restaurante Controle Fictício']]){
  await run('INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)',rid,slug,name,at);
  passwords[rid]=randomBytes(18).toString('base64url');
  await run('INSERT INTO restaurant_accounts(id,restaurant_id,password_hash) VALUES(?,?,?)','acc_'+rid,rid,await hashPassword(passwords[rid]));
  for(const label of ['01','02','03','04']){
   const tid='tbl_'+crypto.randomUUID(),pub=('pub'+rid.slice(4)+label+'x').padEnd(32,'k');
   await run('INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)',tid,rid,'Mesa '+label,at);
   await run('INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)','tag_'+rid.slice(4)+'_'+label,rid,tid,pub,at);
   tags[rid+':'+label]={tid,pub};
  }
 }
 const T=l=>tags['rst_piloto:'+l];
 await run("INSERT INTO admin_accounts(id,email_normalized,password_hash,totp_secret_enc,created_at) VALUES('adm_piloto','admin@piloto.example','x','x',?)",at);
 const adminToken=randomBytes(24).toString('base64url');
 await run("INSERT INTO admin_sessions(id,admin_id,token_digest,expires_at,mfa_verified) VALUES('as_piloto','adm_piloto',?,?,1)",sha(adminToken),later);
 admin.jar.tooru_admin=adminToken;
 ok(true,'Base criada com 2 restaurantes, 4 mesas cada e tags NFC');

 // ---------- Login dos portais ----------
 const login=async(b,slug,rid)=>b.post('/api/v1/auth/login',{restaurantSlug:slug,password:passwords[rid]});
 eq((await login(pc,'piloto-ficticio','rst_piloto')).status,200,'Portal do restaurante piloto autenticado no computador');
 eq((await login(otherRest,'controle-ficticio','rst_controle')).status,200,'Portal do restaurante de controle autenticado em outro navegador');
 const modulesPath='/api/v1/admin/restaurants/rst_piloto/vertice/modules';
 const adminState=async()=> (await admin.get(modulesPath)).data;

 // ---------- Etapa 3: ocupação aberta e encerrada pelo fluxo normal ----------
 step('E3','Ocupação de teste aberta por NFC e encerrada pelo fluxo normal (legado)');
 const g0=browser('cliente-mesa01');
 eq((await g0.post('/api/v1/public/tags/'+T('01').pub+'/open',{})).status,200,'Cliente abre a Mesa 01 pela tag');
 let st=await adminState();
 eq(st.occupied,true,'Admin mostra "Ocupações abertas: sim"');
 eq(st.keysReady,true,'Admin mostra "Chaves de equipe: configuradas" com chaves no formato da homologação');
 eq(st.managerReady,false,'Admin mostra "Gerente MFA e aparelho: pendentes"');
 const rel=await pc.post('/api/v1/restaurant/tables/'+T('01').tid+'/release',{reason:'Encerrar ocupação de teste'});
 ok(rel.status===200||rel.status===204,'Restaurante libera a Mesa 01 pelo painel',rel);
 st=await adminState();
 eq(st.occupied,false,'Admin mostra "Ocupações abertas: não"');
 eq((await g0.get('/api/v1/public/tags/'+T('01').pub+'/vertice/orders/context')).status>=400,true,'Sessão do cliente anterior não é reaproveitada após liberar a mesa');

 // ---------- Etapa 4: somente Cardápio + Equipe ----------
 step('E4','Admin com MFA ativa somente Cardápio interno e Equipe individual');
 const flags=(o)=>({menu:false,staff:false,orders:false,kds:false,billing:false,manualPrint:false,...o});
 const patchModules=async(modules,reason)=>{const s=await adminState();return admin.patch(modulesPath,{modules,revision:s.revision,reason},{'x-csrf-token':s.csrfToken});};
 eq((await patchModules(flags({menu:true,staff:true,orders:true,kds:true}),'Piloto — tentativa antecipada')).code,'MODULE_MANAGER_REQUIRED','Pedidos+KDS recusados antes de gerente com MFA e aparelho');
 eq((await patchModules(flags({menu:true,staff:true,orders:true}),'Piloto — dependência')).code,'MODULE_DEPENDENCY_REQUIRED','Pedidos sem KDS recusado (dependência)');
 eq((await otherRest.patch(modulesPath,{modules:flags({menu:true,staff:true}),revision:0,reason:'Portal tentando'},{})).status,401,'Portal de restaurante não altera recursos contratados');
 let r=await patchModules(flags({menu:true,staff:true}),'Piloto de homologação — etapa 1');
 eq(r.status,200,'Cardápio interno + Equipe individual ativados',r.data);
 eq(await n("SELECT count(*) AS n FROM audit_logs WHERE action='VERTICE_MODULES_CHANGED' AND restaurant_id='rst_piloto'"),1,'Ativação auditada');
 eq((await (await otherRest.get('/api/v1/restaurant/vertice/modules')).data?.modules?.staff)??false,false,'Restaurante de controle continua com módulos desligados');

 // ---------- Etapa 5: equipe fictícia via portal (bootstrap) ----------
 step('E5','Cadastro de gerente e funcionários fictícios pelo login do restaurante');
 const staffBase='/api/v1/restaurant/vertice/staff';
 let list=await pc.get(staffBase);
 eq(list.status,200,'Lista de equipe disponível');eq(list.data.canManage,true,'Bootstrap: login do restaurante pode gerenciar antes de qualquer MFA');
 const portalCsrf=list.data.csrfToken;
 const pins={};
 const team=[['Gerente Teste','MANAGER'],['Gerente Reserva','MANAGER'],['Garçom Teste','WAITER'],['Cozinha Teste','KITCHEN'],['Caixa Teste','CASHIER']];
 eq((await pc.post(staffBase,{displayName:'Fraco Teste',role:'WAITER',pin:'111111'},{'x-csrf-token':portalCsrf})).status,422,'PIN fraco (repetido) recusado');
 eq((await pc.post(staffBase,{displayName:'Sem CSRF',role:'WAITER',pin:'482915'})).status,403,'Cadastro sem CSRF recusado');
 const ids={};
 for(const [name,role] of team){
  pins[name]=String(100000+Math.floor(Math.random()*899999)).replace(/(\d)\1{5}/,'482915');
  const c=await pc.post(staffBase,{displayName:name,role,pin:pins[name]},{'x-csrf-token':portalCsrf});
  eq(c.status,201,'Cadastrado '+name+' ('+role+')',c.data);ids[name]=c.data.id;
 }
 list=await pc.get(staffBase);
 eq(list.data.staff.filter(s=>s.status==='ACTIVE').length,5,'Cinco funcionários ativos');
 eq((await otherRest.get(staffBase)).status,404,'Restaurante de controle (módulo OFF) não vê equipe');
 eq(await n("SELECT count(*) AS n FROM vertice_staff_members WHERE pin_hash LIKE '%'||?||'%'",pins['Garçom Teste']),0,'PIN nunca gravado em claro');

 // ---------- Etapa 6: aparelhos, PIN, bloqueio e MFA ----------
 step('E6','Pareamento de aparelhos, login por PIN, bloqueio e MFA do gerente (TOTP gerado no teste)');
 const pairings='/api/v1/restaurant/vertice/devices/pairings';
 const pairDevice=async(b,label,mgr)=>{
  const hdr={'x-csrf-token':(await pc.get(staffBase)).data.csrfToken,...(mgr?{'x-staff-csrf-token':mgr}:{})};
  const p=await pc.post(pairings,{label},hdr);eq(p.status,201,'Código de pareamento gerado para '+label,p.data);
  eq(p.data.code.length,11,'Código curto de uso único');
  const res=await b.post('/api/v1/vertice/devices/pair',{restaurantSlug:p.data.restaurantSlug,code:p.data.code});
  eq(res.status,201,label+' autorizado em /equipe',res.data);
  eq((await browser('reuso').post('/api/v1/vertice/devices/pair',{restaurantSlug:p.data.restaurantSlug,code:p.data.code})).status,400,'Código já usado não autoriza outro aparelho');
  return res.data.deviceId;
 };
 const pcDevice=await pairDevice(pc,'Computador gerência');
 eq((await browser('chute').post('/api/v1/vertice/devices/pair',{restaurantSlug:'piloto-ficticio',code:'ABCDE-FGHJK'})).status,400,'Código inventado recusado');
 const roster=await pc.get('/api/v1/vertice/staff/roster');
 eq(roster.data.staff.length,5,'Aparelho autorizado lista a equipe para iniciar turno');
 const staffLogin=(b,name,pin)=>b.post('/api/v1/vertice/staff/login',{staffId:ids[name],pin:pin??pins[name]});
 eq((await browser('sem-aparelho').post('/api/v1/vertice/staff/login',{staffId:ids['Garçom Teste'],pin:pins['Garçom Teste']})).status,401,'Login por PIN sem aparelho autorizado recusado');
 // Bloqueio de PIN: 5 erros → 423; gerente/portal redefine.
 const wrong=pins['Caixa Teste']==='999999'?'999998':'999999';
 for(let i=0;i<5;i++)eq((await staffLogin(pc,'Caixa Teste',wrong)).status,401,'PIN errado '+(i+1)+'/5 recusado');
 eq((await staffLogin(pc,'Caixa Teste')).status,423,'Após 5 erros o PIN fica bloqueado mesmo com o PIN correto');
 const cashier=(await pc.get(staffBase)).data.staff.find(s=>s.id===ids['Caixa Teste']);
 eq(cashier.locked,true,'Painel mostra PIN bloqueado');
 pins['Caixa Teste']='731946';
 eq((await pc.post(staffBase+'/'+ids['Caixa Teste']+'/pin',{pin:pins['Caixa Teste'],revision:cashier.revision},{'x-csrf-token':(await pc.get(staffBase)).data.csrfToken})).status,200,'Redefinir PIN desbloqueia');
 // Gerente entra no computador e cadastra MFA.
 eq((await staffLogin(pc,'Gerente Teste')).status,201,'Gerente Teste inicia turno com PIN');
 let me=(await pc.get('/api/v1/vertice/staff/me')).data;
 eq(me.managerMfaVerified,false,'Turno do gerente começa sem segundo fator');
 ok(!me.permissions.includes('CONFIGURE_OPERATION')&&!me.permissions.includes('MANAGE_STAFF'),'Sem MFA verificado o gerente não configura operação nem equipe',me.permissions);
 eq((await pc.get('/api/v1/restaurant/vertice/menu')).data.canEdit,false,'Sem MFA verificado o gerente não edita cardápio');
 const mfa='/api/v1/vertice/staff/mfa/';
 eq((await pc.get(mfa+'status')).data.configured,true,'MFA configurado no servidor');
 const noPortal=browser('gerente-sem-portal');
 const enrollNoPortal=await (async()=>{const id=await (async()=>{const hdr={'x-csrf-token':(await pc.get(staffBase)).data.csrfToken};const p=await pc.post(pairings,{label:'Aparelho sem portal'},hdr);await noPortal.post('/api/v1/vertice/devices/pair',{restaurantSlug:p.data.restaurantSlug,code:p.data.code});return p;})();
  await staffLogin(noPortal,'Gerente Reserva');const m2=(await noPortal.get('/api/v1/vertice/staff/me')).data;return noPortal.post(mfa+'enroll',{},{'x-csrf-token':m2.csrfToken});})();
 eq(enrollNoPortal.status,401,'Cadastro de MFA sem o portal do restaurante no mesmo navegador recusado',enrollNoPortal.data);
 const enroll=await pc.post(mfa+'enroll',{},{'x-csrf-token':me.csrfToken});
 eq(enroll.status,201,'Chave TOTP temporária emitida (5 min)',enroll.data);
 ok(/^[A-Z2-7]{32}$/.test(enroll.data.secret)&&enroll.data.otpauthUri.startsWith('otpauth://totp/'),'Chave em Base32 compatível com Google/Microsoft Authenticator');
 eq((await pc.post(mfa+'verify',{code:'000000'},{'x-csrf-token':me.csrfToken})).status,401,'Código TOTP errado recusado');
 const firstCode=totp(enroll.data.secret);
 const verify=await pc.post(mfa+'verify',{code:firstCode},{'x-csrf-token':me.csrfToken});
 eq(verify.status,200,'Código TOTP correto ativa o fator',verify.data);
 eq(verify.data.recoveryCodes.length,10,'10 códigos de recuperação entregues uma única vez');
 const recovery=verify.data.recoveryCodes;
 eq(await n("SELECT count(*) AS n FROM vertice_staff_mfa_recovery WHERE staff_id=? AND code_digest NOT LIKE 'VTX%'",ids['Gerente Teste']),10,'Somente resumos dos códigos de recuperação no banco');
 me=(await pc.get('/api/v1/vertice/staff/me')).data;
 eq(me.managerMfaVerified,true,'Segundo fator verificado neste turno');
 ok(me.permissions.includes('EDIT_MENU')&&me.permissions.includes('CONFIGURE_OPERATION'),'Gerente verificado ganha permissões protegidas');
 eq((await pc.post(mfa+'enroll',{},{'x-csrf-token':me.csrfToken})).status,409,'Fator ativo não pode ser substituído por novo cadastro');
 // Depois do MFA, o login do restaurante sozinho não gerencia mais.
 eq((await otherRest.get(staffBase)).status,404,'Isolamento: restaurante de controle continua sem acesso');
 const bare=browser('portal-sem-gerente');await login(bare,'piloto-ficticio','rst_piloto');
 const bareList=await bare.get(staffBase);
 eq(bareList.data.managerRequired,true,'Portal passa a exigir gerente com MFA');
 eq((await bare.post(staffBase,{displayName:'Intruso Teste',role:'MANAGER',pin:'482915'},{'x-csrf-token':bareList.data.csrfToken})).status,403,'Portal sozinho não cria funcionário após MFA');
 const withMgr=await pc.get(staffBase);eq(withMgr.data.canManage,true,'Portal + gerente com MFA no mesmo navegador gerencia');
 const phoneDevice=await pairDevice(phone,'Celular salão',withMgr.data.staffCsrfToken);
 const tabletDevice=await pairDevice(tablet,'Tablet cozinha',(await pc.get(staffBase)).data.staffCsrfToken);
 const cashDevice=await pairDevice(cash,'Caixa balcão',(await pc.get(staffBase)).data.staffCsrfToken);
 eq((await staffLogin(phone,'Garçom Teste')).status,201,'Garçom inicia turno no celular');
 const waiterMe=(await phone.get('/api/v1/vertice/staff/me')).data;
 ok(waiterMe.permissions.includes('CREATE_ORDER')&&!waiterMe.permissions.includes('EDIT_MENU')&&!waiterMe.permissions.includes('MANAGE_STAFF'),'Garçom só recebe funções de salão',waiterMe.permissions);
 eq((await phone.get(mfa+'status')).status,403,'MFA é exclusivo de gerente');
 eq((await staffLogin(tablet,'Cozinha Teste')).status,201,'Cozinha inicia turno no tablet');
 eq((await staffLogin(cash,'Caixa Teste')).status,201,'Caixa inicia turno com o PIN redefinido');
 st=await adminState();
 eq(st.managerReady,true,'Admin mostra "Gerente MFA e aparelho: prontos"');
 // Novo turno do gerente: MFA exigido de novo; código de recuperação funciona uma única vez.
 await pc.post('/api/v1/vertice/staff/logout',{},{'x-csrf-token':me.csrfToken});
 eq((await staffLogin(pc,'Gerente Teste')).status,201,'Gerente inicia novo turno');
 me=(await pc.get('/api/v1/vertice/staff/me')).data;eq(me.managerMfaVerified,false,'Novo turno exige MFA de novo');
 eq((await pc.post(mfa+'verify',{code:firstCode},{'x-csrf-token':me.csrfToken})).status,401,'Mesmo código TOTP não pode ser reutilizado (anti-replay)');
 eq((await pc.post(mfa+'recover',{code:recovery[0]},{'x-csrf-token':me.csrfToken})).status,200,'Código de recuperação verifica o turno');
 await pc.post('/api/v1/vertice/staff/logout',{},{'x-csrf-token':me.csrfToken});await staffLogin(pc,'Gerente Teste');me=(await pc.get('/api/v1/vertice/staff/me')).data;
 eq((await pc.post(mfa+'recover',{code:recovery[0]},{'x-csrf-token':me.csrfToken})).status,401,'Código de recuperação usado não vale de novo');
 eq((await pc.post(mfa+'verify',{code:totp(enroll.data.secret,1)},{'x-csrf-token':me.csrfToken})).status,429,'6ª tentativa de segundo fator em 15 minutos bloqueada (limite de 5)');
 await run("DELETE FROM security_rate_limits WHERE scope='staff-mfa-proof'"); // simula a janela de 15 minutos passando
 eq((await pc.post(mfa+'verify',{code:totp(enroll.data.secret,1)},{'x-csrf-token':me.csrfToken})).status,200,'Após a janela, o próximo código TOTP verifica o turno');
 me=(await pc.get('/api/v1/vertice/staff/me')).data;eq(me.managerMfaVerified,true,'Gerente verificado para configurar');
 const mgrCsrf=me.csrfToken;

 // ---------- Etapa 7: cardápio e cadeiras ----------
 step('E7','Categorias, produtos, preços e cadeiras pelo gerente com MFA');
 const menu='/api/v1/restaurant/vertice/menu';
 const bareMenu=await bare.get(menu);eq(bareMenu.data.canEdit,false,'Portal sem gerente vê cardápio só para consulta');
 eq((await bare.post(menu+'/categories',{name:'Indevida',position:1,visible:true},{'x-csrf-token':bareMenu.data.csrfToken})).code,'CATALOG_STAFF_REQUIRED','Portal sem gerente não edita cardápio');
 const m0=await pc.get(menu);eq(m0.data.canEdit,true,'Gerente com MFA no mesmo navegador edita cardápio');
 const mh={'x-csrf-token':m0.data.csrfToken,'x-staff-csrf-token':m0.data.staffCsrfToken};
 const cats={};
 for(const [i,name] of ['Entradas','Pratos principais','Bebidas'].entries()){const c=await pc.post(menu+'/categories',{name,position:i+1,visible:true},mh);eq(c.status,201,'Categoria '+name,c.data);cats[name]=c.data.id;}
 const products=[['Bruschetta Teste','Entradas',2490,'AVAILABLE'],['Prato Executivo Teste','Pratos principais',4990,'AVAILABLE'],['Massa Teste','Pratos principais',4200,'AVAILABLE'],['Suco Teste','Bebidas',990,'AVAILABLE'],['Sobremesa Teste','Entradas',1850,'SOLD_OUT']];
 const prod={};
 for(const [i,[name,cat,price,availability]] of products.entries()){
  const p=await pc.post(menu+'/products',{categoryId:cats[cat],name,description:'Item fictício do piloto',priceCents:price,photoUrl:null,availability,position:i+1},mh);
  eq(p.status,201,'Produto '+name+' R$ '+(price/100).toFixed(2),p.data);prod[name]=p.data.id;
 }
 eq((await pc.post(menu+'/products',{categoryId:cats.Bebidas,name:'Preço inválido',description:'',priceCents:-1,photoUrl:null,availability:'AVAILABLE',position:9},mh)).status,422,'Preço negativo recusado');
 eq((await pc.post(menu+'/products',{categoryId:cats.Bebidas,name:'Foto http',description:'',priceCents:100,photoUrl:'http://exemplo.example/a.png',availability:'AVAILABLE',position:9},mh)).status,422,'Foto sem HTTPS recusada');
 const otherMenu=await otherRest.get(menu);ok(otherMenu.status===404,'Restaurante de controle não acessa o cardápio do piloto',otherMenu);
 const ops='/api/v1/vertice/operation/';
 const seats=await pc.get(ops+'seats');eq(seats.status,200,'Gerente vê "Cadeiras por mesa" com Pedidos ainda desligado',seats.data);
 eq(seats.data.tables.length,4,'Quatro mesas listadas');
 for(const [label,count] of [['01',2],['02',4],['03',6]]){
  const row=seats.data.tables.find(t=>t.id===T(label).tid);
  const s=await pc.patch(ops+'seats/'+T(label).tid,{seatCount:count,revision:row.revision,reason:'Piloto de homologação — etapa 7'},{'x-csrf-token':mgrCsrf});
  eq(s.status,200,'Mesa '+label+' com '+count+' cadeiras',s.data);
 }
 eq((await phone.get(ops+'seats')).status,403,'Garçom não configura cadeiras');

 // ---------- Etapas 8 e 9: Pedidos + KDS ----------
 step('E8-9','Sem ocupações/comandas abertas, ativar Pedidos e comandas + KDS juntos');
 const g1=browser('cliente-bloqueio');await g1.post('/api/v1/public/tags/'+T('04').pub+'/open',{});
 eq((await patchModules(flags({menu:true,staff:true,orders:true,kds:true}),'Piloto — com mesa aberta')).code,'MODULE_OCCUPANCIES_OPEN','Ativação recusada com ocupação aberta');
 await pc.post('/api/v1/restaurant/tables/'+T('04').tid+'/release',{reason:'Encerrar teste'});
 st=await adminState();eq(st.occupied,false,'Ocupações abertas: não');eq(st.openChecks,false,'Comandas abertas: não');
 r=await patchModules(flags({menu:true,staff:true,orders:true,kds:true}),'Piloto de homologação — etapa 9');
 eq(r.status,200,'Pedidos e comandas + KDS ativados',r.data);

 // ---------- Etapa 10: setores, etapas e aprovação NFC ----------
 step('E10','Setores, etapas de produção e aprovação de pedidos NFC');
 const os=await pc.get('/api/v1/vertice/orders/settings');eq(os.status,200,'Configuração de pedidos disponível ao gerente');
 eq((await phone.patch('/api/v1/vertice/orders/settings',{orderMode:'BOTH',nfcNeedsApproval:true,revision:os.data.revision},{'x-csrf-token':waiterMe.csrfToken})).status,403,'Garçom não altera configuração');
 r=await pc.patch('/api/v1/vertice/orders/settings',{orderMode:'BOTH',nfcNeedsApproval:true,revision:os.data.revision},{'x-csrf-token':mgrCsrf});
 eq(r.status,200,'Origem garçom + NFC, com aprovação do NFC',r.data);
 const kitchen='/api/v1/vertice/kitchen/';
 const ks=await pc.get(kitchen+'settings');eq(ks.status,200,'Configuração do KDS disponível',ks.data);
 const flow=[{label:'Recebido',state:'RECEIVED'},{label:'Em preparo',state:'IN_PREPARATION'},{label:'Pronto',state:'READY'}];
 const hot='vks_'+crypto.randomUUID(),bar='vks_'+crypto.randomUUID();
 const assignments={[prod['Bruschetta Teste']]:hot,[prod['Prato Executivo Teste']]:hot,[prod['Massa Teste']]:hot,[prod['Suco Teste']]:bar,[prod['Sobremesa Teste']]:hot};
 eq((await pc.patch(kitchen+'settings',{revision:ks.data.revision,config:{mode:'SECTORS',flow,stations:[{id:bar,name:'Bar',flow:flow.slice(1)}],assignments:{}}},{'x-csrf-token':mgrCsrf})).status,422,'Fluxo sem etapa inicial recusado (mínimo de 3 etapas)');
 r=await pc.patch(kitchen+'settings',{revision:ks.data.revision,config:{mode:'SECTORS',flow,stations:[{id:hot,name:'Cozinha quente',flow},{id:bar,name:'Bar',flow:[{label:'Recebido',state:'RECEIVED'},{label:'Montagem',state:'IN_PREPARATION'},{label:'Pronto',state:'READY'}]}],assignments}},{'x-csrf-token':mgrCsrf});
 eq(r.status,200,'Setores Cozinha quente e Bar com etapas próprias',r.data);

 // ---------- Etapa 11: pedidos, rodadas, aprovação, cancelamento, transferência, concorrência ----------
 step('E11','Pedidos NFC e garçom, aprovação, rodadas, cancelamento, transferências, concorrência e idempotência');
 const guest=browser('cliente-mesa02');
 eq((await guest.post('/api/v1/public/tags/'+T('02').pub+'/open',{})).status,200,'Cliente abre a Mesa 02 pela tag');
 const pub=p=>'/api/v1/public/tags/'+T('02').pub+'/vertice/'+p;
 const publicMenu=await guest.get(pub('menu'));eq(publicMenu.status,200,'Cardápio público aberto pela tag');
 ok(JSON.stringify(publicMenu.data).includes('Sobremesa Teste'),'Produto esgotado continua visível no cardápio');
 const gctx=await guest.get(pub('orders/context'));eq(gctx.status,200,'Contexto de pedido NFC',gctx.data);
 const item=(name,q=1,seat=null,rev=1)=>({productId:prod[name],productRevision:rev,quantity:q,seatNumber:seat,note:''});
 const nfcRound={idempotencyKey:key('nfc-round'),expectedVersion:gctx.data.expectedVersion,occupancyRef:gctx.data.occupancyRef,items:[item('Bruschetta Teste',2),item('Suco Teste',2)]};
 eq((await guest.post(pub('orders/rounds'),nfcRound)).status,403,'Pedido NFC sem CSRF recusado');
 const dup=await Promise.all([guest.post(pub('orders/rounds'),nfcRound,{'x-csrf-token':gctx.data.csrfToken}),guest.post(pub('orders/rounds'),nfcRound,{'x-csrf-token':gctx.data.csrfToken})]);
 ok(dup.map(x=>x.status).sort().join()==='200,201','Dois envios simultâneos do mesmo pedido NFC criam uma única rodada',dup.map(x=>[x.status,x.data]));
 eq(dup[0].data.roundId,dup[1].data.roundId,'Mesma rodada devolvida no reenvio (idempotência)');
 eq(dup[0].data.totalCents,2*2490+2*990,'Total do pedido NFC calculado com preço do servidor');
 const soldOut=await guest.post(pub('orders/rounds'),{...nfcRound,idempotencyKey:key('nfc-soldout'),items:[item('Sobremesa Teste',1)]},{'x-csrf-token':gctx.data.csrfToken});
 ok(soldOut.status>=400&&soldOut.status<500,'Produto esgotado não aceita pedido',soldOut);
 // KDS só recebe depois da aprovação.
 let kq=await tablet.get(kitchen+'queue');eq(kq.status,200,'Cozinha vê o KDS');
 eq(kq.data.items.length,0,'Pedido NFC pendente de aprovação não chega à cozinha');
 const aq=await phone.get('/api/v1/vertice/orders/actions/queue');eq(aq.data.pendingRounds.length,1,'Garçom vê o pedido NFC aguardando aprovação');
 const pend=aq.data.pendingRounds[0],approve={idempotencyKey:key('approve'),expectedRevision:pend.expectedRevision};
 const appr=await Promise.all([phone.post('/api/v1/vertice/orders/rounds/'+pend.id+'/approve',approve,{'x-csrf-token':waiterMe.csrfToken}),phone.post('/api/v1/vertice/orders/rounds/'+pend.id+'/approve',approve,{'x-csrf-token':waiterMe.csrfToken})]);
 ok(appr.map(x=>x.status).sort().join()==='200,201','Aprovação dupla simultânea registra uma única aprovação',appr.map(x=>[x.status,x.data]));
 kq=await tablet.get(kitchen+'queue');eq(kq.data.items.length,2,'Após aprovação, 2 itens chegam ao KDS');
 const stations=new Set(kq.data.items.map(i=>i.stationName));ok(stations.has('Cozinha quente')&&stations.has('Bar'),'Itens separados por setor',[...stations]);
 ok(!('unitPriceCents' in kq.data.items[0]),'KDS não mostra preços');
 // Rodada do garçom com cadeiras + concorrência de versão.
 const sp='/api/v1/vertice/orders/tables/'+T('02').tid+'/';
 const wctx=await phone.get(sp+'context');eq(wctx.status,200,'Garçom abre a comanda da Mesa 02');eq(wctx.data.seatCount,4,'Comanda mostra 4 cadeiras configuradas');
 const wr=(k,items,v=wctx.data.expectedVersion)=>({idempotencyKey:key(k),expectedVersion:v,occupancyRef:wctx.data.occupancyRef,items});
 eq((await phone.post(sp+'rounds',wr('seat-bad',[item('Massa Teste',1,7)]),{'x-csrf-token':waiterMe.csrfToken})).status,422,'Cadeira inexistente (7 de 4) recusada');
 const race=await Promise.all([phone.post(sp+'rounds',wr('race-a',[item('Prato Executivo Teste',1,1)]),{'x-csrf-token':waiterMe.csrfToken}),phone.post(sp+'rounds',wr('race-b',[item('Massa Teste',1,2)]),{'x-csrf-token':waiterMe.csrfToken})]);
 ok(race.map(x=>x.status).sort().join()==='201,409','Duas rodadas concorrentes sobre a mesma versão: uma entra, a outra pede atualização',race.map(x=>[x.status,x.code]));
 const w2ctx=await phone.get(sp+'context');
 const second=await phone.post(sp+'rounds',{idempotencyKey:key('round-2'),expectedVersion:w2ctx.data.expectedVersion,occupancyRef:w2ctx.data.occupancyRef,items:[item('Massa Teste',1,2),item('Suco Teste',1,3)]},{'x-csrf-token':waiterMe.csrfToken});
 eq(second.status,201,'Segunda rodada do garçom com cadeiras 2 e 3',second.data);
 eq(await n("SELECT count(*) AS n FROM vertice_check_rounds r JOIN vertice_checks c ON c.id=r.check_id WHERE c.restaurant_id='rst_piloto'"),3,'Comanda da Mesa 02 com 3 rodadas (NFC + 2 garçom)');
 // Cancelamento em preparo.
 kq=await tablet.get(kitchen+'queue');
 const massa=kq.data.items.find(i=>i.productName==='Massa Teste'||i.name==='Massa Teste');ok(massa,'Massa no KDS',kq.data.items.map(i=>i.productName??i.name));
 const adv=(it,k)=>tablet.post(kitchen+'items/'+it.id+'/advance',{expectedRevision:it.revision,idempotencyKey:key(k)},{'x-csrf-token':tabletMe.csrfToken});
 const tabletMe=(await tablet.get('/api/v1/vertice/staff/me')).data;
 const mp=await adv(massa,'massa-prep');eq(mp.status,201,'Cozinha coloca Massa em preparo');eq(mp.data.state,'IN_PREPARATION','Estado em preparo');
 const cq=await phone.get('/api/v1/vertice/orders/actions/queue');const cMassa=cq.data.cancellableItems.find(i=>i.id===massa.id);ok(cMassa,'Item em preparo aparece para cancelamento');
 const cancelBody={idempotencyKey:key('cancel'),expectedRevision:cMassa.expectedRevision,reason:'Cliente desistiu (teste)'};
 eq((await phone.post('/api/v1/vertice/orders/items/'+massa.id+'/cancel',{...cancelBody,reason:''},{'x-csrf-token':waiterMe.csrfToken})).status,422,'Cancelamento sem motivo recusado');
 const cc=await Promise.all([phone.post('/api/v1/vertice/orders/items/'+massa.id+'/cancel',cancelBody,{'x-csrf-token':waiterMe.csrfToken}),phone.post('/api/v1/vertice/orders/items/'+massa.id+'/cancel',cancelBody,{'x-csrf-token':waiterMe.csrfToken})]);
 ok(cc.map(x=>x.status).sort().join()==='200,201','Cancelamento duplicado simultâneo aplicado uma vez',cc.map(x=>[x.status,x.code]));
 eq((await first('SELECT state FROM vertice_order_items WHERE id=?',massa.id)).state,'CANCELLED','Massa cancelada');
 eq((await tablet.post(kitchen+'items/'+massa.id+'/advance',{expectedRevision:mp.data.revision,idempotencyKey:key('massa-ready')},{'x-csrf-token':tabletMe.csrfToken})).status,409,'Cozinha não avança item cancelado');
 // Transferências: item para outra mesa e mesa inteira para mesa livre.
 const guest3=browser('cliente-mesa03');eq((await guest3.post('/api/v1/public/tags/'+T('03').pub+'/open',{})).status,200,'Cliente abre a Mesa 03 pela tag');
 const tp='/api/v1/vertice/orders/transfers';
 eq((await phone.get(tp)).status,403,'Garçom sem permissão de transferência (padrão)');
 const perm=await pc.get(ops+'permissions');eq(perm.status,200,'Gerente vê permissões da equipe');
 const grant=await pc.patch(ops+'permissions',{staffId:ids['Garçom Teste'],permission:'TRANSFER_ITEMS',allowed:true,revision:perm.data.revision},{'x-csrf-token':mgrCsrf});
 eq(grant.status,200,'Gerente autoriza o Garçom Teste a transferir (exceção individual auditada)',grant.data);
 eq((await phone.get(tp)).status,200,'Garçom autorizado passa a ver transferências');
 let tv=(await phone.get(tp)).data;
 const src=tv.tables.find(t=>t.id===T('02').tid),dst=tv.tables.find(t=>t.id===T('03').tid);
 const pratoItem=tv.items.find(i=>i.origin==='WAITER'&&i.state!=='CANCELLED'&&(i.productName==='Prato Executivo Teste'||i.name==='Prato Executivo Teste'))??tv.items.find(i=>i.origin==='WAITER'&&i.state!=='CANCELLED');
 const moveItem={kind:'ITEM',sourceCheckId:src.checkId,destinationTableId:T('03').tid,destinationOccupancyId:dst.occupancyId,sourceRevision:src.revision,destinationRevision:dst.revision,sourceSeat:null,destinationSeat:1,itemId:pratoItem.id,idempotencyKey:key('transfer-item'),reason:'Cliente mudou de mesa (teste)'};
 const nfcItem=tv.items.find(i=>i.origin==='NFC');
 eq((await phone.post(tp,{...moveItem,itemId:nfcItem.id},{'x-csrf-token':waiterMe.csrfToken})).status,409,'Item pedido por NFC não é transferido individualmente para outra mesa');
 const moved=await phone.post(tp,moveItem,{'x-csrf-token':waiterMe.csrfToken});eq(moved.status,201,'Item transferido da Mesa 02 para a cadeira 1 da Mesa 03',moved.data);
 eq((await phone.post(tp,moveItem,{'x-csrf-token':waiterMe.csrfToken})).status,200,'Reenvio da transferência é idempotente');
 eq((await phone.post(tp,{...moveItem,destinationSeat:2},{'x-csrf-token':waiterMe.csrfToken})).code,'IDEMPOTENCY_CONFLICT','Mesma chave com conteúdo diferente recusada');
 tv=(await phone.get(tp)).data;const t3=tv.tables.find(t=>t.id===T('03').tid);
 const whole={kind:'TABLE',sourceCheckId:t3.checkId,destinationTableId:T('04').tid,destinationOccupancyId:null,sourceRevision:t3.revision,destinationRevision:0,sourceSeat:null,destinationSeat:null,itemId:null,idempotencyKey:key('transfer-table'),reason:'Troca de mesa (teste)'};
 eq((await phone.post(tp,whole,{'x-csrf-token':waiterMe.csrfToken})).status,201,'Mesa 03 inteira transferida para a Mesa 04 livre');
 eq((await guest3.get('/api/v1/public/tags/'+T('03').pub+'/vertice/orders/context')).status,410,'Sessão NFC antiga revogada após troca de mesa');
 const prices=await all("SELECT unit_price_cents AS p FROM vertice_order_items WHERE id=?",pratoItem.id);eq(prices[0].p,4990,'Preço do item preservado após transferências');
 // Isolamento entre restaurantes em pedidos.
 eq((await phone.get('/api/v1/vertice/orders/tables/'+tags['rst_controle:01'].tid+'/context')).status>=400,true,'Garçom do piloto não abre comanda de mesa do restaurante de controle');

 // ---------- Etapa 12: fechamento básico ----------
 step('E12','Fechamento básico pelo caixa (sem caixa avançado)');
 const fb='/api/v1/vertice/finance/basic/';
 const cashMe=(await cash.get('/api/v1/vertice/staff/me')).data;
 let fq=await cash.get(fb+'queue');eq(fq.status,200,'Caixa vê a fila de fechamento',fq.data);
 let occ2=fq.data.occupancies.find(o=>o.tableId===T('02').tid);
 ok(occ2.pendingItems>0,'Mesa 02 tem itens ainda em produção');
 const settle=(o,amount,k)=>({occupancyId:o.occupancyId,tableId:o.tableId,expectedRevision:o.revision,amountCents:amount,paymentMethod:'PIX',idempotencyKey:k});
 eq((await cash.post(fb+'settle',settle(occ2,occ2.balanceCents,key('early')),{'x-csrf-token':cashMe.csrfToken})).status,409,'Fechamento bloqueado com itens em produção');
 for(let guard=0;guard<10;guard++){
  kq=await tablet.get(kitchen+'queue');const open=kq.data.items.filter(i=>i.state!=='READY'&&i.state!=='CANCELLED');
  if(!open.length)break;for(const it of open)await adv(it,'adv-'+it.id.slice(-6)+'-'+guard);
 }
 fq=await cash.get(fb+'queue');occ2=fq.data.occupancies.find(o=>o.tableId===T('02').tid);
 eq(occ2.pendingItems,0,'Todos os itens da Mesa 02 prontos (entrega presumida)');
 const sums=await first(`SELECT SUM(i.unit_price_cents*i.quantity) AS allCents,SUM(CASE WHEN i.state='CANCELLED' THEN 0 ELSE i.unit_price_cents*i.quantity END) AS liveCents
  FROM vertice_order_items i JOIN vertice_checks c ON c.id=i.current_check_id JOIN table_sessions s ON s.id=c.table_session_id WHERE s.id=?`,occ2.occupancyId);
 eq(occ2.balanceCents,sums.allCents,'Saldo da Mesa 02 = itens da comanda, inclusive o cancelado (cobrança intacta por padrão)');
 ok(sums.allCents>sums.liveCents,'Item cancelado continua cobrado por padrão (regra aprovada)');
 // Decisão do proprietário (02/12/2026): caixa ou gerente com MFA ajusta no fechamento básico.
 const cancelled=occ2.cancelledItems??[];eq(cancelled.length,1,'Fila do fechamento básico lista o item cancelado ainda cobrado');
 const ci=cancelled[0];eq(ci.chargedCents,4200,'Valor ainda cobrado do item cancelado (R$ 42,00)');
 const adjBody=(k,extra={})=>({checkId:occ2.checkId,kind:'CANCEL_ADJUSTMENT',itemId:ci.id,amountCents:ci.chargedCents,reason:'Massa cancelada, cliente não paga',expectedRevision:occ2.revision,idempotencyKey:k,...extra});
 eq((await phone.post(fb+'adjust',adjBody(key('adj-waiter')),{'x-csrf-token':waiterMe.csrfToken})).status,403,'Garçom não registra desconto');
 const reserveMe=(await noPortal.get('/api/v1/vertice/staff/me')).data;
 eq((await noPortal.post(fb+'adjust',adjBody(key('adj-nomfa')),{'x-csrf-token':reserveMe.csrfToken})).status,403,'Gerente sem MFA verificado não registra desconto');
 eq((await cash.post(fb+'adjust',adjBody(key('adj-noreason'),{reason:''}),{'x-csrf-token':cashMe.csrfToken})).status,422,'Desconto sem motivo recusado');
 eq((await cash.post(fb+'adjust',adjBody(key('adj-over'),{amountCents:ci.chargedCents+1}),{'x-csrf-token':cashMe.csrfToken})).status,409,'Desconto maior que o valor cobrado recusado');
 const live=await first("SELECT id FROM vertice_order_items WHERE current_check_id=? AND state<>'CANCELLED' LIMIT 1",occ2.checkId);
 eq((await cash.post(fb+'adjust',adjBody(key('adj-live'),{itemId:live.id}),{'x-csrf-token':cashMe.csrfToken})).status,409,'Item não cancelado não pode ser descontado por este fluxo');
 const ak=key('adj-ok');
 const adjPair=await Promise.all([cash.post(fb+'adjust',adjBody(ak),{'x-csrf-token':cashMe.csrfToken}),cash.post(fb+'adjust',adjBody(ak),{'x-csrf-token':cashMe.csrfToken})]);
 ok(adjPair.map(x=>x.status).sort().join()==='200,201','Caixa desconta o item cancelado; envio duplicado simultâneo aplicado uma vez',adjPair.map(x=>[x.status,x.code]));
 eq((await cash.post(fb+'adjust',adjBody(key('adj-again'),{expectedRevision:occ2.revision+1}),{'x-csrf-token':cashMe.csrfToken})).status,409,'Mesmo item não pode ser descontado duas vezes');
 eq(await n("SELECT count(*) AS n FROM vertice_financial_entries WHERE kind='CANCEL_ADJUSTMENT' AND item_id=?",ci.id),1,'Um único lançamento de ajuste, auditado no razão');
 fq=await cash.get(fb+'queue');occ2=fq.data.occupancies.find(o=>o.tableId===T('02').tid);
 eq(occ2.balanceCents,sums.liveCents,'Saldo agora sem o item cancelado');eq(occ2.cancelledItems.length,0,'Nada mais a descontar');
 eq((await cash.post(fb+'settle',settle(occ2,occ2.balanceCents-1,key('wrong')),{'x-csrf-token':cashMe.csrfToken})).status,409,'Valor diferente do saldo recusado');
 const sk=key('settle-02');
 const sett=await cash.post(fb+'settle',settle(occ2,occ2.balanceCents,sk),{'x-csrf-token':cashMe.csrfToken});eq(sett.status,201,'Mesa 02 quitada em PIX e encerrada',sett.data);
 eq((await cash.post(fb+'settle',settle(occ2,occ2.balanceCents,sk),{'x-csrf-token':cashMe.csrfToken})).status,200,'Reenvio do fechamento é idempotente');
 eq((await guest.get(pub('orders/context'))).status,410,'Sessão do cliente revogada após o fechamento');
 eq((await pc.post('/api/v1/restaurant/tables/'+T('04').tid+'/release',{reason:'Tentativa legado'})).code,'VERTICE_CHECK_OPEN','Liberação legada bloqueada com comanda aberta');

 const o4=(await cash.get(fb+'queue')).data.occupancies.find(o=>o.tableId===T('04').tid);
 eq(o4.pendingItems,0,'Mesa 04 sem produção pendente');eq(o4.balanceCents,4990,'Mesa 04 com o prato transferido (R$ 49,90)');
 eq((await cash.post(fb+'settle',settle(o4,4990,key('settle-04')),{'x-csrf-token':cashMe.csrfToken})).status,201,'Mesa 04 quitada e encerrada');
 st=await adminState();eq(st.occupied,false,'Nenhuma ocupação aberta após os fechamentos');eq(st.openChecks,false,'Nenhuma comanda aberta');
 eq(await n("SELECT SUM(signed_cents) AS n FROM vertice_financial_effects"),0,'Razão financeiro equilibrado');

 // ---------- Etapa 13: caixa avançado ----------
 step('E13','Caixa avançado: pagamentos parciais, estorno, cancelamento ajustado, divisão e fechamento');
 r=await patchModules(flags({menu:true,staff:true,orders:true,kds:true,billing:true}),'Piloto de homologação — etapa 13');eq(r.status,200,'Caixa avançado ativado',r.data);
 eq((await cash.post(fb+'adjust',{checkId:'vck_x',kind:'CANCEL_ADJUSTMENT'},{'x-csrf-token':cashMe.csrfToken})).status,404,'Com caixa avançado ligado, o ajuste é feito no caixa avançado (rota básica indisponível)');
 const guest1=browser('cliente-mesa01b');eq((await guest1.post('/api/v1/public/tags/'+T('01').pub+'/open',{})).status,200,'Cliente abre a Mesa 01');
 const sp1='/api/v1/vertice/orders/tables/'+T('01').tid+'/';
 const c1=await phone.get(sp1+'context');
 eq((await phone.post(sp1+'rounds',{idempotencyKey:key('fin-round'),expectedVersion:c1.data.expectedVersion,occupancyRef:c1.data.occupancyRef,items:[item('Prato Executivo Teste',2,1),item('Suco Teste',2,2),item('Bruschetta Teste',1,null)]},{'x-csrf-token':waiterMe.csrfToken})).status,201,'Pedido da Mesa 01: 2 pratos (cadeira 1) + 2 sucos (cadeira 2) + 1 entrada coletiva = R$ 144,50');
 const fin='/api/v1/vertice/finance/';
 const fqq=await cash.get(fin+'queue');eq(fqq.status,200,'Caixa avançado disponível ao caixa',fqq.data);
 const checkId=(await first("SELECT c.id FROM vertice_checks c JOIN table_sessions s ON s.id=c.table_session_id WHERE c.restaurant_id='rst_piloto' AND s.table_id=? AND c.closed_at IS NULL",T('01').tid)).id;
 const cp=fin+'checks/'+checkId;
 let s=(await cash.get(cp)).data;eq(s.balanceCents,14450,'Saldo inicial R$ 144,50');eq(s.collectiveCents,2490,'Consumo coletivo (sem cadeira) R$ 24,90');
 const entry=(kind,amountCents,k,extra={})=>({kind,amountCents,expectedRevision:s.revision,idempotencyKey:key(k),reason:'Operação de teste do piloto',...extra});
 const p1=entry('PAYMENT',5000,'pay1',{paymentMethod:'CARD'});
 const pp=await Promise.all([cash.post(cp+'/entries',p1,{'x-csrf-token':cashMe.csrfToken}),cash.post(cp+'/entries',p1,{'x-csrf-token':cashMe.csrfToken})]);
 ok(pp.map(x=>x.status).sort().join()==='200,201','Pagamento parcial duplicado simultâneo registrado uma vez',pp.map(x=>[x.status,x.code]));
 s=(await cash.get(cp)).data;eq(s.balanceCents,9450,'Saldo após R$ 50,00 no cartão');
 const rev=await cash.post(cp+'/entries',entry('PAYMENT_REVERSAL',1000,'rev1',{relatedEntryId:pp.find(x=>x.status===201).data.entryId}),{'x-csrf-token':cashMe.csrfToken});
 ok(rev.status===201||rev.status===403,'Estorno parcial: permitido ao caixa ou exige gerência',rev);
 evidence.refundActor=rev.status===201?'CAIXA (APPLY_REFUND padrão do perfil Caixa)':'GERENTE com MFA';
 if(rev.status===403){const r2=await pc.post(cp+'/entries',entry('PAYMENT_REVERSAL',1000,'rev1m',{relatedEntryId:pp.find(x=>x.status===201).data.entryId}),{'x-csrf-token':mgrCsrf});eq(r2.status,201,'Estorno feito pelo gerente com MFA',r2.data);}
 s=(await cash.get(cp)).data;eq(s.balanceCents,10450,'Saldo após estorno de R$ 10,00');
 // Cancelamento de um suco + ajuste
 const suco=s.items.find(i=>(i.productName??i.name)==='Suco Teste');
 const rawSuco=await first('SELECT revision FROM vertice_order_items WHERE id=?',suco.id);
 eq((await phone.post('/api/v1/vertice/orders/items/'+suco.id+'/cancel',{expectedRevision:rawSuco.revision,idempotencyKey:key('fin-cancel'),reason:'Suco não servido (teste)'},{'x-csrf-token':waiterMe.csrfToken})).status,201,'Sucos cancelados antes do preparo');
 s=(await cash.get(cp)).data;
 const adj=await cash.post(cp+'/entries',entry('CANCEL_ADJUSTMENT',1980,'adj',{itemId:suco.id}),{'x-csrf-token':cashMe.csrfToken});
 ok(adj.status===201||adj.status===403,'Ajuste do cancelamento',adj);
 if(adj.status===403){const a2=await pc.post(cp+'/entries',entry('CANCEL_ADJUSTMENT',1980,'adjm',{itemId:suco.id}),{'x-csrf-token':mgrCsrf});eq(a2.status,201,'Ajuste feito pelo gerente com MFA',a2.data);}
 s=(await cash.get(cp)).data;eq(s.balanceCents,8470,'Saldo após ajuste: R$ 84,70');
 eq((await cash.post(cp+'/close',{expectedRevision:s.revision,participants:2,idempotencyKey:key('close-early')},{'x-csrf-token':cashMe.csrfToken})).status,409,'Fechamento recusado com saldo e itens pendentes');
 const pr=(await tablet.get(kitchen+'queue')).data.items.filter(i=>i.state!=='READY');for(const it of pr)await adv(it,'f-'+it.id.slice(-6));
 const pr2=(await tablet.get(kitchen+'queue')).data.items.filter(i=>i.state!=='READY');for(const it of pr2)await adv(it,'f2-'+it.id.slice(-6));
 s=(await cash.get(cp)).data;
 eq((await cash.post(cp+'/entries',entry('PAYMENT',8470,'pay2',{paymentMethod:'CASH'}),{'x-csrf-token':cashMe.csrfToken})).status,201,'Pagamento final em dinheiro');
 s=(await cash.get(cp)).data;eq(s.balanceCents,0,'Saldo zerado');
 const close={expectedRevision:s.revision,participants:2,idempotencyKey:key('close')};
 const done=await cash.post(cp+'/close',close,{'x-csrf-token':cashMe.csrfToken});eq(done.status,201,'Comanda fechada com divisão por 2',done.data);
 eq(done.data.shares.reduce((a,b)=>a+b,0),2490,'Divisão exata do consumo coletivo entre 2 pessoas (R$ 24,90)',done.data.shares);
 ok(Math.max(...done.data.shares)-Math.min(...done.data.shares)<=1,'Partes diferem no máximo em 1 centavo',done.data.shares);
 eq((await cash.post(cp+'/close',close,{'x-csrf-token':cashMe.csrfToken})).status,200,'Reenvio do fechamento idempotente');
 eq(await n("SELECT count(*) AS n FROM table_sessions WHERE restaurant_id='rst_piloto' AND closed_at IS NULL"),0,'Mesa 01 encerrada');
 let immut=false;try{await run('UPDATE vertice_financial_entries SET amount_cents=0');}catch{immut=true;}
 ok(immut,'Lançamentos financeiros imutáveis no banco');

 // ---------- Etapa 14 (lógica): impressão manual por setor ----------
 step('E14','Impressão manual por setor (somente lógica; impressão física exige operador)');
 r=await patchModules(flags({menu:true,staff:true,orders:true,kds:true,billing:true,manualPrint:true}),'Piloto de homologação — etapa 14');eq(r.status,200,'Impressão manual ativada',r.data);
 const guestP=browser('cliente-impressao');await guestP.post('/api/v1/public/tags/'+T('03').pub+'/open',{});
 const sp3='/api/v1/vertice/orders/tables/'+T('03').tid+'/';const c3=await phone.get(sp3+'context');
 const pRound=await phone.post(sp3+'rounds',{idempotencyKey:key('print-round'),expectedVersion:c3.data.expectedVersion,occupancyRef:c3.data.occupancyRef,items:[item('Bruschetta Teste',1,1),item('Suco Teste',1,1)]},{'x-csrf-token':waiterMe.csrfToken});
 eq(pRound.status,201,'Pedido para impressão');
 const pb='/api/v1/vertice/print/';
 eq((await tablet.post(pb+'jobs/sync',{},{'x-csrf-token':tabletMe.csrfToken})).status,200,'Fila de impressão sincronizada');
 const jobs=(await tablet.get(pb+'jobs')).data.jobs.filter(j=>j.roundId===pRound.data.roundId);
 eq(jobs.length,2,'Um ticket por setor (Cozinha quente e Bar)');
 ok(jobs.every(j=>j.ticket.every(t=>!('priceCents' in t))),'Ticket de produção sem preços');
 const ps=await pc.get(pb+'settings');eq(ps.status,200,'Gerente vê impressoras por setor',ps.data);
 const profiles=Object.fromEntries(jobs.map(j=>[j.stationKey,{preferred:'Impressora '+j.stationKey.slice(0,6),backup:'Reserva balcão'}]));
 eq((await tablet.patch(pb+'settings',{revision:ps.data.revision??0,profiles},{'x-csrf-token':tabletMe.csrfToken})).status,403,'Cozinha não configura impressoras');
 const pset=await pc.patch(pb+'settings',{revision:ps.data.revision??0,profiles},{'x-csrf-token':mgrCsrf});eq(pset.status,200,'Impressora preferencial e reserva por setor configuradas',pset.data);
 const pa={idempotencyKey:key('print'),action:'PRINT',printerSlot:'PREFERRED'};
 const at1=await tablet.post(pb+'jobs/'+jobs[0].id+'/attempts',pa,{'x-csrf-token':tabletMe.csrfToken});eq(at1.status,201,'Tentativa manual registrada',at1.data);
 eq((await tablet.post(pb+'jobs/'+jobs[0].id+'/attempts',pa,{'x-csrf-token':tabletMe.csrfToken})).status,200,'Reenvio da tentativa idempotente');
 eq((await tablet.post(pb+'attempts/'+at1.data.attemptId+'/events',{eventType:'PRINT_UI_OPENED'},{'x-csrf-token':tabletMe.csrfToken})).status,201,'Diálogo de impressão aberto registrado');
 eq((await tablet.post(pb+'attempts/'+at1.data.attemptId+'/events',{eventType:'PRINT_MANUAL_CONFIRMED'},{'x-csrf-token':tabletMe.csrfToken})).status,201,'Operador confirma impressão manual');

 // ---------- Integridade geral ----------
 step('FIM','Integridade, isolamento e privacidade');
 eq((await all('PRAGMA foreign_key_check')).length,0,'Nenhuma violação de chave estrangeira');
 eq(await n("SELECT count(*) AS n FROM vertice_staff_members WHERE restaurant_id='rst_controle'"),0,'Restaurante de controle sem equipe');
 eq(await n("SELECT count(*) AS n FROM vertice_order_items WHERE restaurant_id='rst_controle'"),0,'Restaurante de controle sem pedidos');
 const auditDump=JSON.stringify(await all('SELECT * FROM vertice_staff_audit'))+JSON.stringify(await all('SELECT * FROM audit_logs'));
 ok(!Object.values(pins).some(p=>auditDump.includes(p))&&!auditDump.includes(enroll.data.secret)&&!recovery.some(c=>auditDump.includes(c)),'Auditoria sem PIN, chave TOTP ou códigos de recuperação');
 evidence.finishedAt=new Date().toISOString();evidence.result='PASS';
 evidence.counts={staff:await n('SELECT count(*) AS n FROM vertice_staff_members'),devices:await n('SELECT count(*) AS n FROM vertice_staff_devices'),rounds:await n('SELECT count(*) AS n FROM vertice_check_rounds'),items:await n('SELECT count(*) AS n FROM vertice_order_items'),closures:await n('SELECT count(*) AS n FROM vertice_financial_closures'),staffAudit:await n('SELECT count(*) AS n FROM vertice_staff_audit')};
 console.log('\nPASS simulação do piloto: '+evidence.checks+' verificações em '+evidence.steps.length+' etapas.');
}catch(e){
 evidence.result='FAIL';evidence.failure={step:current?.id,message:String(e?.message??e)};
 console.error('\nFAIL em '+(current?.id??'?')+': '+(e?.message??e));process.exitCode=1;
}finally{
 const out=process.env.VERTICE_PILOT_EVIDENCE;
 if(out){mkdirSync(dirname(out),{recursive:true});writeFileSync(out,JSON.stringify(evidence,null,1));}
 if(proxy)await proxy.dispose();rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});
}
