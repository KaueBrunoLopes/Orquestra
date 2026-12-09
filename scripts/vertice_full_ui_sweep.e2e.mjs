// Varredura visual e funcional (06/12/2026) com o Worker REAL sobre SQLite descartável, sem Cloudflare e sem rede externa.
// Sobe a API em 127.0.0.1:8787 (o Vite em 4173 já repassa /api para lá), cria um restaurante fictício com TODOS os
// módulos ligados e percorre cada tela do /restaurante, /equipe, NFC e fila em celular e computador, claro e escuro.
// Falha se: erro de JavaScript, resposta 5xx/401/403 da API, rolagem horizontal, menu lateral quebrado (duas colunas,
// "Sair" por cima dos itens, itens cortados), ícone gigante em botão ou texto sem contraste (< 2,6:1, ex.: cartão
// branco com texto claro no modo escuro). Capturas opcionais em SWEEP_SHOTS=<pasta>.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdirSync,readFileSync,readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {build} from 'esbuild';
import {chromium} from 'playwright';

const shots=process.env.SWEEP_SHOTS||'';
if(shots)mkdirSync(shots,{recursive:true});
const APP='http://127.0.0.1:4173',API_PORT=8787;
const root=new URL('../',import.meta.url);
const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');
const migrations=new URL('database/migrations/',root);
for(const f of readdirSync(migrations).filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync(new URL(f,migrations),'utf8'));
const norm=v=>v.map(x=>x===undefined?null:typeof x==='boolean'?Number(x):x);
function prepare(sql,args=[]){return {sql,args,bind:(...v)=>prepare(sql,norm(v)),
 first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),
 run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}})};}
const DB={prepare,batch:async list=>{await Promise.resolve();db.exec('BEGIN');
 try{const r=list.map(q=>({meta:{changes:Number(db.prepare(q.sql).run(...q.args).changes)}}));db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}}};
async function load(entry){
 const out=await build({entryPoints:[new URL('services/api/src/'+entry,root).pathname],bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent'});
 return import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'));
}
const worker=(await load('index.ts')).default;
const {protectIdentity}=await load('customerIdentity.ts');
const env={DB,APP_ORIGIN:APP,ENVIRONMENT:'homologation',STAFF_PIN_PEPPER:'synthetic-fixture-only-not-a-real-secret',
 CUSTOMER_DATA_KEY:Buffer.alloc(32,7).toString('base64url'),CUSTOMER_IDENTITY_LEGAL_APPROVED:'true',
 ROOMS:{idFromName:s=>s,get:()=>({fetch:async()=>new Response('ok')})}};
const sha=v=>createHash('sha256').update(v).digest('hex');
const now=Date.now(),iso=(min=0)=>new Date(now-min*60000).toISOString(),later=new Date(now+86400000).toISOString();
const month=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).format(new Date()).slice(0,7);
const run=(sql,...a)=>db.prepare(sql).run(...norm(a));

// ---------- dados fictícios ----------
const RID='rst_demo',TAG='tag-demo-abcdefghijklmnopqrstuvwxyz0123456',WL='wl_filademonstracao0000001';
run("INSERT INTO restaurants(id,slug,name,status,created_at,primary_color,accent_color,welcome_message) VALUES(?,?,?,?,?,?,?,?)",RID,'cantina-ficticia','Cantina Fictícia','ACTIVE',iso(900),'#8b1a0e','#f2a900','Bem-vindo à Cantina');
run('INSERT INTO restaurant_accounts(id,restaurant_id,password_hash) VALUES(?,?,?)','acc_demo',RID,'x');
run('INSERT INTO auth_sessions(id,restaurant_id,account_id,token_digest,created_at,expires_at,last_seen_at) VALUES(?,?,?,?,?,?,?)','rs_demo',RID,'acc_demo',sha('portal-token-demo'),iso(5),later,iso(1));
run('INSERT INTO vertice_restaurant_modules(restaurant_id,menu_enabled,staff_enabled,loyalty_enabled,updated_at) VALUES(?,1,1,1,?)',RID,iso(900));
for(let i=1;i<=8;i++){
 const t='tbl_'+i;run('INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)',t,RID,String(i).padStart(2,'0'),iso(900));
 run('INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)','tg_'+i,RID,t,i===1?TAG:`tag-demo-${i}-abcdefghijklmnopqrstuvwxyz012345`,iso(900));
}
for(const i of [2,3,5]){
 run('INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)','occ_'+i,RID,'tbl_'+i,iso(40+i));
 run('INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at,nfc_tag_id,tag_access_epoch) VALUES(?,?,?,?,1,?,?,1)','cs_'+i,RID,'occ_'+i,sha('guest-'+i),iso(30),'tg_'+i);
}
run("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at) VALUES('req_w','rst_demo','occ_2','WAITER','PENDING',?,?)",month,iso(3));
run("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at) VALUES('req_b','rst_demo','occ_3','BILL','PENDING',?,?)",month,iso(9));
run("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at,completed_at) VALUES('req_old','rst_demo','occ_5','WAITER','ATTENDED',?,?,?)",month,iso(80),iso(76));
run("INSERT INTO request_participants(restaurant_id,request_id,client_session_id,joined_at) VALUES('rst_demo','req_w','cs_2',?),('rst_demo','req_b','cs_3',?)",iso(3),iso(9));
const quick=[{id:'qi_drink',label:'Pedir mais uma bebida',enabled:true,featured:true,sector:'BAR',slaMinutes:5,urgent:false,options:['Cerveja','Refrigerante','Água'],suboptions:[['Pilsen da casa','IPA artesanal'],[],[]]},
 {id:'qi_gelo',label:'Gelo e limão',enabled:true,sector:'BAR',slaMinutes:5,urgent:false},{id:'qi_talher',label:'Talheres',enabled:true,sector:'SALAO',slaMinutes:5,urgent:false}];
run('INSERT INTO restaurant_quick_catalog(restaurant_id,content_json,version,updated_at) VALUES(?,?,1,?)',RID,JSON.stringify(quick),iso(800));
run("INSERT INTO quick_requests(id,restaurant_id,table_session_id,item_id,item_label,status,retention_month,created_at) VALUES('qr_1','rst_demo','occ_5','qi_gelo','Gelo e limão','PENDING',?,?)",month,iso(2));
// Segundo pedido pendente da mesma mesa (com quantidade): o painel mostra os dois num card só (07/12/2026).
run("INSERT INTO quick_requests(id,restaurant_id,table_session_id,item_id,item_label,quantity,status,retention_month,created_at) VALUES('qr_3','rst_demo','occ_5','qi_drink.o1.s1','Cerveja: Pilsen da casa',3,'PENDING',?,?)",month,iso(1));
run("INSERT INTO quick_requests(id,restaurant_id,table_session_id,item_id,item_label,status,retention_month,created_at,completed_at) VALUES('qr_2','rst_demo','occ_5','qi_drink.o1.s2','Cerveja: IPA artesanal','ATTENDED',?,?,?)",month,iso(70),iso(67));
run('INSERT INTO restaurant_campaigns(restaurant_id,content_json,version,updated_at) VALUES(?,?,1,?)',RID,JSON.stringify([{id:'cmp_happyhour',title:'Chope em dobro',text:'Das 17h às 19h, o segundo chope sai por nossa conta.',enabled:true,interest:true,days:[0,1,2,3,4,5,6],start:'00:00',end:'23:59',tables:[]}]),iso(700));
run("INSERT INTO restaurant_satisfaction_settings(restaurant_id,enabled,updated_at) VALUES(?,1,?)",RID,iso(700));
run("INSERT INTO satisfaction_responses(id,restaurant_id,client_session_id,table_id,rating,tags_json,created_at) VALUES('sr_1',?,?,?,5,'[\"COMIDA\",\"ATENDIMENTO\"]',?),('sr_2',?,?,?,3,'[\"TEMPO\"]',?)",RID,'cs_5','tbl_5',iso(60),RID,'cs_x','tbl_4',iso(200));
run('INSERT INTO restaurant_waitlist_settings(restaurant_id,enabled,public_id,updated_at) VALUES(?,1,?,?)',RID,WL,iso(300));
run("INSERT INTO waitlist_entries(id,restaurant_id,token_digest,name,party_size,phone,status,created_at) VALUES('wle_demo01',?,?,'Família Exemplo',4,'11999990000','WAITING',?)",RID,sha('wl1'),iso(12));
run("INSERT INTO waitlist_entries(id,restaurant_id,token_digest,name,party_size,status,created_at,called_at) VALUES('wle_demo02',?,?,'Grupo Teste',2,'CALLED',?,?)",RID,sha('wl2'),iso(25),iso(2));
// UX7: mais dois chamados recentes da fila para a página pública mostrar a espera estimada (média 20 min).
run("INSERT INTO waitlist_entries(id,restaurant_id,token_digest,name,party_size,status,created_at,called_at) VALUES('wle_demo03',?,?,'Grupo Três',2,'SEATED',?,?),('wle_demo04',?,?,'Grupo Quatro',3,'SEATED',?,?)",RID,sha('wl3'),iso(60),iso(45),RID,sha('wl4'),iso(90),iso(68));
// UX8: cardápio com duas categorias para o atalho fixo de categorias.
run("INSERT INTO vertice_menu_categories(id,restaurant_id,name,position,created_at,updated_at) VALUES('vmc_pratos',?,'Pratos',1,?,?),('vmc_bebidas',?,'Bebidas',2,?,?)",RID,iso(800),iso(800),RID,iso(800),iso(800));
run("INSERT INTO vertice_menu_products(id,restaurant_id,category_id,name,description,price_cents,position,created_at,updated_at) VALUES('vmp_massa',?,'vmc_pratos','Massa da casa','Molho de tomate fresco e manjericão.',4290,1,?,?),('vmp_risoto',?,'vmc_pratos','Risoto de cogumelos','',5190,2,?,?),('vmp_suco',?,'vmc_bebidas','Suco natural','Laranja ou limão.',1200,1,?,?)",RID,iso(800),iso(800),RID,iso(800),iso(800),RID,iso(800),iso(800));
run("INSERT INTO vertice_club_settings(restaurant_id,active,program_name,updated_at) VALUES(?,1,'Clube Cantina',?)",RID,iso(600));
run("INSERT INTO vertice_club_rewards(id,restaurant_id,name,description,points_cost,created_at,updated_at) VALUES('vcr_sobremesa','rst_demo','Sobremesa grátis','Uma sobremesa do dia',100,?,?)",iso(600),iso(600));
const prot=await protectIdentity(env.CUSTOMER_DATA_KEY,RID,{name:'Ana Exemplo',phone:'+5511988887777'});
run("INSERT INTO vertice_club_members(id,restaurant_id,name_cipher,phone_cipher,phone_lookup_digest,status,balance,seq,terms_version,joined_via,joined_at,last_activity_at) VALUES('vcm_anaexemplo01',?,?,?,?,'ACTIVE',80,1,1,'STAFF',?,?)",RID,prot.nameCipher,prot.phoneCipher,prot.phoneLookupDigest,iso(500),iso(400));
run("INSERT INTO vertice_club_ledger(id,restaurant_id,member_id,seq,kind,points,delta,balance_after,earn_basis,amount_cents,expires_at,actor_type,operation_id,occurred_at) VALUES('vcl_1',?,'vcm_anaexemplo01',1,'EARN',80,80,80,'AMOUNT',8000,?,'STAFF','op-sweep-earn-000001',?)",RID,new Date(now+300*86400000).toISOString(),iso(400));
run('INSERT INTO vertice_staff_devices(id,restaurant_id,device_token_digest,label,authorized_at) VALUES(?,?,?,?,?)','vsd_demo',RID,sha('device-token-demo'),'Balcão',iso(800));
run("INSERT INTO vertice_staff_members(id,restaurant_id,display_name,role,pin_hash,pin_salt,created_at,updated_at) VALUES('vst_m',?,'Gerente Exemplo','MANAGER',?,?,?,?)",RID,'x'.repeat(64),'y'.repeat(24),iso(800),iso(800));
run('INSERT INTO vertice_staff_sessions(id,restaurant_id,staff_id,device_id,token_digest,created_at,expires_at) VALUES(?,?,?,?,?,?,?)','vss_m',RID,'vst_m','vsd_demo',sha('staff-token-demo'),iso(5),later);
// Atendente com PIN de verdade para o "Atender cliente" do painel (ID no formato real vst_ + UUID).
const {createStaffPinHash}=await load('verticeStaffSeats.ts');
run("INSERT INTO vertice_staff_members(id,restaurant_id,display_name,role,pin_hash,pin_salt,created_at,updated_at) VALUES(?,?,'Bruna Atendente','WAITER',?,?,?,?)",
 'vst_d0000000-0000-4000-8000-000000000001',RID,await createStaffPinHash('482913',env.STAFF_PIN_PEPPER,new Uint8Array(16).fill(7)),'y'.repeat(24),iso(800),iso(800));

// ---------- API local ----------
const server=createServer(async(req,res)=>{
 try{
  const chunks=[];for await(const c of req)chunks.push(c);
  const headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(typeof v==='string')headers.set(k,v);
  headers.set('cf-connecting-ip','198.51.100.10');
  const body=chunks.length&&!['GET','HEAD'].includes(req.method)?Buffer.concat(chunks):undefined;
  const response=await worker.fetch(new Request('http://127.0.0.1:4173'+req.url,{method:req.method,headers,body}),env,{waitUntil:()=>{}});
  const out={};response.headers.forEach((v,k)=>{if(k!=='set-cookie')out[k]=v;});
  const cookies=response.headers.getSetCookie?.()??[];if(cookies.length)out['set-cookie']=cookies;
  res.writeHead(response.status,out);res.end(Buffer.from(await response.arrayBuffer()));
 }catch(e){res.writeHead(500);res.end(String(e));}
});
server.on('upgrade',(_req,socket)=>socket.destroy()); // tempo real fica fora desta varredura
await new Promise(r=>server.listen(API_PORT,'127.0.0.1',r));

// Depuração: SWEEP_SERVE_ONLY=1 só sobe a API com os dados fictícios, para abrir o painel no navegador.
if(process.env.SWEEP_SERVE_ONLY){console.log('api pronta');await new Promise(()=>{});}
const NAV=['Mesas e chamados','Central de Operações','Indicadores','Cardápio digital','Equipe e aparelhos','Clube de Benefícios','Clientes','Histórico','Informações aos clientes','Solicitações rápidas','Campanhas','Satisfação','Fila de espera','Configurações','Sessões do painel','Botões e avaliação'];
const slug=s=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const problems=[];
const browser=await chromium.launch({headless:true});
async function open(viewport,theme,cookies=[]){
 const context=await browser.newContext({viewport,colorScheme:theme});
 if(cookies.length)await context.addCookies(cookies.map(([name,value])=>({name,value,url:APP})));
 await context.addInitScript(t=>{try{localStorage.setItem('orquestra.restaurant.color-mode',t);}catch{}},theme);
 const page=await context.newPage(),label=()=>`${viewport.width}x${viewport.height} ${theme} ${page.url().replace(APP,'')}`;
 await page.route(/^https?:\/\/(?!127\.0\.0\.1)/,r=>r.abort());
 page.on('pageerror',e=>problems.push(`erro JS em ${label()}: ${e.message}`));
 // Aparelho ainda não autorizado no /equipe recebe 401 da equipe por definição (é assim que a tela sabe que deve pedir o código).
 page.on('response',r=>{const u=r.url();if(!cookies.length&&r.status()===401&&u.includes('/api/v1/vertice/staff/'))return;if(u.includes('/api/')&&(r.status()>=500||r.status()===401||r.status()===403))problems.push(`API ${r.status()} ${u.replace(APP,'')} em ${label()}`);});
 return {context,page};
}
async function noOverflow(page,where){
 const r=await page.evaluate(()=>{
  const visible=el=>{const b=el.getBoundingClientRect();const cs=getComputedStyle(el);return b.width>0&&b.height>0&&cs.visibility!=='hidden'&&cs.display!=='none';};
  // Ícone de botão gigante (regra de CSS vazando para o SVG errado) e conteúdo do menu vazando para fora dele.
  const giant=[...document.querySelectorAll('button svg, a svg')].filter(visible).filter(svg=>{const b=svg.getBoundingClientRect();return b.width>48||b.height>48;})
   .map(svg=>(svg.closest('button,a')?.textContent||'').trim().slice(0,30));
  const side=document.querySelector('.restaurant-sidebar');let leak=[];
  if(side&&visible(side)){const sb=side.getBoundingClientRect();leak=[...side.querySelectorAll('*')].filter(visible).filter(el=>el.getBoundingClientRect().right>sb.right+1).map(el=>el.className||el.tagName).slice(0,3);}
  // Texto sem contraste (ex.: cartão branco com texto claro no modo escuro, nome claro/escuro sobre a cor principal).
  const rgb=c=>{const m=c.match(/rgba?\(([^)]+)\)/);if(!m)return null;const [r,g,b,a=1]=m[1].split(/[ ,/]+/).filter(Boolean).map(Number);return {r,g,b,a};};
  const lum=({r,g,b})=>{const f=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4;};return .2126*f(r)+.7152*f(g)+.0722*f(b);};
  const bgOf=el=>{for(let n=el;n;n=n.parentElement){const cs=getComputedStyle(n);if(cs.backgroundImage!=='none')return null;const c=rgb(cs.backgroundColor);if(c&&c.a>.85)return c;}return {r:255,g:255,b:255,a:1};};
  const faded=el=>{for(let n=el;n;n=n.parentElement){if(Number(getComputedStyle(n).opacity)<.95||n.matches?.(':disabled,[aria-disabled="true"]'))return true;}return false;};
  const lowContrast=[];
  for(const el of document.querySelectorAll('body *')){
   if(!visible(el)||faded(el)||!['H1','H2','H3','H4','P','SPAN','STRONG','LABEL','BUTTON','A','SMALL','LI','LEGEND','TD','TH','DT','DD'].includes(el.tagName))continue;
   const own=[...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim().length>1);if(!own)continue;
   const fg=rgb(getComputedStyle(el).color),bg=bgOf(el);if(!fg||!bg)continue;
   const [a,b]=[lum(fg),lum(bg)].sort((x,y)=>y-x),ratio=(a+.05)/(b+.05);
   if(ratio<2.6)lowContrast.push(`"${el.textContent.trim().slice(0,28)}" ${ratio.toFixed(1)}:1`);
  }
  // Palavra partida ao meio na barra inferior do celular (ex.: "Configuraçõ / es").
  const broken=[...document.querySelectorAll('.restaurant-mobile-navigation span')].filter(visible).filter(sp=>{
   const r=document.createRange();r.selectNodeContents(sp);const tops=new Set([...r.getClientRects()].map(x=>Math.round(x.top)));
   return tops.size>1&&!/\s/.test(sp.textContent.trim());}).map(sp=>sp.textContent.trim());
  return {wide:document.documentElement.scrollWidth-window.innerWidth,giant,leak,lowContrast:lowContrast.slice(0,4),broken};
 });
 if(r.wide>1)problems.push(`rolagem horizontal de ${r.wide}px em ${where}`);
 if(r.giant.length)problems.push(`ícone gigante em botão (${r.giant.join(' | ')}) em ${where}`);
 if(r.leak.length)problems.push(`conteúdo saindo do menu lateral (${r.leak.join(', ')}) em ${where}`);
 if(r.broken.length)problems.push(`palavra partida na barra inferior (${r.broken.join(', ')}) em ${where}`);
 if(r.lowContrast.length)problems.push(`texto sem contraste (${r.lowContrast.join(' | ')}) em ${where}`);
}
async function checkSidebar(page,where){
 const r=await page.evaluate(()=>{
  const side=document.querySelector('.restaurant-sidebar');if(!side)return {missing:true};
  const items=[...side.querySelectorAll('nav button')].map(b=>{const x=b.getBoundingClientRect();return {l:Math.round(x.left),t:x.top,b:x.bottom,w:x.width,label:b.querySelector('.restaurant-nav-label'),txt:b.textContent.trim()};});
  const out=side.querySelector('.restaurant-logout')?.getBoundingClientRect();
  const navBottom=side.querySelector('nav')?.getBoundingClientRect().bottom??Infinity;
  const truncated=items.filter(i=>i.label&&i.label.scrollWidth>i.label.clientWidth+1).map(i=>i.txt);
  return {lefts:[...new Set(items.map(i=>i.l))],overlap:items.some((i,n)=>n>0&&i.t<items[n-1].b-1),
   // Só itens que aparecem: no computador a lista rola sozinha e os itens de baixo ficam recortados por ela.
   logoutAbove:out?items.filter(i=>i.t<navBottom-1).some(i=>out.top<i.b-1&&out.bottom>i.t+1&&out.right>i.l):false,truncated,
   wide:side.scrollWidth-side.clientWidth,count:items.length,logoutHidden:innerWidth>=900&&(!out||out.bottom>innerHeight+1)};
 });
 if(r.missing)return problems.push('menu lateral ausente em '+where);
 if(r.lefts.length!==1)problems.push(`menu em mais de uma coluna (${r.lefts.join(',')}) em ${where}`);
 if(r.overlap)problems.push('itens do menu sobrepostos em '+where);
 if(r.logoutAbove)problems.push('"Sair" por cima dos itens do menu em '+where);
 if(r.truncated.length)problems.push(`itens do menu cortados (${r.truncated.join(', ')}) em ${where}`);
 if(r.wide>1)problems.push('menu com rolagem lateral em '+where);
 if(r.logoutHidden)problems.push('"Sair" fora da tela no computador em '+where);
 if(r.count!==NAV.length)problems.push(`menu com ${r.count} itens (esperado ${NAV.length}) em ${where}`);
}

try{
 // ---------- /restaurante: todas as abas ----------
 for(const [viewport,theme] of [[{width:390,height:700},'light'],[{width:360,height:640},'dark'],[{width:1440,height:900},'dark'],[{width:1024,height:700},'light'],[{width:1366,height:768},'light']]){
  const {context,page}=await open(viewport,theme,[['tooru_rest','portal-token-demo']]);
  const mobile=viewport.width<900,tag=`${viewport.width}-${theme}`;
  await page.goto(APP+'/restaurante');
  await page.getByRole('heading',{name:/CENTRAL OPERACIONAL/}).waitFor();
  await page.locator('.restaurant-sidebar nav button[aria-label="Cardápio digital"]').waitFor({state:'attached'});
  if(mobile){
   await page.getByRole('button',{name:'Mais seções'}).click();
   await page.locator('.restaurant-sidebar').waitFor({state:'visible'});await page.waitForTimeout(300);
   await checkSidebar(page,'menu aberto '+tag);await noOverflow(page,'menu aberto '+tag);
   if(shots)await page.screenshot({path:`${shots}/menu-${tag}.png`});
   await page.evaluate(()=>{const s=document.querySelector('.restaurant-sidebar');s.scrollTop=s.scrollHeight;});
   if(shots)await page.screenshot({path:`${shots}/menu-${tag}-fim.png`});
   await page.locator('.restaurant-mobile-backdrop').click({position:{x:viewport.width-10,y:viewport.height/2}});
   await page.locator('.restaurant-sidebar').waitFor({state:'hidden'});
  }else await checkSidebar(page,'menu '+tag);
  for(const name of NAV){
   if(mobile){await page.getByRole('button',{name:'Mais seções'}).click();await page.locator('.restaurant-sidebar').waitFor({state:'visible'});}
   await page.locator('.restaurant-sidebar nav').getByRole('button',{name,exact:true}).click();
   if(mobile)await page.locator('.restaurant-sidebar').waitFor({state:'hidden'}).catch(()=>problems.push(`menu não fechou ao abrir ${name} em ${tag}`));
   await page.waitForLoadState('networkidle').catch(()=>{});await page.waitForTimeout(350);
   if(name==='Mesas e chamados'){
    if(await page.getByRole('button',{name:'Abrir Central de Operações',exact:true}).count())problems.push('Card duplicado da Central de Operações em Mesas e chamados '+tag);
    if(await page.getByRole('heading',{name:'Central de Operações',exact:true}).count())problems.push('Título duplicado da Central de Operações em Mesas e chamados '+tag);
   }
   if(name==='Central de Operações'){
    const links=page.locator('.central-operations a');
    const hrefs=await links.evaluateAll(items=>items.map(a=>a.getAttribute('href')));
    const expected=['salao','clube','gerencia'];
    if(hrefs.length!==expected.length||expected.some(area=>!hrefs.some(h=>h==='/equipe?restaurante=cantina-ficticia&area='+area)))problems.push('Central de Operações: atalhos ou módulos incorretos em '+tag);
   }
   await noOverflow(page,`${name} ${tag}`);
   if(shots)await page.screenshot({path:`${shots}/restaurante-${slug(name)}-${tag}.png`,fullPage:true});
  }
  await context.close();
 }
 // ---------- Solicitações rápidas em celular e tablet: Ativo, Botão próprio e ações do item numa linha (pedido do Kaue, 07/12/2026) ----------
 for(const width of [360,412,600,820]){
  const viewport={width,height:900},tag=`${width}-dark`;
  const {context,page}=await open(viewport,'dark',[['tooru_rest','portal-token-demo']]);
  await page.goto(APP+'/restaurante');await page.getByRole('heading',{name:/CENTRAL OPERACIONAL/}).waitFor();
  await page.getByRole('button',{name:'Mais seções'}).click();await page.locator('.restaurant-sidebar').waitFor({state:'visible'});
  await page.locator('.restaurant-sidebar nav').getByRole('button',{name:'Solicitações rápidas',exact:true}).click();
  const row=page.locator('.restaurant-quick-editor-row').first();await row.waitFor();await page.waitForTimeout(300);
  const box=async sel=>row.locator(sel).first().boundingBox();
  const [active,featured,actions,card]=await Promise.all([box(':scope > .restaurant-quick-enable:not(.restaurant-quick-featured)'),box(':scope > .restaurant-quick-featured'),box(':scope > .restaurant-quick-item-actions'),row.boundingBox()]);
  const mid=b=>b.y+b.height/2;
  if(Math.abs(mid(active)-mid(featured))>6)problems.push(`Ativo e Botão próprio em linhas diferentes em ${tag}`);
  if(width>=412&&Math.abs(mid(active)-mid(actions))>8)problems.push(`ações do item fora da linha de Ativo em ${tag}`);
  if(actions.x+actions.width>card.x+card.width+1)problems.push(`ações do item saem do cartão em ${tag}`);
  const outside=await row.evaluate(r=>{const c=r.getBoundingClientRect();return [...r.querySelectorAll(':scope > * :is(input,select,button,label)')].filter(e=>{const b=e.getBoundingClientRect();return b.width>0&&(b.right>c.right+1||b.left<c.left-1)}).map(e=>e.textContent.trim()||e.getAttribute('aria-label')||e.tagName)});
  if(outside.length)problems.push(`campos saem do cartão em ${tag}: ${outside.slice(0,3).join(', ')}`);
  await noOverflow(page,'Solicitações rápidas '+tag);
  if(shots)await row.screenshot({path:`${shots}/solicitacoes-item-${tag}.png`});
  await context.close();
 }
 // ---------- Clube no painel: busca, ficha e mensagem pelo WhatsApp (API real) ----------
 for(const [viewport,theme] of [[{width:1366,height:768},'light'],[{width:390,height:780},'dark']]){
  const {context,page}=await open(viewport,theme,[['tooru_rest','portal-token-demo']]);
  const tag=`${viewport.width}-${theme}`;
  await page.goto(APP+'/restaurante');await page.getByRole('heading',{name:/CENTRAL OPERACIONAL/}).waitFor();
  // Chamados: os dois pedidos rápidos da mesa 05 aparecem num card só, com a quantidade.
  const groupCard=page.locator('.restaurant-call-group');
  await groupCard.waitFor();
  const groupText=await groupCard.innerText();
  if(!/2 pedidos da mesa/.test(groupText)||!groupText.includes('3× Cerveja: Pilsen da casa')||!groupText.includes('Gelo e limão')||!/Atender todos \(2\)/.test(groupText))problems.push('card agrupado da mesa errado em '+tag+': '+groupText.replace(/\s+/g,' '));
  if(await page.locator('.restaurant-call-item').count()!==3)problems.push(`esperava 3 cards de chamado (conta, garçom, mesa 05) em ${tag}, veio ${await page.locator('.restaurant-call-item').count()}`);
  if(shots){await groupCard.scrollIntoViewIfNeeded();await groupCard.screenshot({path:`${shots}/chamados-agrupados-${tag}.png`});}
  // UX6: alteração pendente prende a barra de salvar ao pé da tela; sair pede confirmação Blue Gray (não a do navegador).
  const menuOpen=async()=>{if(viewport.width<900){await page.getByRole('button',{name:'Mais seções'}).click();await page.locator('.restaurant-sidebar').waitFor({state:'visible'});}};
  await menuOpen();await page.locator('.restaurant-sidebar nav').getByRole('button',{name:'Solicitações rápidas',exact:true}).click();
  const footer=page.locator('.restaurant-guest-form-footer');await footer.waitFor();
  if(await footer.evaluate(el=>getComputedStyle(el).position)!=='static')problems.push('barra de salvar presa sem alteração pendente em '+tag);
  await page.locator('.restaurant-quick-routing').first().getByText('Urgente').click();
  if(await footer.evaluate(el=>getComputedStyle(el).position)!=='sticky')problems.push('barra de salvar não ficou presa com alteração pendente em '+tag);
  if(shots)await page.screenshot({path:`${shots}/salvar-pendente-${tag}.png`});
  page.once('dialog',d=>{problems.push('janela nativa do navegador em '+tag);void d.dismiss();});
  await menuOpen();await page.locator('.restaurant-sidebar nav').getByRole('button',{name:'Histórico',exact:true}).click();
  const confirmBox=page.getByRole('dialog',{name:'Confirmação'});await confirmBox.waitFor();await page.waitForTimeout(200);
  await noOverflow(page,'confirmação '+tag);
  if(shots)await page.screenshot({path:`${shots}/confirmacao-${tag}.png`});
  await confirmBox.getByRole('button',{name:'Cancelar'}).click();await confirmBox.waitFor({state:'detached'});
  if(viewport.width<900&&await page.locator('.restaurant-sidebar').isVisible()){await page.locator('.restaurant-mobile-backdrop').click({position:{x:viewport.width-10,y:viewport.height/2}});await page.locator('.restaurant-sidebar').waitFor({state:'hidden'});}
  await page.locator('h1',{hasText:'Solicitações rápidas'}).waitFor();
  await menuOpen();await page.locator('.restaurant-sidebar nav').getByRole('button',{name:'Histórico',exact:true}).click();
  await confirmBox.getByRole('button',{name:'Confirmar'}).click();
  await page.getByRole('heading',{name:'Histórico de chamados'}).waitFor();
  if(viewport.width<900){await page.getByRole('button',{name:'Mais seções'}).click();await page.locator('.restaurant-sidebar').waitFor({state:'visible'});}
  // Link do /equipe para mandar aos funcionários.
  await page.locator('.restaurant-sidebar nav').getByRole('button',{name:'Equipe e aparelhos',exact:true}).click();
  const linkBox=page.locator('.staff-link-box');await linkBox.waitFor();
  if(!(await linkBox.locator('code').innerText()).endsWith('/equipe?restaurante=cantina-ficticia'))problems.push('link do /equipe errado em '+tag);
  await linkBox.getByRole('button',{name:'Copiar link'}).waitFor();
  await noOverflow(page,'Equipe link '+tag);
  if(viewport.width<900){await page.getByRole('button',{name:'Mais seções'}).click();await page.locator('.restaurant-sidebar').waitFor({state:'visible'});}
  await page.locator('.restaurant-sidebar nav').getByRole('button',{name:'Clube de Benefícios',exact:true}).click();
  const searchBox=page.getByRole('searchbox',{name:'Buscar por nome ou WhatsApp'});await searchBox.waitFor();
  await searchBox.fill('9999');await page.getByRole('button',{name:'Buscar',exact:true}).click();
  await page.getByText('Ninguém encontrado para "9999".').waitFor();
  await searchBox.fill('7777');await page.getByRole('button',{name:'Buscar',exact:true}).click();
  await page.getByText('1 cliente encontrado para "7777".').waitFor();
  await page.getByRole('button',{name:'Ver ficha'}).click();
  await page.getByText('Saldo para usar').waitFor();
  await page.getByRole('button',{name:'Pontos vencendo'}).click();
  await page.getByText('Este cliente não tem pontos vencendo nos próximos 30 dias.').waitFor();
  await page.getByRole('button',{name:'Saldo',exact:true}).click();
  const wa=page.getByRole('link',{name:/Abrir WhatsApp para ••••7777/});await wa.waitFor();
  const href=await wa.getAttribute('href');
  if(!href?.startsWith('https://wa.me/5511988887777?text='))problems.push(`link do WhatsApp inesperado em Clube ${tag}: ${href}`);
  if(!/Olá, Ana! Você tem \d+ pontos no Clube Cantina/.test(await page.locator('.club-message-text').innerText()))problems.push('prévia da mensagem do Clube errada em '+tag);
  await page.waitForTimeout(250);await noOverflow(page,'Clube ficha '+tag);
  if(shots)await page.screenshot({path:`${shots}/clube-ficha-${tag}.png`,fullPage:true});
  // Atender cliente no próprio painel: PIN individual, consulta pelo WhatsApp e lançamento pelo valor.
  await page.getByRole('button',{name:'Atender cliente',exact:true}).click();
  await page.getByLabel('Quem está atendendo').selectOption({label:'Bruna Atendente · Garçom'});
  await page.getByLabel('PIN',{exact:true}).fill('482913');
  await page.getByRole('button',{name:'Entrar com PIN'}).click();
  await page.getByText('Atendendo como').waitFor();
  const desk=page.locator('.club-desk');
  await desk.getByLabel('WhatsApp do cliente').fill('(11) 98888-7777');
  await desk.getByRole('button',{name:'Consultar'}).click();
  await desk.getByText('WhatsApp ••••7777').waitFor();
  await desk.getByLabel('Valor da compra (R$)').fill('25,90');
  await desk.getByRole('button',{name:'Lançar pelo valor'}).click();
  await desk.getByText(/25 pontos lançados para Ana/).waitFor();
  await page.waitForTimeout(250);await noOverflow(page,'Clube atender '+tag);
  if(shots)await page.screenshot({path:`${shots}/clube-atender-${tag}.png`,fullPage:true});
  await desk.getByRole('button',{name:'Encerrar atendimento'}).click();
  await desk.getByLabel('Quem está atendendo').waitFor();
  await context.close();
 }
 // ---------- /equipe ----------
 for(const [viewport,theme] of [[{width:390,height:780},'light'],[{width:1280,height:800},'dark']]){
  const {context,page}=await open(viewport,theme,[['tooru_staff','staff-token-demo'],['tooru_vdev','device-token-demo']]);
  await page.goto(APP+'/equipe');await page.waitForLoadState('networkidle').catch(()=>{});await page.waitForTimeout(800);
  await noOverflow(page,`/equipe ${viewport.width} ${theme}`);
  if(shots)await page.screenshot({path:`${shots}/equipe-${viewport.width}-${theme}.png`,fullPage:true});
  await context.close();
 }
 // ---------- UX9: login contextual em aparelho autorizado e sessão direta ----------
 {
  const scoped=await open({width:390,height:780},'dark');
  // A ausência de sessão individual é esperada: somente o aparelho foi autorizado.
  await scoped.context.addCookies([{name:'tooru_vdev',value:'device-token-demo',url:APP}]);
  await scoped.page.goto(APP+'/equipe?restaurante=cantina-ficticia&area=gerencia');
  await scoped.page.getByRole('heading',{name:'Acessar Gerência',exact:true}).waitFor();
  const names=scoped.page.locator('.staff-login-names button');
  await names.first().waitFor();
  if(await names.count()!==1||!(await names.first().innerText()).includes('Gerente Exemplo'))problems.push('UX9: lista da Gerência contém funcionário sem autorização');
  await noOverflow(scoped.page,'UX9 login Gerência');
  await scoped.page.goto(APP+'/equipe?restaurante=cantina-ficticia&area=salao');
  await scoped.page.getByRole('button',{name:/Bruna Atendente/}).click();
  await scoped.page.getByLabel('PIN',{exact:true}).fill('482913');
  await scoped.page.getByRole('button',{name:'Entrar',exact:true}).click();
  await scoped.page.getByRole('heading',{name:'Mesas e chamados',exact:true}).waitFor();
  if(await scoped.page.getByRole('heading',{name:'Equipe',exact:true}).count())problems.push('UX9: o atalho de Salão exibiu o painel de gerência');
  await noOverflow(scoped.page,'UX9 salão');
  await scoped.context.close();
  const manager=await open({width:1280,height:800},'light',[['tooru_staff','staff-token-demo'],['tooru_vdev','device-token-demo']]);
  await manager.page.goto(APP+'/equipe?restaurante=cantina-ficticia&area=gerencia');
  await manager.page.getByRole('heading',{name:'Equipe',exact:true}).waitFor();
  if(await manager.page.getByRole('heading',{name:'Mesas e chamados',exact:true}).count())problems.push('UX9: a Gerência exibiu ferramentas de outro atalho');
  await noOverflow(manager.page,'UX9 gerente em sessão ativa');
  await manager.context.close();
 }
 // ---------- NFC e fila (página do cliente segue sempre o visual claro do restaurante) ----------
 for(const viewport of [{width:360,height:740},{width:430,height:900}]){
  const {context,page}=await open(viewport,'light');
  await page.goto(APP+'/t/'+TAG);
  await page.getByRole('button',{name:/Chamar Garçom/}).first().waitFor({timeout:15000});
  await page.waitForTimeout(600);
  await noOverflow(page,'NFC '+viewport.width);
  if(shots)await page.screenshot({path:`${shots}/nfc-${viewport.width}.png`,fullPage:true});
  await page.getByRole('button',{name:/Clube Cantina/}).click();
  await page.getByRole('dialog',{name:'Clube Cantina'}).waitFor();await page.waitForTimeout(400);
  await noOverflow(page,'NFC clube '+viewport.width);
  if(shots)await page.screenshot({path:`${shots}/nfc-clube-${viewport.width}.png`});
  await page.keyboard.press('Escape');await page.getByRole('dialog',{name:'Clube Cantina'}).waitFor({state:'detached'});
  // UX8: "Pedir a Conta" espera 5 s e pode ser desfeito sem chegar à equipe.
  if(viewport.width===360){
   const bill=page.locator('[data-action="bill"]');
   await page.waitForFunction(()=>{const b=document.querySelector('[data-action="bill"]');return b&&!b.disabled&&!/Consultando/.test(b.textContent||'');});
   await bill.click();await bill.getByText('Desfazer',{exact:true}).waitFor();
   await bill.getByText('Enviando em 4 s. Toque para desfazer.').waitFor();
   if(shots)await bill.screenshot({path:`${shots}/nfc-desfazer-conta-${viewport.width}.png`});
   await bill.click();await bill.getByText('Pedir a Conta',{exact:true}).waitFor();
   await page.waitForTimeout(5000);
   if((await bill.innerText()).includes('Solicitação enviada'))problems.push('conta enviada mesmo depois de desfazer');
  }
  // UX8: cardápio com atalho de categorias preso no topo e "Tenho interesse" ao lado do preço.
  await page.getByRole('button',{name:/Ver Cardápio/}).first().click();
  const menuDialog=page.getByRole('dialog',{name:'Explore o cardápio'});await menuDialog.waitFor();
  await menuDialog.getByRole('navigation',{name:'Categorias do cardápio'}).waitFor();await page.waitForTimeout(500);
  await noOverflow(page,'NFC cardápio '+viewport.width);
  if(shots)await page.screenshot({path:`${shots}/nfc-cardapio-${viewport.width}.png`});
  await menuDialog.getByRole('button',{name:'Fechar cardápio'}).click();await menuDialog.waitFor({state:'detached'});
  // Bebida com quantidade: Cerveja > Pilsen da casa, 3 unidades; tocar de novo soma no mesmo pedido.
  await page.getByRole('button',{name:/Pedir mais uma bebida/}).first().click();
  await page.getByRole('dialog',{name:'Pedir mais uma bebida'}).waitFor();
  await page.getByRole('button',{name:'Cerveja — ver opções'}).click();
  const beer=page.getByRole('dialog',{name:'Cerveja'});await beer.waitFor();
  await beer.getByRole('button',{name:'Aumentar quantidade de Pilsen da casa',exact:true}).click();await beer.getByRole('button',{name:'Aumentar quantidade de Pilsen da casa',exact:true}).click();
  // A mesa 01 é a mesma nos dois tamanhos de tela: o segundo passa já com o pedido do primeiro e soma.
  const firstRound=viewport.width===360,before=firstRound?0:4;
  if(shots)await page.screenshot({path:`${shots}/nfc-quantidade-escolha-${viewport.width}.png`});
  await beer.getByRole('button',{name:/^Pilsen da casa — /}).click();
  await beer.getByText(`Já pedido: ${before+3}. Toque para pedir mais 1`).waitFor();
  await page.waitForTimeout(300);await noOverflow(page,'NFC quantidade '+viewport.width);
  if(shots)await page.screenshot({path:`${shots}/nfc-quantidade-${viewport.width}.png`});
  await beer.getByRole('button',{name:new RegExp(`Pilsen da casa — já pedido ${before+3}`)}).click();
  await beer.getByText(`Já pedido: ${before+4}. Toque para pedir mais 1`).waitFor();
  await context.close();
  // Link enviado aos funcionários já preenche o restaurante na tela de autorização do aparelho.
  const pair=await open(viewport,'light');
  await pair.page.goto(APP+'/equipe?restaurante=cantina-ficticia');
  const slugField=pair.page.getByLabel('Identificador do restaurante');await slugField.waitFor();
  if(await slugField.inputValue()!=='cantina-ficticia')problems.push('link do /equipe não preencheu o restaurante');
  await pair.context.close();
  const fila=await open(viewport,'light');
  await fila.page.goto(APP+'/fila/'+WL);
  await fila.page.getByText('Cantina Fictícia').first().waitFor();await fila.page.waitForTimeout(400);
  await noOverflow(fila.page,'fila '+viewport.width);
  if(shots)await fila.page.screenshot({path:`${shots}/fila-${viewport.width}.png`,fullPage:true});
  await fila.context.close();
 }
 assert.deepEqual(problems,[],'problemas encontrados:\n'+problems.join('\n'));
 console.log('vertice_full_ui_sweep: ok');
}finally{await browser.close();server.close();}
