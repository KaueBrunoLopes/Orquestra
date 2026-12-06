// Indicadores (E8, 06/12/2026): aba Indicadores do /restaurante com API simulada e nomes fictícios.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';

const shots=process.env.INDICATORS_SHOTS||'';
if(shots)mkdirSync(shots,{recursive:true});
const later=(days)=>new Date(Date.now()+days*86400000).toISOString();
const hours=[0,0,0,0,0,0,0,0,0,0,0,2,9,14,6,1,0,0,3,8,12,7,2,0];
const full={period:7,onTimeMinutes:5,
 calls:{total:64,waiter:30,bill:18,quick:16,attended:61,averageMinutes:3.2,onTimePercent:84,byHour:hours,
  topQuick:[{label:'Água sem gás',count:7},{label:'Gelo e limão',count:5},{label:'Talheres',count:4}]},
 tables:{occupancies:41,averageMinutes:74},
 menuInterest:[{label:'Interesse: Bolo de pote',count:6},{label:'Interesse: Torta de limão',count:2}],
 campaigns:[{label:'Campanha: Chope em dobro',count:9}],
 satisfaction:{count:12,average:4.4,distribution:[0,1,1,3,7]},
 waitlist:{hours:48,joined:15,seated:11,gaveUp:3,averageWaitMinutes:18.5},
 club:{members:120,newMembers:9,pointsEarned:4310,redemptions:6}};
const empty={...full,period:1,calls:{...full.calls,total:0,waiter:0,bill:0,quick:0,attended:0,averageMinutes:null,onTimePercent:null,byHour:new Array(24).fill(0),topQuick:[]},
 tables:{occupancies:0,averageMinutes:null},menuInterest:null,campaigns:null,satisfaction:null,waitlist:null,club:null};
const browser=await chromium.launch({headless:true});
const noOverflow=async(page,label)=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,'sem rolagem horizontal: '+label);
try{
 for(const theme of ['light','dark']){
  const context=await browser.newContext({viewport:{width:1440,height:1000},colorScheme:theme}),page=await context.newPage(),asked=[];
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/,route=>route.abort());
  if(theme==='dark')await page.addInitScript(()=>localStorage.setItem('orquestra.restaurant.color-mode','dark'));
  await page.route('**/api/v1/**',async route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname;
   const json=(status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(p.endsWith('/restaurant/dashboard'))return json(200,{restaurant:'Restaurante Fictício',primaryColor:'#0f4c81',accentColor:'#e6f0ff',tables:[],pendingRequests:[],serverTime:new Date().toISOString(),snapshotVersion:1,expiresAt:later(1)});
   if(p.endsWith('/restaurant/settings'))return json(200,{soundEnabled:false,soundId:'soft',sounds:['soft'],tableViewMode:'AUTO'});
   if(p.endsWith('/restaurant/vertice/modules'))return json(200,{modules:{menu:false,staff:false,orders:false,loyalty:false}});
   if(p.endsWith('/restaurant/indicators')){const days=url.searchParams.get('days');asked.push(days);return json(200,days==='1'?empty:{...full,period:Number(days)});}
   return json(404,{error:{code:'NOT_AVAILABLE'}});
  });
  await page.routeWebSocket('**/api/v1/restaurant/stream',socket=>socket.onMessage(message=>{if(message==='ping')socket.send('pong');}));
  await page.goto('http://127.0.0.1:4173/restaurante');
  await page.getByRole('button',{name:'Indicadores'}).click();
  await page.getByRole('heading',{name:'Indicadores'}).waitFor();
  await page.getByText('Últimos 7 dias').waitFor();
  assert.equal(asked[0],'7','padrão 7 dias');
  const tiles=page.locator('.restaurant-indicators-tiles');
  assert.match(await tiles.innerText(),/64\s*Chamados/);
  assert.match(await tiles.innerText(),/3,2 min\s*Tempo médio até atender/);
  assert.match(await tiles.innerText(),/84%\s*Atendidos em até 5 min/);
  assert.match(await tiles.innerText(),/1 h 14[\s\S]*por mesa/);
  // Gráfico por hora: 24 barras, a maior com 100%, dica ao passar o mouse e tabela equivalente.
  const bars=page.locator('.restaurant-indicators-bar');
  const barColor=await page.locator('.restaurant-indicators-bar>span').nth(13).evaluate(el=>getComputedStyle(el).backgroundColor);
  assert.equal(barColor,theme==='dark'?'rgb(147, 197, 253)':'rgb(37, 99, 235)','cor da barra segue o modo');
  assert.equal(await bars.count(),24);
  assert.equal(await bars.nth(13).locator('span').evaluate(el=>el.style.height),'100%');
  await page.getByText('Mais movimento: 13h às 14h').waitFor();
  await bars.nth(20).hover();
  await page.getByText('20h às 21h: 12 chamados').waitFor();
  await page.getByText('Ver em tabela').click();
  assert.equal(await page.locator('.restaurant-indicators-table tbody tr').count(),24);
  for(const title of ['Pedidos rápidos mais usados','Interesse no cardápio','Campanhas','Satisfação','Fila de espera','Clube de Benefícios'])
   await page.locator('.restaurant-indicators-card h2',{hasText:title}).waitFor();
  assert.match(await page.locator('.restaurant-indicators-card',{hasText:'Fila de espera'}).innerText(),/Entraram\s*15[\s\S]*Sentaram\s*11[\s\S]*18,5 min/);
  assert.match(await page.locator('.restaurant-indicators-card',{hasText:'Clube de Benefícios'}).innerText(),/Pontos dados\s*4\.310/);
  if(shots){await page.waitForTimeout(400);await page.screenshot({path:`${shots}/restaurante-indicadores-${theme}-1440.png`,fullPage:true});}
  // 24 horas sem movimento: blocos de módulo somem e os números viram traço.
  await page.getByRole('button',{name:'24 horas'}).click();
  await page.getByText('Sem chamados no período').waitFor();
  assert.equal(await page.getByRole('button',{name:'24 horas'}).getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('.restaurant-indicators-card h2',{hasText:'Clube de Benefícios'}).count(),0);
  assert.equal(await page.locator('.restaurant-indicators-card h2',{hasText:'Fila de espera'}).count(),0);
  await page.getByText('Nenhum pedido rápido no período.').waitFor();
  assert.deepEqual(asked,['7','1']);
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'30 dias'}).click();
  await page.getByText('Últimos 30 dias').waitFor();
  await noOverflow(page,'indicadores 390');
  if(shots&&theme==='light'){await page.waitForTimeout(400);await page.locator('.restaurant-indicators').screenshot({path:`${shots}/restaurante-indicadores-390.png`});}
  await context.close();
 }
 console.log('vertice_indicators_ui: ok');
}finally{await browser.close();}
