import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
const origin=process.env.EVIDENCE_ORIGIN||'https://orquestra-homolog.kauenegeko.workers.dev';
const prefix=process.env.EVIDENCE_ORIGIN?'local-exact-sha-':'homolog-';
const tag='/api/v1/public/tags/tag_ux22_fixture_000000000000000000000000';
const rewards=[{id:'r1',name:'Batata frita',description:'Porção individual',pointsCost:150},{id:'r2',name:'Bebida cortesia',description:'Bebida da casa',pointsCost:200},{id:'r3',name:'Combo especial',description:'',pointsCost:350}];
mkdirSync('ux22-prints',{recursive:true});
const browser=await chromium.launch({headless:true});
try{
 for(const [name,primary,accent] of [['hamburgueria','#c33a15','#ffe3bf'],['azul','#0f4c81','#e6f0ff']]){
  const context=await browser.newContext({...devices['Pixel 7'],reducedMotion:'reduce',serviceWorkers:'block'});
  let page;const events=[];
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
   page=await context.newPage();
   page.on('pageerror',e=>events.push('pageerror: '+e.message.slice(0,300)));
   page.on('requestfailed',req=>events.push('failed: '+new URL(req.url()).pathname+' '+req.failure()?.errorText));
   page.on('response',res=>{const p=new URL(res.url()).pathname;if(p.startsWith('/api/')||res.status()>=400||res.request().isNavigationRequest())events.push(res.status()+' '+p);});
   const response=await page.goto(origin+'/t/tag_ux22_fixture_000000000000000000000000',{waitUntil:'domcontentloaded',timeout:35000});
   console.log('Navigation',response?.status(),new URL(page.url()).origin,new URL(page.url()).pathname);
   if(new URL(page.url()).origin!==origin)throw Error('Remote capture requires Cloudflare Access; no bypass attempted');
   await page.locator('.client-startup-content[data-revealed="true"]').waitFor({timeout:30000});
   await page.locator('.client-action-club').click({timeout:10000});
   const sheet=page.getByRole('dialog');
   await sheet.getByLabel('Seu WhatsApp').fill('11 90000-0000');
   await sheet.getByRole('button',{name:'Ver pontos'}).click();
   await sheet.locator('.club-sheet-balance').getByText('180 pontos').waitFor();
   assert.equal(await sheet.locator('.club-sheet-next h3').innerText(),'Bebida cortesia');
   assert.equal(await sheet.locator('.club-sheet-next [role=progressbar]').getAttribute('aria-valuenow'),'90');
   assert.equal(await sheet.locator('[data-reward-state="available"]').count(),1);
   assert.equal(await sheet.locator('[data-reward-state="locked"]').count(),2);
   assert.ok(await sheet.locator('.client-guest-body').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'sem rolagem horizontal');
   console.log('UX22 visual DOM aprovado:',name,'180/200, 90%, 1 disponível, 2 bloqueadas');
   await sheet.screenshot({path:'ux22-prints/'+prefix+name+'-saldo.png',animations:'disabled'});
   await sheet.locator('.club-sheet-rewards').evaluate(el=>el.scrollIntoView({block:'start'}));
   await sheet.screenshot({path:'ux22-prints/'+prefix+name+'-recompensas.png',animations:'disabled'});
  }catch(e){
   console.log('Capture failed',name,events.slice(-35).join('\n'));
   if(page){console.log('Visible text:',(await page.locator('body').innerText().catch(()=>'' )).slice(0,1600));await page.screenshot({path:'ux22-prints/'+prefix+name+'-diagnostico.png'}).catch(()=>{});}
   throw e;
  }finally{await context.close();}
 }
}finally{await browser.close();}
