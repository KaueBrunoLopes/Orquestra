import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
const origin='https://orquestra-homolog.kauenegeko.workers.dev';
const tag='/api/v1/public/tags/tag_ux22_fixture';
const rewards=[{id:'r1',name:'Batata frita',description:'Porção individual',pointsCost:150},{id:'r2',name:'Bebida cortesia',description:'Bebida da casa',pointsCost:200},{id:'r3',name:'Combo especial',description:'',pointsCost:350}];
mkdirSync('ux22-prints',{recursive:true});
const browser=await chromium.launch({headless:true});
try{
 for(const [name,primary,accent] of [['hamburgueria','#c33a15','#ffe3bf'],['azul','#0f4c81','#e6f0ff']]){
  const context=await browser.newContext({...devices['Pixel 7'],reducedMotion:'reduce',serviceWorkers:'block'});
  try{
   // Frontend real servido por homolog; todas as chamadas API interceptadas.
   // Nunca usar tag, cookies, clientes ou saldo real. Sem POST remoto.
   await context.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url()),p=u.pathname,m=req.method();
    const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
    if(u.origin!==origin)return route.abort();
    if(p.startsWith('/api/')){
     if(p===tag&&m==='GET')return json({restaurant:'Restaurante demonstração',logoUrl:null,coverUrl:null,menuUrl:null,table:'07',primaryColor:primary,accentColor:accent,welcomeMessage:'Bem-vindo',welcomeSubtitle:'',buttonOrder:['MENU','WAITER','QUICK','BILL'],clubName:'Clube de benefícios',guestInfo:{wifi:null,hours:null,accessibility:null,notice:null,social:{}},quickItems:[]});
     if(p===tag+'/open'&&m==='POST')return json({ok:true});
     if(p===tag+'/requests'&&m==='GET')return json({requests:[],tablePending:{WAITER:false,BILL:false}});
     if(p===tag+'/quick-requests'&&m==='GET')return json({requests:[],pendingItems:[]});
     if(p===tag+'/club'&&m==='GET')return json({programName:'Clube de benefícios',earnMode:'AMOUNT',pointsPerReal:1,visitPoints:10,validityMonths:12,rulesNote:'',rewards,joinAvailable:true});
     if(p===tag+'/club/balance'&&m==='POST')return json({member:true,balance:180,expiringSoon:{points:0,date:null},redeemedToday:false,history:[{kind:'EARN',label:'Pontos ganhos',delta:40,occurredAt:'2026-12-08T12:00:00-04:00',rewardName:null,expiresAt:null}]});
     return json({error:{code:'NOT_AVAILABLE'}},404);
    }
    if(m!=='GET'&&m!=='HEAD')return route.abort();
    return route.continue();
   });
   const page=await context.newPage();
   await page.goto(origin+'/t/tag_ux22_fixture',{waitUntil:'domcontentloaded'});
   await page.getByRole('button',{name:/Clube de benefícios/i}).click({timeout:25000});
   const sheet=page.getByRole('dialog');
   await sheet.getByLabel('Seu WhatsApp').fill('11 90000-0000');
   await sheet.getByRole('button',{name:'Ver pontos'}).click();
   await sheet.locator('.club-sheet-balance').getByText('180 pontos').waitFor();
   assert.equal(await sheet.locator('.club-sheet-next h3').innerText(),'Bebida cortesia');
   await sheet.screenshot({path:'ux22-prints/'+name+'-saldo.png',animations:'disabled'});
   await sheet.locator('.club-sheet-rewards').scrollIntoViewIfNeeded();
   await sheet.screenshot({path:'ux22-prints/'+name+'-recompensas.png',animations:'disabled'});
  }finally{await context.close();}
 }
}finally{await browser.close();}
