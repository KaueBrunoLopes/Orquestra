// Fila de espera (E7, 06/12/2026): página /fila e aba do painel com API simulada, nomes fictícios.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';

const shots=process.env.WAITLIST_SHOTS||'';
if(shots)mkdirSync(shots,{recursive:true});
const later=(days)=>new Date(Date.now()+days*86400000).toISOString();
const ago=(min)=>new Date(Date.now()-min*60000).toISOString();
const ID='wl_0123abcd-0000-4000-8000-0123456789ab';
const browser=await chromium.launch({headless:true});
const noOverflow=async(page,label)=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,'sem rolagem horizontal: '+label);
try{
 // ---------- /fila: cliente entra, acompanha e é chamado ----------
 for(const width of [320,390]){
  const context=await browser.newContext({viewport:{width,height:844}}),page=await context.newPage(),posts=[];
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/,route=>route.abort());
  let mine=null,waiting=3;
  await page.route('**/api/v1/**',async route=>{
   const req=route.request(),p=new URL(req.url()).pathname,m=req.method();
   const json=(status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(p===`/api/v1/public/queue/${ID}`&&m==='GET')return json(200,{restaurant:'Restaurante Fictício',logoUrl:null,primaryColor:'#7a1f2b',accentColor:'#f4ede4',enabled:true,waiting,mine});
   if(p===`/api/v1/public/queue/${ID}`&&m==='POST'){const b=req.postDataJSON();posts.push(b);mine={status:'WAITING',name:b.name,partySize:b.partySize,position:4,calledAt:null};waiting=4;return json(201,{mine});}
   if(p===`/api/v1/public/queue/${ID}/leave`){mine={...mine,status:'LEFT',position:null};waiting=3;return json(200,{left:true});}
   return json(404,{error:{code:'NOT_AVAILABLE'}});
  });
  await page.goto(`http://127.0.0.1:4173/fila/${ID}`);
  await page.getByRole('heading',{name:'Entre na fila'}).waitFor();
  await page.getByText('3 grupos esperando.').waitFor();
  await page.getByLabel('Seu nome').fill('Ana Fictícia');
  await page.getByRole('button',{name:'Mais uma pessoa'}).click();
  await page.getByRole('button',{name:'Mais uma pessoa'}).click();
  await page.getByLabel(/WhatsApp/).fill('(11) 90000-0000');
  for(const b of await page.locator('.fila-stepper button,.fila-primary,.fila-form input').all()){const box=await b.boundingBox();assert.ok(box&&box.height>=44,'alvo de toque');}
  await noOverflow(page,'fila form '+width);
  if(shots&&width===390)await page.screenshot({path:`${shots}/fila-entrar-390.png`,fullPage:true});
  await page.getByRole('button',{name:'Entrar na fila'}).click();
  await page.getByText('4º').waitFor();
  assert.deepEqual(posts,[{name:'Ana Fictícia',partySize:4,phone:'(11) 90000-0000'}]);
  await page.getByText('3 grupos na sua frente.').waitFor();
  if(shots&&width===390)await page.screenshot({path:`${shots}/fila-posicao-390.png`,fullPage:true});
  // Chamado pela recepção: a página atualiza sozinha ao voltar para a aba.
  mine={...mine,status:'CALLED',position:null,calledAt:new Date().toISOString()};
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await page.getByRole('heading',{name:'Sua mesa está pronta!'}).waitFor();
  if(shots&&width===390)await page.screenshot({path:`${shots}/fila-chamado-390.png`,fullPage:true});
  await page.getByRole('button',{name:'Sair da fila'}).click();
  await page.getByRole('dialog',{name:'Confirmação'}).getByRole('button',{name:'Confirmar'}).click();
  await page.getByText('Você saiu da fila.',{exact:false}).waitFor();
  await context.close();
 }
 // ---------- /restaurante: aba Fila de espera ----------
 {
  const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage(),actions=[],puts=[];
  let enabled=false,publicId=null;
  let entries=[{id:'wle_ana',name:'Ana Fictícia',partySize:4,status:'WAITING',createdAt:ago(18),calledAt:null,whatsappUrl:'https://wa.me/5511900000000?text=Ol%C3%A1'},
   {id:'wle_bruno',name:'Bruno Fictício',partySize:2,status:'WAITING',createdAt:ago(7),calledAt:null,whatsappUrl:null}];
  await page.route('**/api/v1/**',async route=>{
   const req=route.request(),p=new URL(req.url()).pathname,m=req.method();
   const json=(status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(p.endsWith('/restaurant/dashboard'))return json(200,{restaurant:'Restaurante Fictício',primaryColor:'#0f4c81',accentColor:'#e6f0ff',tables:[],pendingRequests:[],serverTime:new Date().toISOString(),snapshotVersion:1,expiresAt:later(1)});
   if(p.endsWith('/restaurant/settings'))return json(200,{soundEnabled:false,soundId:'soft',sounds:['soft'],tableViewMode:'AUTO'});
   if(p.endsWith('/restaurant/vertice/modules'))return json(200,{modules:{menu:false,staff:false,orders:false,loyalty:false}});
   if(p.endsWith('/restaurant/waitlist')&&m==='GET')return json(200,{enabled,publicId,seatedRecently:5,entries:enabled?entries:[]});
   if(p.endsWith('/restaurant/waitlist')&&m==='PUT'){const b=req.postDataJSON();puts.push(b);enabled=b.enabled;publicId=ID;return json(200,{enabled,publicId});}
   const a=p.match(/\/restaurant\/waitlist\/(wle_\w+)\/(call|seat|remove)$/);
   if(a&&m==='POST'){actions.push([a[1],a[2]]);
    if(a[2]==='call')entries=entries.map(e=>e.id===a[1]?{...e,status:'CALLED',calledAt:new Date().toISOString()}:e);else entries=entries.filter(e=>e.id!==a[1]);
    return json(200,{id:a[1],status:a[2]==='call'?'CALLED':a[2]==='seat'?'SEATED':'REMOVED'});}
   if(p.endsWith('/restaurant/history'))return json(200,{requests:[]});
   return json(404,{error:{code:'NOT_AVAILABLE'}});
  });
  await page.routeWebSocket('**/api/v1/restaurant/stream',socket=>socket.onMessage(message=>{if(message==='ping')socket.send('pong');}));
  await page.goto('http://127.0.0.1:4173/restaurante');
  await page.getByRole('button',{name:'Fila de espera'}).click();
  await page.getByRole('heading',{name:'Fila de espera',level:1}).waitFor();
  await page.getByText('A fila está fechada.').waitFor();
  await page.getByRole('checkbox',{name:/Fila de espera aberta/}).click();
  await page.getByText('Fila aberta.',{exact:false}).waitFor();
  assert.deepEqual(puts,[{enabled:true}]);
  await page.getByRole('img',{name:'QR Code da fila de espera'}).waitFor();
  await page.getByText(`/fila/${ID}`).waitFor();
  // A lista aparece na próxima consulta (até 15 s); forçar recarregando a aba.
  await page.getByRole('button',{name:'Satisfação'}).click().catch(()=>{});
  await page.getByRole('button',{name:'Fila de espera'}).click();
  await page.getByText('Ana Fictícia').waitFor();
  assert.match(await page.locator('.restaurant-waitlist-list li').first().innerText(),/Ana Fictícia[\s\S]*4 pessoas · há 18 min/);
  assert.equal(await page.getByRole('link',{name:'WhatsApp'}).count(),1,'WhatsApp só para quem informou telefone');
  await page.locator('.restaurant-waitlist-list li',{hasText:'Ana Fictícia'}).getByRole('button',{name:'Chamar'}).click();
  await page.getByText('Chamado há 0 min').waitFor();
  if(shots){await page.waitForTimeout(400);await page.screenshot({path:`${shots}/restaurante-fila-1440.png`,fullPage:true});}
  await page.locator('.restaurant-waitlist-list li',{hasText:'Ana Fictícia'}).getByRole('button',{name:'Sentou'}).click();
  await page.locator('.restaurant-waitlist-list li',{hasText:'Ana Fictícia'}).waitFor({state:'detached'});
  await page.getByRole('button',{name:'Remover Bruno Fictício'}).click();
  await page.getByRole('dialog',{name:'Confirmação'}).getByRole('button',{name:'Confirmar'}).click();
  await page.getByText('Ninguém esperando.').waitFor();
  assert.deepEqual(actions,[['wle_ana','call'],['wle_ana','seat'],['wle_bruno','remove']]);
  await page.setViewportSize({width:390,height:844});
  await noOverflow(page,'restaurante fila 390');
  await context.close();
 }
 console.log('vertice_waitlist_ui: ok');
}finally{await browser.close();}
