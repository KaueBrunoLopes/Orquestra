import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {digest,hashPassword} from '../src/crypto.ts';
import type {Database,Env,Prepared} from '../src/platform.ts';

// Executa o roteador HTTP real do Worker compilado; D1 é substituído por fixture.
const compiled=await build({entryPoints:[new URL('../src/index.ts',import.meta.url).pathname],
 bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent'});
assert.equal(compiled.outputFiles?.length,1);
const worker=(await import('data:text/javascript;base64,'+
 Buffer.from(compiled.outputFiles![0].text).toString('base64'))).default as
 {fetch:(req:Request,env:Env,ctx:{waitUntil(p:Promise<unknown>):void})=>Promise<Response>};
const ORIGIN='https://orquestra-homolog.test';
type Row=Record<string,any>;

class SecurityDb implements Database{
 counters=new Map<string,{window:string;count:number}>();
 adminSession:Row|null=null;
 adminAccount:Row|null=null;
 operatorAccount:Row|null=null;
 operatorSession:Row|null=null;
 prepare(query:string):Prepared{
  let args:unknown[]=[];
  const self=this,q=query.replace(/\s+/g,' ').trim();
  const prepared:Prepared={
   bind(...v:unknown[]){args=v;return prepared;},
   async run(){
    if(q.startsWith('INSERT INTO security_rate_limits(')){
     const [scope,key,window]=args.map(String),id=scope+':'+key;
     const before=self.counters.get(id);
     self.counters.set(id,{window,count:before?.window===window?before.count+1:1});
     return {meta:{changes:1}};
    }
    if(q.startsWith('INSERT INTO auth_sessions(')){
     self.operatorSession={id:args[0],restaurant_id:args[1],account_id:args[2],token_digest:args[3],
      expires_at:args[5],revoked_at:null,status:'ACTIVE',name:'Restaurante Teste',timezone:'America/Sao_Paulo',
      logo_url:null,primary_color:'#8B0F14',accent_color:'#F4EDE4'};
     return {meta:{changes:1}};
    }
    if(q.startsWith('UPDATE auth_sessions SET revoked_at=')){
     if(self.operatorSession&&self.operatorSession.id===args[1])self.operatorSession.revoked_at=args[0];
     return {meta:{changes:1}};
    }
    if(q.startsWith('INSERT INTO admin_sessions(')){
     self.adminSession={id:args[0],admin_id:args[1],token_digest:args[2],expires_at:args[3],
      mfa_verified:0,revoked_at:null,status:'ACTIVE'};
     return {meta:{changes:1}};
    }
    throw new Error('4.1-C escrita não simulada: '+q.slice(0,140));
   },
   async first<T>(){
    if(q.startsWith('SELECT attempts FROM security_rate_limits')){
     const id=String(args[0])+':'+String(args[1]);
     const prior=self.counters.get(id);
     return (prior?{attempts:prior.count}:null) as T|null;
    }
    if(q.includes('FROM admin_sessions s JOIN admin_accounts a')){
     return (self.adminSession?.token_digest===args[0]?self.adminSession:null) as T|null;
    }
    if(q.includes('FROM auth_sessions s JOIN restaurants r')){
     return (self.operatorSession?.token_digest===args[0]?self.operatorSession:null) as T|null;
    }
    if(q.includes('FROM admin_accounts WHERE email_normalized=')){
     return (self.adminAccount?.email_normalized===args[0]?self.adminAccount:null) as T|null;
    }
    if(q.includes('FROM admin_accounts WHERE id=')){
     return (self.adminAccount?.id===args[0]?self.adminAccount:null) as T|null;
    }
    if(q.includes('FROM restaurant_accounts a JOIN restaurants r')){
     return (self.operatorAccount?.slug===args[0]?self.operatorAccount:null) as T|null;
    }
    throw new Error('4.1-C leitura não simulada: '+q.slice(0,140));
   },
   async all<T>(){throw new Error('4.1-C all não esperado');}
  };
  return prepared;
 }
 async batch(){throw new Error('4.1-C batch não esperado');}
}
function fixture(db=new SecurityDb(),key?:string){
 const socketCalls:Array<{room:unknown;path:string;body:unknown}>=[];
 const tasks:Promise<unknown>[]=[];
 const env:Env={DB:db,ROOMS:{idFromName:(name:string)=>name,get:(room:unknown)=>({fetch:async(input,init)=>{
  const request=new Request(input,init);socketCalls.push({room,path:new URL(request.url).pathname,body:await request.json()});return new Response(null);
 }})},
  APP_ORIGIN:ORIGIN,ENVIRONMENT:'homologation',ADMIN_ENCRYPTION_KEY:key};
 const ctx={waitUntil:(p:Promise<unknown>)=>{tasks.push(p);}};
 const post=(path:string,payload:Record<string,unknown>,headers:Record<string,string>={})=>
  worker.fetch(new Request(ORIGIN+'/api/v1'+path,{method:'POST',headers:{
   origin:ORIGIN,'content-type':'application/json',...headers
  },body:JSON.stringify(payload)}),env,ctx);
 return {db,post,socketCalls,tasks};
}
async function errorCode(r:Response){
 return (await r.json() as {error?:{code:string}}).error?.code;
}

test('4.1-C: X-Forwarded-For adulterado não reinicia limite de 8 tentativas',async()=>{
 const {db,post}=fixture();
 for(let i=1;i<=8;i++){
  const r=await post('/auth/login',{restaurantSlug:'exemplo',password:'errada'},
   {'x-forwarded-for':'192.0.2.'+i});
  assert.equal(r.status,401,'tentativa '+i);
  assert.equal(await errorCode(r),'INVALID_CREDENTIALS');
 }
 const ninth=await post('/auth/login',{restaurantSlug:'exemplo',password:'errada'},
  {'x-forwarded-for':'192.0.2.200'});
 assert.equal(ninth.status,429);
 assert.equal(await errorCode(ninth),'RATE_LIMITED');
 assert.equal(db.counters.size,1);
 assert.equal([...db.counters.values()][0].count,9);
});

test('4.1-C: IP informado pela borda usa bucket específico, não X-Forwarded-For',async()=>{
 const {db,post}=fixture();
 for(let i=0;i<8;i++){
  const r=await post('/auth/login',{restaurantSlug:'exemplo',password:'errada'},{
   'cf-connecting-ip':'198.51.100.10','x-forwarded-for':'192.0.2.'+i
  });assert.equal(r.status,401);
 }
 const blocked=await post('/auth/login',{restaurantSlug:'exemplo',password:'errada'},
  {'cf-connecting-ip':'198.51.100.10'});
 assert.equal(blocked.status,429);
 const independent=await post('/auth/login',{restaurantSlug:'exemplo',password:'errada'},
  {'cf-connecting-ip':'198.51.100.11'});
 assert.equal(independent.status,401);
 assert.equal(db.counters.size,2);
});

test('4.1-C: Admin desconhecido tem 6 tentativas e 429, sem enumerar conta',async()=>{
 const {db,post}=fixture();
 for(let i=0;i<6;i++){
  const r=await post('/admin/auth/login',{email:'inexistente@example.invalid',password:'errada'});
  assert.equal(r.status,401);
  assert.equal(await errorCode(r),'INVALID_CREDENTIALS');
 }
 const blocked=await post('/admin/auth/login',{email:'inexistente@example.invalid',password:'errada'});
 assert.equal(blocked.status,429);
 assert.equal(await errorCode(blocked),'RATE_LIMITED');
 assert.equal(db.counters.size,1);
});

test('4.1-C: MFA rejeita 8 códigos inválidos e bloqueia o nono',async()=>{
 const keyBytes=crypto.getRandomValues(new Uint8Array(32));
 const key=Buffer.from(keyBytes).toString('base64url');
 const nonce=crypto.getRandomValues(new Uint8Array(12));
 const secret='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
 const imported=await crypto.subtle.importKey('raw',keyBytes,'AES-GCM',false,['encrypt']);
 const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce},imported,new TextEncoder().encode(secret));
 const db=new SecurityDb();
 db.adminAccount={id:'adm_a',totp_secret_enc:Buffer.from(nonce).toString('base64url')+'.'+Buffer.from(encrypted).toString('base64url')};
 db.adminSession={id:'as_a',admin_id:'adm_a',token_digest:await digest('admin-token'),
  expires_at:'2099-01-01T00:00:00.000Z',revoked_at:null,status:'ACTIVE',mfa_verified:0};
 const {post}=fixture(db,key);
 for(let i=0;i<8;i++){
  const r=await post('/admin/auth/mfa/verify',{code:'invalid'},{cookie:'tooru_admin=admin-token'});
  assert.equal(r.status,401,'MFA '+(i+1));
  assert.equal(await errorCode(r),'INVALID_MFA_CODE');
 }
 const ninth=await post('/admin/auth/mfa/verify',{code:'invalid'},{cookie:'tooru_admin=admin-token'});
 assert.equal(ninth.status,429);
 assert.equal(await errorCode(ninth),'RATE_LIMITED');
 const body=await (await post('/admin/auth/mfa/verify',{code:'invalid'},
  {cookie:'tooru_admin=admin-token'})).text();
 assert.equal(body.includes(secret)||body.includes(key),false);
});

test('4.1-C: cookie seguro no login de restaurante; logout revoga e rejeita replay',async()=>{
 const db=new SecurityDb(),password='Senha-forte-padrao-2026!';
 db.operatorAccount={id:'acc_a',restaurant_id:'rst_a',slug:'rest-a',status:'ACTIVE',
  password_hash:await hashPassword(password)};
 const {post,socketCalls,tasks}=fixture(db);
 const login=await post('/auth/login',{restaurantSlug:'rest-a',password});
 assert.equal(login.status,200);
 const setCookie=login.headers.get('set-cookie')||'';
 assert.match(setCookie,/^tooru_rest=[^;]+;/);
 for(const attr of ['HttpOnly','Secure','SameSite=Lax','Path=/','Max-Age=86400'])
  assert.ok(setCookie.includes(attr),attr);
 for(const [header,value] of [['cache-control','no-store'],['x-content-type-options','nosniff'],
  ['referrer-policy','no-referrer']])assert.equal(login.headers.get(header),value);
 assert.equal((await login.text()).includes(password),false);
 const token=setCookie.split('=')[1].split(';')[0];
 const logout=await post('/auth/logout',{}, {cookie:'tooru_rest='+token});
 assert.equal(logout.status,204);
 assert.match(logout.headers.get('set-cookie')||'',/Max-Age=0/);
 assert.ok(db.operatorSession?.revoked_at);
 const replay=await post('/auth/logout',{}, {cookie:'tooru_rest='+token});
 assert.equal(replay.status,401);
 assert.equal(await errorCode(replay),'AUTH_EXPIRED');
 await Promise.all(tasks);
 assert.deepEqual(socketCalls,[{room:'rst_a',path:'/revalidate',body:{restaurantId:'rst_a'}}], 'revogacao confirmada notifica apenas o tenant correto; replay nao notifica');
});

test('4.1-C: Admin recebe cookie HttpOnly/Secure de 10 min e MFA pendente',async()=>{
 const db=new SecurityDb(),password='Senha-admin-segura-2026!';
 db.adminAccount={id:'adm_a',email_normalized:'admin@example.invalid',status:'ACTIVE',
  password_hash:await hashPassword(password)};
 const {post}=fixture(db);
 const login=await post('/admin/auth/login',{email:'admin@example.invalid',password});
 assert.equal(login.status,200);
 const cookie=login.headers.get('set-cookie')||'';
 for(const attr of ['HttpOnly','Secure','SameSite=Lax','Max-Age=600'])assert.ok(cookie.includes(attr),attr);
 assert.equal(db.adminSession?.mfa_verified,0);
 assert.equal((await login.json() as {mfaRequired:boolean}).mfaRequired,true);
});
