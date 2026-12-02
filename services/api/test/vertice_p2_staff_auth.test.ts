/** Vértice P2 — login individual da equipe, pareamento de aparelho, bloqueio de PIN e revogação.
 * Executa o Worker real (bundle esbuild) sobre SQLite em memória com TODAS as migrations.
 * Dados 100% sintéticos; nenhuma chamada à Cloudflare ou D1 remoto.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {readdirSync,readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {build} from 'esbuild';
import {canStaffPerform} from '../src/verticeStaffSeats.ts';

// Caminho de arquivo portátil (Linux no CI, Windows no desenvolvimento).
const srcPath=(file:string)=>decodeURIComponent(new URL('../src/'+file,import.meta.url).pathname).replace(/^\/([A-Za-z]:)/,'$1');
async function load(file:string){
 const out=await build({entryPoints:[srcPath(file)],bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent'});
 return import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'));
}
const {
 createPairingCode,normalizePairingCode,normalizeNewStaff,normalizeStaffPatch,
 isPinLocked,effectivePermissionOverrides,PIN_MAX_FAILURES
}=await load('verticeStaffAuth.ts') as typeof import('../src/verticeStaffAuth.ts');

// ---------- Regras puras ----------
test('Vértice P2 auth: código de pareamento curto, sem caracteres ambíguos e normalizável',()=>{
 const seen=new Set<string>();
 for(let i=0;i<200;i++){
  const code=createPairingCode();
  assert.match(code,/^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{5}-[23456789ABCDEFGHJKMNPQRSTVWXYZ]{5}$/);
  seen.add(code);
 }
 assert.ok(seen.size>195,'códigos devem ser aleatórios');
 // Bytes >=240 são descartados (sem viés de módulo): só o primeiro byte de cada lote é aproveitado.
 assert.equal(createPairingCode(n=>Uint8Array.from({length:n},(_,i)=>i===0?0:250)),'22222-22222');
 assert.equal(normalizePairingCode(' abcde fghjk '),'ABCDE-FGHJK');
 assert.equal(normalizePairingCode('ABCDE-FGHJK'),'ABCDE-FGHJK');
 for(const bad of ['ABCDE-FGHJ','ABCDE-FGHJ0','ABCDE-FGHJI',123,null,'<script>'])
  assert.equal(normalizePairingCode(bad),null);
});
test('Vértice P2 auth: cadastro de funcionário valida nome, cargo e PIN',()=>{
 assert.deepEqual(normalizeNewStaff({displayName:'  Ana   Souza ',role:'WAITER',pin:'482915'}),
  {displayName:'Ana Souza',role:'WAITER',pin:'482915'});
 for(const bad of [
  {displayName:'A',role:'WAITER',pin:'482915'},
  {displayName:'<b>Ana</b>',role:'WAITER',pin:'482915'},
  {displayName:'Ana',role:'ADMIN',pin:'482915'},
  {displayName:'Ana',role:'WAITER',pin:'111111'},
  {displayName:'Ana',role:'WAITER',pin:'1234'},
  null,[]
 ])assert.equal(normalizeNewStaff(bad),null);
 assert.deepEqual(normalizeStaffPatch({status:'DISABLED',revision:2}),{status:'DISABLED',revision:2});
 assert.equal(normalizeStaffPatch({revision:2}),null);
 assert.equal(normalizeStaffPatch({status:'DELETED',revision:2}),null);
 assert.equal(normalizeStaffPatch({role:'MANAGER'}),null);
});
test('Vértice P2 auth: bloqueio temporal e permissões do banco nunca vencem a trava financeira',()=>{
 assert.equal(isPinLocked('2026-11-26T12:15:00.000Z','2026-11-26T12:00:00.000Z'),true);
 assert.equal(isPinLocked('2026-11-26T12:00:00.000Z','2026-11-26T12:00:00.000Z'),false);
 assert.equal(isPinLocked(null,'2026-11-26T12:00:00.000Z'),false);
 const perms=effectivePermissionOverrides(
  [{permission:'APPLY_REFUND',allowed:1},{permission:'PRINT_ORDER',allowed:1},{permission:'HACK',allowed:1}],
  [{permission:'CREATE_ORDER',allowed:0},{permission:'PRINT_ORDER',allowed:0}]);
 assert.deepEqual(perms,{APPLY_REFUND:true,PRINT_ORDER:false,CREATE_ORDER:false});
 const waiter={role:'WAITER' as const,active:true,deviceAuthorized:true,managerMfaVerified:false,permissions:perms};
 assert.equal(canStaffPerform(waiter,'APPLY_REFUND'),false);
 assert.equal(canStaffPerform(waiter,'CREATE_ORDER'),false);
});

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

test('Vértice P2 auth: módulo OFF não expõe nada e não lê nem grava equipe',async()=>{
 const r=await call('GET','/api/v1/restaurant/vertice/staff',{portal:'a'});
 assert.equal(r.status,404);assert.equal(r.data.error.code,'VERTICE_STAFF_NOT_AVAILABLE');
 const roster=await call('GET','/api/v1/vertice/staff/roster');
 assert.equal(roster.status,401);assert.equal(roster.data.error.code,'STAFF_DEVICE_REQUIRED');
 const anon=await call('GET','/api/v1/restaurant/vertice/staff');
 assert.equal(anon.status,401);
 const evil=await worker.fetch(new Request(ORIGIN+'/api/v1/vertice/staff/login',{method:'POST',
  headers:{origin:'https://evil.invalid'},body:'{}'}),env,ctx);
 assert.equal(evil.status,403);
 assert.equal((sqlite.prepare('SELECT count(*) AS n FROM vertice_staff_members').get() as any).n,0);
});

test('Vértice P2 auth: fluxo completo — cadastro, pareamento, PIN, bloqueio, recuperação, revogação',async()=>{
 enableStaff('a',1);
 // Sem pepper o servidor recusa cadastrar (fail-closed).
 const noPepper=await call('POST','/api/v1/restaurant/vertice/staff',{portal:'a',body:{displayName:'Ana',role:'WAITER',pin:'482915'}});
 assert.equal(noPepper.status,503);assert.equal(noPepper.data.error.code,'STAFF_AUTH_NOT_CONFIGURED');
 env.STAFF_PIN_PEPPER=PEPPER;
 assert.equal((await call('POST','/api/v1/restaurant/vertice/staff',{portal:'a',body:{displayName:'Ana',role:'ROOT',pin:'482915'}})).status,422);
 const ana=await call('POST','/api/v1/restaurant/vertice/staff',{portal:'a',body:{displayName:'Ana',role:'WAITER',pin:'482915'}});
 assert.equal(ana.status,201);
 const portalMe=await call('GET','/api/v1/restaurant/vertice/staff',{portal:'a'});
 assert.equal(portalMe.data.csrfToken,sha('vertice-csrf:v1:restaurant-staff-management:portal-token-a'));
 const csrfBody={displayName:'Não criar',role:'WAITER',pin:'482915'};
 for(const csrf of [null,'0'.repeat(64),sha('vertice-csrf:v1:restaurant-staff-management:portal-token-b')]){
  const denied=await call('POST','/api/v1/restaurant/vertice/staff',{portal:'a',body:csrfBody,csrf});
  assert.equal(denied.status,403);assert.equal(denied.data.error.code,'CSRF_FAILED');
 }
 assert.equal((await call('POST','/api/v1/restaurant/vertice/staff',{portal:'a',body:csrfBody,site:'cross-site'})).status,403);
 assert.equal((await call('GET','/api/v1/restaurant/vertice/staff',{portal:'a'})).data.staff.length,1);
 const gil=await call('POST','/api/v1/restaurant/vertice/staff',{portal:'a',body:{displayName:'Gil',role:'MANAGER',pin:'739104'}});
 assert.equal(gil.status,201);
 const stored=sqlite.prepare('SELECT pin_hash,pin_salt FROM vertice_staff_members WHERE id=?').get(ana.data.id) as any;
 assert.ok(stored.pin_hash.startsWith('pbkdf2-sha256:100000:'));
 assert.equal(JSON.stringify(stored).includes('482915'),false);

 // Pareamento: código de uso único, ligado ao restaurante.
 const pairing=await call('POST','/api/v1/restaurant/vertice/devices/pairings',{portal:'a',body:{label:'Celular salão 1'}});
 assert.equal(pairing.status,201);assert.equal(pairing.data.restaurantSlug,'rest-a');
 // Banco guarda só o digest do código.
 assert.equal((sqlite.prepare('SELECT count(*) AS n FROM vertice_device_pairings WHERE code_digest=?').get(sha('vdp:'+pairing.data.code)) as any).n,1);
 assert.equal(JSON.stringify(sqlite.prepare('SELECT * FROM vertice_device_pairings').all()).includes(pairing.data.code),false);
 assert.equal((await call('POST','/api/v1/vertice/devices/pair',{body:{restaurantSlug:'rest-b',code:pairing.data.code}})).status,400);
 const paired=await call('POST','/api/v1/vertice/devices/pair',{body:{restaurantSlug:'rest-a',code:pairing.data.code.toLowerCase()}});
 assert.equal(paired.status,201);
 const deviceCookie=cookieValue(paired.setCookies,'tooru_vdev')!;
 assert.ok(deviceCookie);
 assert.match(paired.setCookies.join(';'),/HttpOnly; Path=\/; SameSite=Strict; Max-Age=15552000; Secure/);
 assert.equal((await call('POST','/api/v1/vertice/devices/pair',{body:{restaurantSlug:'rest-a',code:pairing.data.code}})).status,400,'código reutilizado');
 const device={tooru_vdev:deviceCookie};

 const roster=await call('GET','/api/v1/vertice/staff/roster',{jar:device});
 assert.equal(roster.status,200);
 assert.deepEqual(roster.data.staff.map((s:any)=>s.displayName),['Ana','Gil']);
 assert.equal(JSON.stringify(roster.data).includes('pbkdf2'),false);

 // PIN errado: bloqueia ao atingir o limite; PIN correto não fura o bloqueio.
 for(let i=1;i<=PIN_MAX_FAILURES;i++){
  const bad=await call('POST','/api/v1/vertice/staff/login',{jar:device,body:{staffId:ana.data.id,pin:'000001'}});
  assert.equal(bad.status,401,`tentativa ${i}`);assert.equal(bad.data.error.code,'INVALID_CREDENTIALS');
 }
 const locked=await call('POST','/api/v1/vertice/staff/login',{jar:device,body:{staffId:ana.data.id,pin:'482915'}});
 assert.equal(locked.status,423);assert.equal(locked.data.error.code,'STAFF_PIN_LOCKED');
 assert.equal((sqlite.prepare("SELECT count(*) AS n FROM vertice_staff_audit WHERE action='STAFF_PIN_LOCKED' AND target_id=?").get(ana.data.id) as any).n,1);
 const unknown=await call('POST','/api/v1/vertice/staff/login',{jar:device,body:{staffId:'vst_00000000-0000-4000-8000-000000000000',pin:'482915'}});
 assert.equal(unknown.status,401);

 // Recuperação: portal define novo PIN, desbloqueia; revisão antiga é rejeitada.
 const list=await call('GET','/api/v1/restaurant/vertice/staff',{portal:'a'});
 const anaRow=list.data.staff.find((s:any)=>s.id===ana.data.id);
 assert.equal(anaRow.locked,true);
 assert.equal((await call('POST',`/api/v1/restaurant/vertice/staff/${ana.data.id}/pin`,{portal:'a',body:{pin:'615283',revision:anaRow.revision+5}})).status,409);
 const reset=await call('POST',`/api/v1/restaurant/vertice/staff/${ana.data.id}/pin`,{portal:'a',body:{pin:'615283',revision:anaRow.revision}});
 assert.equal(reset.status,200);
 assert.equal((await call('POST','/api/v1/vertice/staff/login',{jar:device,body:{staffId:ana.data.id,pin:'482915'}})).status,401,'PIN antigo invalidado');
 const login=await call('POST','/api/v1/vertice/staff/login',{jar:device,body:{staffId:ana.data.id,pin:'615283'}});
 assert.equal(login.status,201);
 const staffCookie=cookieValue(login.setCookies,'tooru_staff')!;
 const session={...device,tooru_staff:staffCookie};

 // Permissões efetivas: override do banco não concede estorno a garçom.
 sqlite.prepare('INSERT INTO vertice_staff_overrides(restaurant_id,staff_id,permission,allowed,updated_at) VALUES(?,?,?,?,?)')
  .run('rst_a',ana.data.id,'APPLY_REFUND',1,now);
 const me=await call('GET','/api/v1/vertice/staff/me',{jar:session});
 assert.equal(me.status,200);
 assert.equal(me.data.role,'WAITER');
 assert.equal(me.data.csrfToken,sha('vertice-csrf:v1:staff-session:'+staffCookie));
 assert.notEqual(me.data.csrfToken,portalMe.data.csrfToken);
 for(const csrf of [null,portalMe.data.csrfToken,'0'.repeat(64)]){
  const denied=await call('POST','/api/v1/vertice/staff/logout',{jar:session,csrf});
  assert.equal(denied.status,403);assert.equal(denied.data.error.code,'CSRF_FAILED');
 }
 assert.equal((await call('GET','/api/v1/vertice/staff/me',{jar:session})).status,200);
 assert.ok(me.data.permissions.includes('CANCEL_PREPARATION'));
 assert.equal(me.data.permissions.includes('APPLY_REFUND'),false);

 // Gerente sem MFA individual não recebe ações que exigem MFA (fail-closed).
 const gilLogin=await call('POST','/api/v1/vertice/staff/login',{jar:device,body:{staffId:gil.data.id,pin:'739104'}});
 const gilMe=await call('GET','/api/v1/vertice/staff/me',{jar:{...device,tooru_staff:cookieValue(gilLogin.setCookies,'tooru_staff')!}});
 assert.equal(gilMe.data.permissions.includes('MANAGE_STAFF'),false);
 assert.equal(gilMe.data.permissions.includes('APPLY_REFUND'),false);
 assert.ok(gilMe.data.permissions.includes('APPLY_DISCOUNT'));
 const gilMfaJar={...device,tooru_staff:cookieValue(gilLogin.setCookies,'tooru_staff')!};
 const mfa='/api/v1/vertice/staff/mfa/';
 assert.equal((await call('GET',mfa+'status',{jar:gilMfaJar})).data.configured,false);
 assert.equal((await call('POST',mfa+'enroll',{jar:gilMfaJar,body:{}})).status,503);
 env.STAFF_MFA_ENCRYPTION_KEY=Buffer.alloc(32,42).toString('base64url');
 assert.equal((await call('GET',mfa+'status',{jar:session})).status,403);
 assert.equal((await call('POST',mfa+'enroll',{jar:{...gilMfaJar,tooru_rest:'portal-token-b'},body:{}})).status,403);
 assert.equal((await call('POST',mfa+'enroll',{jar:{...gilMfaJar,tooru_rest:'portal-token-a'},body:{},csrf:null})).status,403);
 const enrolled=await call('POST',mfa+'enroll',{jar:{...gilMfaJar,tooru_rest:'portal-token-a'},body:{}});
 assert.equal(enrolled.status,201);
 assert.match(enrolled.data.secret,/^[A-Z2-7]{32}$/);
 const factor=sqlite.prepare('SELECT * FROM vertice_staff_mfa WHERE staff_id=?').get(gil.data.id) as any;
 assert.equal(factor.activated_at,null);assert.equal(factor.secret_ciphertext.includes(enrolled.data.secret),false);
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let acc=0,bits=0;const secretBytes:number[]=[];
 for(const ch of enrolled.data.secret){acc=(acc<<5)|alphabet.indexOf(ch);bits+=5;if(bits>=8){bits-=8;secretBytes.push((acc>>>bits)&255);}}
 const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
 const mac=createHmac('sha1',Buffer.from(secretBytes)).update(counter).digest(),offset=mac[19]&15;
 const code=String((mac.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
 assert.equal((await call('POST',mfa+'verify',{jar:gilMfaJar,body:{code:'bad'}})).status,401);
 const proof=await call('POST',mfa+'verify',{jar:gilMfaJar,body:{code}});
 assert.equal(proof.status,200);assert.equal(proof.data.recoveryCodes.length,10);
 const verified=await call('GET','/api/v1/vertice/staff/me',{jar:gilMfaJar});
 assert.equal(verified.data.managerMfaVerified,true);assert.ok(verified.data.permissions.includes('MANAGE_STAFF'));
 assert.equal((await call('POST',mfa+'verify',{jar:gilMfaJar,body:{code}})).status,401,'TOTP reutilizado');
 assert.equal((await call('POST',mfa+'enroll',{jar:{...gilMfaJar,tooru_rest:'portal-token-a'},body:{}})).status,409);
 const freshLogin=await call('POST','/api/v1/vertice/staff/login',{jar:device,body:{staffId:gil.data.id,pin:'739104'}});
 const freshJar={...device,tooru_staff:cookieValue(freshLogin.setCookies,'tooru_staff')!};
 assert.equal((await call('GET','/api/v1/vertice/staff/me',{jar:freshJar})).data.managerMfaVerified,false);
 assert.equal((await call('POST',mfa+'recover',{jar:freshJar,body:{code:proof.data.recoveryCodes[0]}})).status,200);
 assert.equal((await call('POST',mfa+'recover',{jar:freshJar,body:{code:proof.data.recoveryCodes[0]}})).status,401);
 assert.equal((await call('GET','/api/v1/vertice/staff/me',{jar:freshJar})).data.managerMfaVerified,true);
 assert.equal(JSON.stringify(sqlite.prepare('SELECT * FROM vertice_staff_mfa_recovery').all()).includes(proof.data.recoveryCodes[0]),false);
 assert.equal(JSON.stringify(sqlite.prepare('SELECT * FROM vertice_staff_audit').all()).includes(enrolled.data.secret),false);

 // Sessão presa ao aparelho: cookie copiado para outro aparelho não vale.
 const manage='/api/v1/restaurant/vertice/staff';
 assert.equal((await call('GET',manage,{portal:'a'})).data.canManage,false);
 assert.equal((await call('GET',manage,{portal:'a',jar:freshJar})).data.canManage,true);
 assert.equal((await call('POST',manage,{portal:'a',body:{displayName:'Bypass',role:'MANAGER',pin:'832610'}})).data.error.code,'STAFF_MANAGER_MFA_REQUIRED');
 assert.equal((await call('POST',manage,{portal:'a',jar:session,body:{displayName:'Bypass',role:'MANAGER',pin:'832610'}})).data.error.code,'STAFF_MANAGER_MFA_REQUIRED');
 const own=(await call('GET',manage,{portal:'a',jar:freshJar})).data.staff.find((x:any)=>x.id===gil.data.id);
 assert.equal((await call('PATCH',manage+'/'+gil.data.id,{portal:'a',jar:freshJar,body:{status:'DISABLED',revision:own.revision}})).data.error.code,'STAFF_MANAGER_SELF_LOCKOUT');
 assert.equal((await call('POST','/api/v1/restaurant/vertice/devices/'+paired.data.deviceId+'/revoke',{portal:'a',jar:freshJar,body:{}})).data.error.code,'STAFF_MANAGER_SELF_LOCKOUT');
 const p2=await call('POST','/api/v1/restaurant/vertice/devices/pairings',{portal:'a',jar:freshJar,body:{label:'Tablet cozinha'}});assert.equal(p2.status,201);
 const d2=await call('POST','/api/v1/vertice/devices/pair',{body:{restaurantSlug:'rest-a',code:p2.data.code}});
 const otherDevice=cookieValue(d2.setCookies,'tooru_vdev')!;
 assert.equal((await call('GET','/api/v1/vertice/staff/me',{jar:{tooru_vdev:otherDevice,tooru_staff:staffCookie}})).status,401);

 // Isolamento: portal do restaurante B (mesmo com módulo ligado) não altera equipe de A.
 enableStaff('b',1);
 const cross=await call('PATCH',`/api/v1/restaurant/vertice/staff/${ana.data.id}`,{portal:'b',body:{status:'DISABLED',revision:1}});
 assert.equal(cross.status,409);
 assert.equal((await call('GET','/api/v1/restaurant/vertice/staff',{portal:'b'})).data.staff.length,0);
 const crossRevoke=await call('POST',`/api/v1/restaurant/vertice/devices/${d2.data.deviceId}/revoke`,{portal:'b'});
 assert.equal(crossRevoke.status,404);

 // Desativar funcionário encerra o turno imediatamente.
 const current=(await call('GET','/api/v1/restaurant/vertice/staff',{portal:'a'})).data.staff.find((s:any)=>s.id===ana.data.id);
 const disabled=await call('PATCH',`/api/v1/restaurant/vertice/staff/${ana.data.id}`,{portal:'a',jar:freshJar,body:{status:'DISABLED',revision:current.revision}});
 assert.equal(disabled.status,200);assert.equal(disabled.data.status,'DISABLED');
 assert.equal((await call('GET','/api/v1/vertice/staff/me',{jar:session})).status,401);
 assert.equal((await call('GET','/api/v1/vertice/staff/roster',{jar:device})).data.staff.length,1);

 // Revogar aparelho derruba o aparelho e as sessões abertas nele.
 const gilSession={...device,tooru_staff:cookieValue(gilLogin.setCookies,'tooru_staff')!};
 assert.equal((await call('GET','/api/v1/vertice/staff/me',{jar:gilSession})).status,200);
 const deviceId=paired.data.deviceId;
 const otherLogin=await call('POST','/api/v1/vertice/staff/login',{jar:{tooru_vdev:otherDevice},body:{staffId:gil.data.id,pin:'739104'}});
 assert.equal(otherLogin.status,201);
 const otherManager={tooru_vdev:otherDevice,tooru_staff:cookieValue(otherLogin.setCookies,'tooru_staff')!};
 // Cinco provas anteriores consumiram o limite do mesmo gerente, não do aparelho.
 const nextProof={jar:otherManager,body:{code:proof.data.recoveryCodes[1]}};
 // Simula o bucket esgotado independentemente da posição do relógio na janela.
 const proofKey=sha('rst_a:'+gil.data.id),proofWindow=new Date(Math.floor(Date.now()/900000)*900000).toISOString();
 sqlite.prepare("INSERT INTO security_rate_limits(scope,key_digest,window_start,attempts) VALUES('staff-mfa-proof',?,?,5) ON CONFLICT(scope,key_digest) DO UPDATE SET window_start=excluded.window_start,attempts=5").run(proofKey,proofWindow);
 assert.equal((await call('POST',mfa+'recover',nextProof)).status,429);
 // Avança apenas a janela da fixture local; nenhuma mudança no rate limit de produção.
 sqlite.prepare("UPDATE security_rate_limits SET window_start=? WHERE scope='staff-mfa-proof' AND key_digest=?").run('2000-01-01T00:00:00.000Z',proofKey);
 assert.equal((await call('POST',mfa+'recover',nextProof)).status,200);
 assert.equal((await call('POST',`/api/v1/restaurant/vertice/devices/${deviceId}/revoke`,{portal:'a',jar:otherManager})).status,204);
 assert.equal((await call('GET','/api/v1/vertice/staff/me',{jar:gilSession})).status,401);
 const revoked=await call('GET','/api/v1/vertice/staff/roster',{jar:device});
 assert.equal(revoked.status,401);assert.equal(revoked.data.error.code,'STAFF_DEVICE_REVOKED');

 // Substituição voluntária: código de recuperação válido, sem perda do fator antes da confirmação.
 const oldFactor=(sqlite.prepare('SELECT secret_ciphertext FROM vertice_staff_mfa WHERE staff_id=?').get(gil.data.id) as any).secret_ciphertext;
 const rotBody={method:'RECOVERY',code:proof.data.recoveryCodes[2]};
 assert.equal((await call('POST',mfa+'rotate-start',{jar:otherManager,body:rotBody,csrf:null})).status,403);
 const rot=await call('POST',mfa+'rotate-start',{jar:otherManager,body:rotBody});
 assert.equal(rot.status,201,JSON.stringify(rot.data));assert.match(rot.data.secret,/^[A-Z2-7]{32}$/);
 assert.equal((sqlite.prepare('SELECT secret_ciphertext FROM vertice_staff_mfa WHERE staff_id=?').get(gil.data.id) as any).secret_ciphertext,oldFactor);
 assert.equal((sqlite.prepare('SELECT count(*) AS n FROM vertice_staff_mfa_recovery WHERE staff_id=? AND used_at IS NULL').get(gil.data.id) as any).n,8);
 const otherTurn=await call('POST','/api/v1/vertice/staff/login',{jar:{tooru_vdev:otherDevice},body:{staffId:gil.data.id,pin:'739104'}});
 assert.equal(otherTurn.status,201);
 const otherTurnJar={tooru_vdev:otherDevice,tooru_staff:cookieValue(otherTurn.setCookies,'tooru_staff')!};
 assert.equal((await call('POST',mfa+'rotate-confirm',{jar:otherTurnJar,body:{rotationId:rot.data.rotationId,code:'000000'}})).status,409);
 assert.equal((await call('POST',mfa+'rotate-confirm',{jar:otherManager,body:{rotationId:rot.data.rotationId,code:'invalid'}})).status,401);
 const bytes:number[]=[];let v=0,n=0;
 for(const ch of rot.data.secret){v=(v<<5)|alphabet.indexOf(ch);n+=5;if(n>=8){n-=8;bytes.push((v>>>n)&255);}}
 const newCounter=Buffer.alloc(8);newCounter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
 const newMac=createHmac('sha1',Buffer.from(bytes)).update(newCounter).digest(),newOffset=newMac[19]&15;
 const newCode=String((newMac.readUInt32BE(newOffset)&0x7fffffff)%1000000).padStart(6,'0');
 const rotated=await call('POST',mfa+'rotate-confirm',{jar:otherManager,body:{rotationId:rot.data.rotationId,code:newCode}});
 assert.equal(rotated.status,200,JSON.stringify(rotated.data));assert.equal(rotated.data.recoveryCodes.length,10);
 assert.notEqual((sqlite.prepare('SELECT secret_ciphertext FROM vertice_staff_mfa WHERE staff_id=?').get(gil.data.id) as any).secret_ciphertext,oldFactor);
 assert.equal((await call('GET','/api/v1/vertice/staff/me',{jar:otherTurnJar})).status,401);
 assert.equal((sqlite.prepare('SELECT count(*) AS n FROM vertice_staff_mfa_rotations').get() as any).n,0);
 assert.equal((sqlite.prepare('SELECT count(*) AS n FROM vertice_staff_mfa_recovery WHERE staff_id=? AND used_at IS NULL').get(gil.data.id) as any).n,10);
 assert.equal(JSON.stringify(sqlite.prepare('SELECT * FROM vertice_staff_audit').all()).includes(rot.data.secret),false);
 // Logout no segundo aparelho e desligamento do módulo.
 const kitchen=await call('POST','/api/v1/restaurant/vertice/staff',{portal:'a',jar:otherManager,body:{displayName:'Cozinha 1',role:'KITCHEN',pin:'902614'}});
 const kLogin=await call('POST','/api/v1/vertice/staff/login',{jar:{tooru_vdev:otherDevice},body:{staffId:kitchen.data.id,pin:'902614'}});
 const kSession={tooru_vdev:otherDevice,tooru_staff:cookieValue(kLogin.setCookies,'tooru_staff')!};
 const out=await call('POST','/api/v1/vertice/staff/logout',{jar:kSession});
 assert.equal(out.status,204);assert.match(out.setCookies.join(';'),/tooru_staff=; .*Max-Age=0/);
 assert.equal((await call('GET','/api/v1/vertice/staff/me',{jar:kSession})).status,401);
 const kLogin2=await call('POST','/api/v1/vertice/staff/login',{jar:{tooru_vdev:otherDevice},body:{staffId:kitchen.data.id,pin:'902614'}});
 enableStaff('a',0);
 const off=await call('GET','/api/v1/vertice/staff/me',{jar:{tooru_vdev:otherDevice,tooru_staff:cookieValue(kLogin2.setCookies,'tooru_staff')!}});
 assert.equal(off.status,404);assert.equal(off.data.error.code,'VERTICE_STAFF_NOT_AVAILABLE');

 // Nada de segredo em auditoria; legado intacto.
 const auditDump=JSON.stringify(sqlite.prepare('SELECT * FROM vertice_staff_audit').all());
 for(const secret of ['482915','615283','739104','902614',PEPPER,deviceCookie,staffCookie])assert.equal(auditDump.includes(secret),false);
 assert.equal(legacyCount().n,legacyBefore);
 assert.equal((sqlite.prepare('PRAGMA foreign_key_check').all()).length,0);
});
