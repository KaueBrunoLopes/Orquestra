// Campanhas e "Tenho interesse" (E6, 06/12/2026): NFC e painel do restaurante com API simulada, nomes fictícios.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';

const shots=process.env.CAMPAIGN_SHOTS||'';
if(shots)mkdirSync(shots,{recursive:true});
const later=(days)=>new Date(Date.now()+days*86400000).toISOString();
const PHOTO_SVG='<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675"><rect width="1200" height="675" fill="#e9a23b"/><circle cx="600" cy="330" r="170" fill="#fff3d6"/><text x="600" y="600" font-family="sans-serif" font-size="44" fill="#5a3200" text-anchor="middle">Foto fictícia</text></svg>';
const PROD='vmp_0123456789abcdef0123';
const browser=await chromium.launch({headless:true});
const noOverflow=async(page,label)=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,'sem rolagem horizontal: '+label);
try{
 // ---------- NFC ----------
 for(const [width,scheme] of [[320,'light'],[390,'dark']]){
  const context=await browser.newContext({viewport:{width,height:844},colorScheme:scheme}),page=await context.newPage(),sent=[];
  await page.route('**/api/v1/**',async route=>{
   const req=route.request(),p=new URL(req.url()).pathname,m=req.method();
   const json=(status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(p==='/api/v1/public/tags/tag_demo')return json(200,{restaurant:'Restaurante Fictício',logoUrl:null,coverUrl:null,menuUrl:null,table:'07',primaryColor:'#0f4c81',accentColor:'#e6f0ff',welcomeMessage:'Bem-vindo',welcomeSubtitle:'',buttonOrder:['MENU','WAITER','QUICK','BILL'],
    nativeMenuEnabled:true,guestInfo:{wifi:null,hours:null,accessibility:null,notice:null,social:{}},quickItems:[],
    campaigns:[{id:'cmp_happyhour01',title:'Happy hour: chope em dobro',text:'Peça ao garçom. Válido até 19h.',photoUrl:'https://imagens.example/chope.svg',interest:true}]});
   if(p.endsWith('/quick-requests')&&m==='GET')return json(200,{requests:[],pendingItems:sent.map(b=>b.itemId)});
   if(p.endsWith('/quick-requests')&&m==='POST'){const b=req.postDataJSON();assert.ok(req.headers()['idempotency-key']);sent.push(b);return json(201,{ok:true});}
   if(p.endsWith('/vertice/menu'))return json(200,{categories:[{id:'vmc_0123456789abcdef',name:'Lanches',position:0}],
    products:[{id:PROD,categoryId:'vmc_0123456789abcdef',name:'Burger da casa',description:'Pão, carne e queijo.',priceCents:3900,photoUrl:null,availability:'AVAILABLE',position:0,revision:1},
     {id:'vmp_fedcba9876543210fedc',categoryId:'vmc_0123456789abcdef',name:'Torta',description:'',priceCents:1500,photoUrl:null,availability:'SOLD_OUT',position:1,revision:1}]});
   if(p.endsWith('/vertice/orders/context'))return json(404,{error:{code:'VERTICE_ORDERS_NOT_AVAILABLE'}});
   if(p.endsWith('/open'))return json(200,{ok:true});
   if(p.endsWith('/requests'))return json(200,{requests:[],tablePending:{WAITER:false,BILL:false}});
   return json(404,{error:{code:'NOT_AVAILABLE'}});
  });
  await page.route('https://imagens.example/**',route=>route.fulfill({status:200,contentType:'image/svg+xml',body:PHOTO_SVG}));
  await page.goto('http://127.0.0.1:4173/t/tag_demo');
  const card=page.locator('.client-campaign');
  await card.getByRole('heading',{name:'Happy hour: chope em dobro'}).waitFor();
  assert.match(await card.innerText(),/SÓ AGORA[\s\S]*Peça ao garçom/);
  await page.waitForFunction(()=>{const i=document.querySelector('.client-campaign img');return !!i&&i.complete&&i.naturalWidth>0;});
  await noOverflow(page,'nfc '+width);
  if(shots){await page.waitForTimeout(900);await page.screenshot({path:`${shots}/nfc-campanha-${scheme}-${width}.png`,fullPage:true});}
  await card.getByRole('button',{name:'Quero aproveitar'}).click();
  await card.getByRole('button',{name:'Equipe avisada'}).waitFor();
  assert.deepEqual(sent.at(-1),{itemId:'cp_cmp_happyhour01'});
  // Cardápio informativo (sem pedidos): "Tenho interesse" só no produto disponível.
  await page.locator('[data-action="menu"]').click();
  await page.getByRole('heading',{name:'Explore o cardápio'}).waitFor();
  await page.getByRole('button',{name:'Tenho interesse em Burger da casa'}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Tenho interesse em Torta'}).count(),0,'esgotado sem botão');
  await page.getByText('Toque em “Tenho interesse” e a equipe vem até a mesa.').waitFor();
  if(shots){await page.waitForTimeout(700);await page.screenshot({path:`${shots}/nfc-cardapio-interesse-${scheme}-${width}.png`});}
  await page.getByRole('button',{name:'Tenho interesse em Burger da casa'}).click();
  await page.getByRole('button',{name:'Equipe avisada sobre Burger da casa'}).waitFor();
  assert.deepEqual(sent.at(-1),{itemId:'mp_'+PROD});
  await context.close();
 }
 // ---------- /restaurante: aba Campanhas ----------
 {
  const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage(),puts=[];
  let stored=[],version=0;
  await page.route('**/api/v1/**',async route=>{
   const req=route.request(),p=new URL(req.url()).pathname,m=req.method();
   const json=(status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(p.endsWith('/restaurant/dashboard'))return json(200,{restaurant:'Restaurante Fictício',primaryColor:'#0f4c81',accentColor:'#e6f0ff',tables:[],pendingRequests:[],serverTime:new Date().toISOString(),snapshotVersion:1,expiresAt:later(1)});
   if(p.endsWith('/restaurant/settings'))return json(200,{soundEnabled:false,soundId:'soft',sounds:['soft'],tableViewMode:'AUTO'});
   if(p.endsWith('/restaurant/vertice/modules'))return json(200,{modules:{menu:false,staff:false,orders:false,loyalty:false}});
   if(p.endsWith('/restaurant/campaigns')&&m==='GET')return json(200,{campaigns:stored,version,interestThisMonth:{cmp_happyhour01:4}});
   if(p.endsWith('/restaurant/campaigns')&&m==='PUT'){const b=req.postDataJSON();puts.push(b);assert.equal(b.version,version);stored=b.campaigns;version++;return json(200,{saved:true,campaigns:stored,version});}
   if(p.endsWith('/restaurant/history'))return json(200,{requests:[]});
   return json(404,{error:{code:'NOT_AVAILABLE'}});
  });
  await page.routeWebSocket('**/api/v1/restaurant/stream',socket=>socket.onMessage(message=>{if(message==='ping')socket.send('pong');}));
  await page.goto('http://127.0.0.1:4173/restaurante');
  await page.getByRole('button',{name:'Campanhas'}).click();
  await page.getByRole('heading',{name:'Campanhas',level:2}).waitFor();
  await page.getByText('Nenhuma campanha ainda.',{exact:false}).waitFor();
  await page.getByRole('button',{name:'Adicionar campanha'}).click();
  await page.getByLabel('Título').fill('Happy hour: chope em dobro');
  await page.getByLabel('Texto (opcional)').fill('Peça ao garçom.');
  await page.getByRole('button',{name:'Seg',exact:true}).click(); // tira segunda
  await page.getByRole('button',{name:'Sáb',exact:true}).click(); // põe sábado
  await page.getByLabel('Começa').fill('17:00');
  await page.getByLabel('Termina').fill('19:00');
  await page.getByLabel(/Mesas \(opcional/).fill('01, Varanda');
  await page.getByRole('checkbox',{name:'Ativa',exact:true}).check();
  if(shots)await page.screenshot({path:`${shots}/restaurante-campanhas-1440.png`,fullPage:true});
  await page.getByRole('button',{name:'Salvar campanhas'}).click();
  await page.getByText('Campanhas salvas.',{exact:false}).waitFor();
  const saved=puts[0].campaigns[0];
  assert.match(saved.id,/^cmp_[A-Za-z0-9_-]{6,40}$/);
  assert.deepEqual({...saved,id:'x'},{id:'x',enabled:true,title:'Happy hour: chope em dobro',text:'Peça ao garçom.',days:[2,3,4,5,6],start:'17:00',end:'19:00',tables:['01','Varanda'],interest:true});
  await page.getByRole('button',{name:'Campanhas salvas'}).waitFor();
  await page.setViewportSize({width:390,height:844});
  await noOverflow(page,'restaurante 390');
  await context.close();
 }
 console.log('vertice_campaigns_ui: ok');
}finally{await browser.close();}
