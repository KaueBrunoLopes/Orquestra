// Pesquisa de satisfação (E7, 06/12/2026): estrelas no agradecimento da conta e aba Satisfação, com API simulada e nomes fictícios.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';

const shots=process.env.SATISFACTION_SHOTS||'';
if(shots)mkdirSync(shots,{recursive:true});
const later=(days)=>new Date(Date.now()+days*86400000).toISOString();
const REVIEW='https://search.google.com/local/writereview?placeid=FICTICIO123';
const browser=await chromium.launch({headless:true});
const noOverflow=async(page,label)=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,'sem rolagem horizontal: '+label);
try{
 // ---------- NFC: depois de pedir a conta ----------
 for(const [width,scheme] of [[320,'light'],[390,'dark']]){
  const context=await browser.newContext({viewport:{width,height:844},colorScheme:scheme}),page=await context.newPage(),sent=[];
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/,route=>route.abort());
  let answered=false;
  await page.route('**/api/v1/**',async route=>{
   const req=route.request(),p=new URL(req.url()).pathname,m=req.method();
   const json=(status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(p==='/api/v1/public/tags/tag_demo')return json(200,{restaurant:'Restaurante Fictício',logoUrl:null,coverUrl:null,menuUrl:null,table:'07',primaryColor:'#0f4c81',accentColor:'#e6f0ff',welcomeMessage:'Bem-vindo',welcomeSubtitle:'',buttonOrder:['MENU','WAITER','QUICK','BILL'],
    nativeMenuEnabled:false,guestInfo:{wifi:null,hours:null,accessibility:null,notice:null,social:{}},quickItems:[],campaigns:[]});
   if(p.endsWith('/open'))return json(200,{ok:true});
   if(p.endsWith('/requests')&&m==='GET')return json(200,{requests:[{id:'req_bill1',type:'BILL',status:'PENDING',created_at:new Date().toISOString()}],tablePending:{WAITER:false,BILL:true},reviewUrl:REVIEW,survey:{answered}});
   if(p.endsWith('/satisfaction')&&m==='POST'){sent.push(req.postDataJSON());answered=true;return json(201,{saved:true});}
   if(p.endsWith('/quick-requests'))return json(200,{requests:[],pendingItems:[]});
   return json(404,{error:{code:'NOT_AVAILABLE'}});
  });
  await page.goto('http://127.0.0.1:4173/t/tag_demo');
  const survey=page.locator('.client-survey');
  await survey.getByRole('heading',{name:'Como foi a sua visita?'}).waitFor();
  // O link do Google aparece desde o início, antes de qualquer nota.
  assert.equal(await page.getByRole('link',{name:/Avaliar no Google/}).getAttribute('href'),REVIEW);
  assert.equal(await survey.getByRole('button',{name:'Enviar resposta'}).count(),0,'sem nota, sem envio');
  await survey.getByRole('radio',{name:/^2 de 5/}).click();
  await survey.getByText('O que podemos melhorar?').waitFor();
  await survey.getByRole('button',{name:'Tempo de espera'}).click();
  // Trocar para nota alta zera os marcadores de "melhorar".
  await survey.getByRole('radio',{name:/^5 de 5/}).click();
  await survey.getByText('O que você mais gostou?').waitFor();
  assert.equal(await survey.getByRole('button',{name:'Tempo de espera'}).getAttribute('aria-pressed'),'false');
  for(const tag of ['Comida','Atendimento','Ambiente'])await survey.getByRole('button',{name:tag}).click();
  assert.equal(await survey.getByRole('button',{name:'Preço'}).isDisabled(),true,'no máximo 3');
  for(const box of await survey.locator('.client-survey-star,.client-survey-tag,.client-survey-send').all()){const b=await box.boundingBox();assert.ok(b&&b.height>=44,'alvo de toque');}
  await noOverflow(page,'nfc '+width);
  if(shots){await page.waitForTimeout(500);await survey.screenshot({path:`${shots}/nfc-pesquisa-${scheme}-${width}.png`});}
  await survey.getByRole('button',{name:'Enviar resposta'}).click();
  await page.getByText('Obrigado pela resposta!').waitFor();
  assert.deepEqual(sent,[{rating:5,tags:['COMIDA','ATENDIMENTO','AMBIENTE']}]);
  assert.equal(await page.getByRole('link',{name:/Avaliar no Google/}).count(),1,'Google continua depois da resposta');
  await context.close();
 }
 // ---------- /restaurante: aba Satisfação ----------
 {
  const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage(),puts=[];
  let enabled=false;
  const summary={count:12,average:4.3,distribution:[1,0,1,4,6],liked:{COMIDA:7,ATENDIMENTO:5,AMBIENTE:2},improve:{TEMPO:2,PRECO:1}};
  await page.route('**/api/v1/**',async route=>{
   const req=route.request(),p=new URL(req.url()).pathname,m=req.method();
   const json=(status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(p.endsWith('/restaurant/dashboard'))return json(200,{restaurant:'Restaurante Fictício',primaryColor:'#0f4c81',accentColor:'#e6f0ff',tables:[],pendingRequests:[],serverTime:new Date().toISOString(),snapshotVersion:1,expiresAt:later(1)});
   if(p.endsWith('/restaurant/settings'))return json(200,{soundEnabled:false,soundId:'soft',sounds:['soft'],tableViewMode:'AUTO'});
   if(p.endsWith('/restaurant/vertice/modules'))return json(200,{modules:{menu:false,staff:false,orders:false,loyalty:false}});
   if(p.endsWith('/restaurant/satisfaction')&&m==='GET')return json(200,{enabled,summary});
   if(p.endsWith('/restaurant/satisfaction')&&m==='PUT'){const b=req.postDataJSON();puts.push(b);enabled=b.enabled;return json(200,{enabled});}
   if(p.endsWith('/restaurant/history'))return json(200,{requests:[]});
   return json(404,{error:{code:'NOT_AVAILABLE'}});
  });
  await page.routeWebSocket('**/api/v1/restaurant/stream',socket=>socket.onMessage(message=>{if(message==='ping')socket.send('pong');}));
  await page.goto('http://127.0.0.1:4173/restaurante');
  await page.getByRole('button',{name:'Satisfação'}).click();
  await page.getByRole('heading',{name:'Satisfação dos clientes'}).waitFor();
  await page.getByText('12 respostas').waitFor();
  assert.match(await page.locator('.restaurant-satisfaction-average').innerText(),/4,3/);
  assert.match(await page.locator('.restaurant-satisfaction-card',{hasText:'O que mais gostaram'}).innerText(),/Comida\s*7[\s\S]*Atendimento\s*5/);
  assert.match(await page.locator('.restaurant-satisfaction-card',{hasText:'O que pode melhorar'}).innerText(),/Tempo de espera\s*2/);
  const fiveWidth=await page.locator('.restaurant-satisfaction-bar>span').first().evaluate(el=>el.style.width);
  assert.equal(fiveWidth,'100%','nota 5 é a mais comum');
  await page.getByRole('checkbox',{name:/Pesquisa de satisfação/}).click(); // controlado: marca depois que o servidor confirma
  await page.getByText('Pesquisa ligada.',{exact:false}).waitFor();
  assert.deepEqual(puts,[{enabled:true}]);
  assert.equal(await page.getByRole('checkbox',{name:/Pesquisa de satisfação/}).isChecked(),true);
  if(shots){await page.waitForTimeout(400);await page.screenshot({path:`${shots}/restaurante-satisfacao-1440.png`,fullPage:true});}
  await page.setViewportSize({width:390,height:844});
  await noOverflow(page,'restaurante 390');
  await context.close();
 }
 console.log('vertice_satisfaction_ui: ok');
}finally{await browser.close();}
