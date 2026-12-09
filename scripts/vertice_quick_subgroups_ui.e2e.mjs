// Subgrupos dentro das opções do botão próprio (06/12/2026): NFC e editor do painel com API simulada, nomes fictícios.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';

const shots=process.env.SUBGROUP_SHOTS||'';
if(shots)mkdirSync(shots,{recursive:true});
const later=(days)=>new Date(Date.now()+days*86400000).toISOString();
const DRINK={id:'qi_drink',label:'Pedir mais uma bebida',featured:true,options:['Repetir a mesma bebida','Cerveja','Refrigerante'],suboptions:[[],['Marca Alfa','Marca Beta','Marca Gama'],[]]};
const browser=await chromium.launch({headless:true});
try{
 // ---------- NFC ----------
 {
  const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage(),sent=[];
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/,route=>route.abort());
  await page.route('**/api/v1/**',async route=>{
   const req=route.request(),p=new URL(req.url()).pathname,m=req.method();
   const json=(status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(p==='/api/v1/public/tags/tag_demo')return json(200,{restaurant:'Restaurante Fictício',logoUrl:null,coverUrl:null,menuUrl:null,table:'07',primaryColor:'#0f4c81',accentColor:'#e6f0ff',welcomeMessage:'Bem-vindo',welcomeSubtitle:'',buttonOrder:['MENU','WAITER','QUICK','BILL'],
    nativeMenuEnabled:false,guestInfo:{wifi:null,hours:null,accessibility:null,notice:null,social:{}},quickItems:[DRINK,{id:'qi_water',label:'Água'}],campaigns:[]});
   if(p.endsWith('/quick-requests')&&m==='GET')return json(200,{requests:[],pendingItems:sent.map(b=>b.sub?`qi_drink.o2.s${DRINK.suboptions[1].indexOf(b.sub)+1}`:'qi_drink.o1')});
   if(p.endsWith('/quick-requests')&&m==='POST'){sent.push(req.postDataJSON());return json(201,{ok:true});}
   if(p.endsWith('/open'))return json(200,{ok:true});
   if(p.endsWith('/requests'))return json(200,{requests:[],tablePending:{WAITER:false,BILL:false}});
   return json(404,{error:{code:'NOT_AVAILABLE'}});
  });
  await page.goto('http://127.0.0.1:4173/t/tag_demo');
  await page.getByRole('button',{name:/Pedir mais uma bebida/}).click();
  const options=page.getByRole('dialog',{name:'Pedir mais uma bebida'});
  await options.waitFor();
  await options.getByRole('button',{name:'Cerveja — ver opções'}).waitFor();
  assert.match(await options.getByRole('button',{name:'Cerveja — ver opções'}).innerText(),/3 opções/);
  await options.getByRole('button',{name:'Cerveja — ver opções'}).click();
  const sub=page.getByRole('dialog',{name:'Cerveja'});
  await sub.getByText('ESCOLHA O ITEM').waitFor();
  if(shots){await page.waitForTimeout(500);await page.screenshot({path:`${shots}/nfc-subgrupo-390.png`});}
  // Opções do botão próprio têm quantidade (07/12/2026): um item já pedido continua tocável para pedir mais.
  await sub.getByRole('button',{name:'Aumentar quantidade de Marca Alfa'}).click();
  await sub.getByRole('button',{name:'Aumentar quantidade de Marca Alfa'}).click();
  await sub.getByRole('button',{name:'Aumentar quantidade de Marca Beta'}).click();
  await sub.getByRole('button',{name:'Marca Beta — pedir 2'}).click();
  await sub.getByRole('button',{name:'Marca Beta — já pedido 1, pedir mais 1'}).waitFor();
  assert.deepEqual(sent,[{itemId:'qi_drink',option:'Cerveja',sub:'Marca Beta',quantity:2}]);
  await sub.getByRole('button',{name:'Marca Alfa — pedir 3'}).click();
  assert.deepEqual(sent.at(-1),{itemId:'qi_drink',option:'Cerveja',sub:'Marca Alfa',quantity:3});
  // Fechar o subgrupo volta para as opções; opção sem subgrupo pede direto.
  await sub.getByRole('button',{name:/^Fechar/}).click();
  await options.getByRole('button',{name:'Repetir a mesma bebida — pedir 1'}).click();
  await page.waitForFunction(()=>true);
  await options.getByRole('button',{name:'Repetir a mesma bebida — já pedido 1, pedir mais 1'}).waitFor();
  assert.deepEqual(sent.at(-1),{itemId:'qi_drink',option:'Repetir a mesma bebida'});
  await context.close();
 }
 // ---------- Painel: editor de Solicitações rápidas ----------
 {
  const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage(),puts=[];
  let items=[{id:'qi_drink',label:'Pedir mais uma bebida',enabled:true,featured:true,options:['Cerveja','Refrigerante']}],version=1;
  await page.route('**/api/v1/**',async route=>{
   const req=route.request(),p=new URL(req.url()).pathname,m=req.method();
   const json=(status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(p.endsWith('/restaurant/dashboard'))return json(200,{restaurant:'Restaurante Fictício',primaryColor:'#0f4c81',accentColor:'#e6f0ff',tables:[],pendingRequests:[],serverTime:new Date().toISOString(),snapshotVersion:1,expiresAt:later(1)});
   if(p.endsWith('/restaurant/settings'))return json(200,{soundEnabled:false,soundId:'soft',sounds:['soft'],tableViewMode:'AUTO'});
   if(p.endsWith('/restaurant/quick-catalog')&&m==='GET')return json(200,{items,version});
   if(p.endsWith('/restaurant/quick-catalog')&&m==='PUT'){const b=req.postDataJSON();puts.push(b);items=b.items;version++;return json(200,{items,version});}
   if(p.endsWith('/restaurant/history'))return json(200,{requests:[]});
   return json(404,{error:{code:'NOT_AVAILABLE'}});
  });
  await page.routeWebSocket('**/api/v1/restaurant/stream',socket=>socket.onMessage(message=>{if(message==='ping')socket.send('pong');}));
  await page.goto('http://127.0.0.1:4173/restaurante');
  await page.getByRole('button',{name:'Solicitações rápidas'}).click();
  await page.getByText('Subgrupos (opcional)',{exact:false}).waitFor();
  await page.locator('.restaurant-quick-subgroup summary',{hasText:'Cerveja'}).click();
  await page.getByLabel('Itens de Cerveja').fill('Marca Alfa\nMarca Beta\n');
  if(shots){await page.waitForTimeout(300);await page.locator('.restaurant-quick-subgroups').screenshot({path:`${shots}/painel-subgrupos-1440.png`});}
  await page.getByRole('button',{name:/Salvar/}).click();
  await page.waitForFunction(()=>true);
  for(let i=0;i<50&&!puts.length;i++)await page.waitForTimeout(100);
  assert.deepEqual(puts[0].items[0].suboptions,[['Marca Alfa','Marca Beta'],[]]);
  // Renomear a opção mantém o subgrupo de quem não mudou e a ordem segue as opções.
  await page.locator('.restaurant-quick-subgroup summary',{hasText:'Cerveja'}).waitFor();
  assert.match(await page.locator('.restaurant-quick-subgroup',{hasText:'Cerveja'}).innerText(),/2 itens/);
  await context.close();
 }
 console.log('vertice_quick_subgroups_ui: ok');
}finally{await browser.close();}
