import assert from 'node:assert/strict';
import {chromium,webkit,firefox,devices} from 'playwright';
const app='http://127.0.0.1:4173',cover=app+'/nfc-test-cover.svg';
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="640" height="960"><rect width="640" height="960" fill="#00ff00"/></svg>';
for(const [label,engine,options] of [['Chrome Android',chromium,devices['Pixel 7']],['Safari iPhone',webkit,devices['iPhone 13']],['Firefox estreito',firefox,{viewport:{width:390,height:844},hasTouch:true}],['Desktop',chromium,{viewport:{width:1440,height:900}}]]){
 const browser=await engine.launch({headless:true});
 try{
  const context=await browser.newContext({...options,reducedMotion:'reduce'}),page=await context.newPage();
  let mode='ok',loads=0,coverGate=null,quickGate=null,quickPosts=0;
  const diagnostics=[];
  page.on('pageerror',e=>diagnostics.push('pageerror: '+e.message));
  page.on('requestfailed',r=>diagnostics.push('requestfailed: '+new URL(r.url()).pathname+' '+r.failure()?.errorText));
  page.on('response',r=>{if(r.status()>=400)diagnostics.push('HTTP '+r.status()+' '+new URL(r.url()).pathname);});
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/,route=>route.abort());
  await page.route('**/nfc-test-cover.svg',async route=>{loads++;if(coverGate)await coverGate;return mode==='broken'?route.fulfill({status:404,body:'not found'}):route.fulfill({status:200,contentType:'image/svg+xml',headers:{'cache-control':'no-store'},body:svg});});
  await page.route('**/api/v1/**',async route=>{
   const p=new URL(route.request().url()).pathname;
   const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(p==='/api/v1/public/tags/tag_demo')return json({restaurant:'Restaurante Fictício',logoUrl:null,coverUrl:mode==='none'?null:cover,menuUrl:null,table:'07',primaryColor:'#8b0f14',accentColor:'#f4ede4',welcomeMessage:'Bem-vindo',welcomeSubtitle:'',buttonOrder:['MENU','WAITER','QUICK','BILL'],nativeMenuEnabled:false,quickItems:[{id:'qi_water',label:'Água'},{id:'qi_drinks',label:'Mais uma bebida',featured:true,options:['Refrigerante','Suco'],suboptions:[['Cola','Guaraná'],[]]}],guestInfo:{wifi:null,hours:null,accessibility:null,notice:null,social:{}},campaigns:[]});
   if(p.endsWith('/open'))return json({ok:true});
   if(p.endsWith('/quick-requests')){if(route.request().method()==='POST')quickPosts++;if(quickGate)await quickGate;return json({requests:[],pendingItems:[]});}
   if(p.endsWith('/requests'))return json({requests:[],tablePending:{WAITER:false,BILL:false}});
   return json({error:{code:'NOT_AVAILABLE'}},404);
  });
  const pixel=async()=>{
   const shot=await page.screenshot({scale:'css',animations:'disabled'});
   return page.evaluate(async data=>{
    const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
    const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
    const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);return Array.from(ctx.getImageData(5,100,1,1).data);
   },shot.toString('base64'));
  };
  // UX20: rede lenta controlada, capa e consulta de rápidos liberadas separadamente.
  let releaseCover,releaseQuick;
  coverGate=new Promise(resolve=>{releaseCover=resolve;});
  quickGate=new Promise(resolve=>{releaseQuick=resolve;});
  try{
   await page.goto(app+'/t/tag_demo/n',{waitUntil:'domcontentloaded'});
   await page.locator('.client-startup-screen').waitFor();
   await page.getByRole('heading',{name:'Restaurante Fictício'}).waitFor();
   await page.locator('.client-startup-content[data-preparing="true"]').waitFor({state:'attached'});
   assert.equal(await page.locator('.client-startup-content').getAttribute('inert'),'');
   assert.equal(await page.locator('#client-welcome').isVisible(),false,label+' página parcial');
   releaseCover();coverGate=null;
   await page.waitForFunction(()=>{const i=document.querySelector('.client-cover-image');return i?.complete&&i.naturalWidth>0;});
   assert.equal(await page.locator('.client-startup-screen').isVisible(),true,label+' não aguarda rápidos');
   releaseQuick();quickGate=null;
   await page.locator('.client-startup-screen').waitFor({state:'detached'});
   await page.getByRole('heading',{name:'Bem-vindo'}).waitFor();
   assert.equal(await page.locator('[data-action="waiter"]').isEnabled(),true);
   assert.equal(await page.locator('.client-startup-content').getAttribute('inert'),null);
  }finally{releaseCover();releaseQuick();coverGate=null;quickGate=null;}
  for(const suffix of ['/n','/q','']){
   await page.goto(app+'/t/tag_demo'+suffix);
   try{await page.waitForFunction(()=>{const i=document.querySelector('.client-cover-image');return i?.complete&&i.naturalWidth>0;});}catch(e){console.error(label+' '+suffix+' '+(await page.locator('body').innerText()).slice(0,500),diagnostics.slice(-15));throw e;}
   await page.locator('.client-startup-screen').waitFor({state:'detached'});
   const image=page.locator('.client-cover-image');
   assert.equal(await image.evaluate(el=>getComputedStyle(el).objectFit),'cover');
   assert.equal(await image.evaluate(el=>getComputedStyle(el.parentElement).zIndex),'0');
   const c=await pixel();assert.ok(c[1]>90&&c[1]>c[0]*2,label+' '+suffix+' capa invisível: '+c);
  }
  await page.locator('.client-experience-surface').evaluate(el=>el.style.minHeight='1800px');
  await page.evaluate(()=>scrollTo(0,300));await page.waitForFunction(()=>scrollY>100);
  assert.ok(Math.abs((await page.locator('.client-cover-image').boundingBox()).y)<2,label+' capa moveu');
  const scrolled=await pixel();assert.ok(scrolled[1]>90&&scrolled[1]>scrolled[0]*2,label+' capa invisível após rolagem: '+scrolled);
  await page.evaluate(()=>scrollTo(0,0));
  // UX21: testar com animações do aparelho HABILITADAS, sem ocultar regressão.
  await page.emulateMedia({reducedMotion:'no-preference'});
  const dialog=page.getByRole('dialog');
  async function assertInstantDialog(){
   await dialog.waitFor();
   const properties=await dialog.evaluate(el=>{
    const nodes=[el,el.parentElement,...el.querySelectorAll('.client-guest-titlebar,.client-guest-body,.client-quick-items,.client-quick-row,.client-quick-item')];
    return nodes.map(n=>{const s=getComputedStyle(n);return {animation:s.animationName,delay:s.animationDelay,transition:s.transitionDuration,blur:s.backdropFilter||s.webkitBackdropFilter||'none'};});
   });
   assert.ok(properties.every(p=>p.animation==='none'&&p.transition.split(',').every(t=>parseFloat(t)===0)&&p.blur==='none'),label+' painel ainda animado: '+JSON.stringify(properties));
  }
  await page.getByRole('button',{name:/Solicitações rápidas/}).click();
  await assertInstantDialog();
  await dialog.getByRole('button',{name:/^Fechar/}).click();
  await dialog.waitFor({state:'detached'});
  const drinks=page.getByRole('button',{name:/Mais uma bebida/});
  await drinks.waitFor({state:'visible'});
  // A restauração de foco ao fechar pode rolar a página. Deixar a posição
  // do botão estabilizar antes de um único clique real, inclusive no Firefox.
  await drinks.scrollIntoViewIfNeeded();
  await drinks.evaluate(el=>new Promise(resolve=>{
   let last='',stable=0;
   function frame(){
    const r=el.getBoundingClientRect(),now=[r.x,r.y,r.width,r.height,scrollX,scrollY].join(',');
    stable=now===last?stable+1:0;last=now;
    if(stable>=3)resolve();else requestAnimationFrame(frame);
   }
   requestAnimationFrame(frame);
  }));
  try{
   await drinks.click();
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('button[aria-expanded="true"]')).some(b=>b.textContent?.includes('Mais uma bebida')));
   await page.getByRole('dialog',{name:'Mais uma bebida',exact:true}).waitFor();
   await assertInstantDialog();
  }catch(e){console.error(label+' botão próprio',await drinks.getAttribute('aria-expanded'),(await page.locator('body').innerText()).slice(0,500),diagnostics.slice(-15));throw e;}
  await dialog.getByRole('button',{name:/Refrigerante — ver opções/}).click();
  await dialog.getByRole('heading',{name:'Refrigerante',exact:true}).waitFor();
  await assertInstantDialog();
  await dialog.getByRole('button',{name:'Aumentar quantidade de Cola'}).click();
  assert.equal(await dialog.getByRole('button',{name:/Cola — pedir 2/}).count(),1);
  assert.equal(quickPosts,0,label+' abrir/navegar/selecionar quantidade não pode enviar pedido');
  await dialog.getByRole('button',{name:/^Fechar/}).click();
  await dialog.getByRole('heading',{name:'Mais uma bebida',exact:true}).waitFor();
  await dialog.getByRole('button',{name:/^Fechar/}).click();
  await dialog.waitFor({state:'detached'});
  await page.emulateMedia({reducedMotion:'reduce'});
  mode='broken';loads=0;await page.reload();
  await page.getByRole('heading',{name:'Bem-vindo'}).waitFor();
  await page.waitForFunction(()=>!document.querySelector('.client-cover-image'));
  await page.waitForTimeout(1600);assert.equal(loads,2,label+' tentativa única');
  await page.waitForFunction(()=>!document.querySelector('.client-cover-image'));
  const fallback=await pixel();assert.ok(fallback[0]>fallback[1]*2,label+' fallback incorreto: '+fallback);
  // Uma imagem pendente não pode aparecer depois do fallback e alterar a página.
  let lateCover;coverGate=new Promise(resolve=>{lateCover=resolve;});mode='ok';
  try{
   await page.reload({waitUntil:'domcontentloaded'});
   await page.locator('.client-startup-screen').waitFor();
   await page.getByRole('heading',{name:'Bem-vindo'}).waitFor({timeout:15000});
   assert.equal(await page.locator('.client-cover-image').count(),0,label+' capa após limite');
   lateCover();coverGate=null;
   await page.waitForTimeout(300);
   assert.equal(await page.locator('.client-cover-image').count(),0,label+' capa tardia');
  }finally{lateCover();coverGate=null;}
  mode='none';await page.reload();await page.getByRole('heading',{name:'Bem-vindo'}).waitFor();
  assert.equal(await page.locator('.client-cover-image').count(),0);
  assert.equal(await page.locator('.client-app').getAttribute('data-cover'),null);
  await context.close();console.log(label+': pintura NFC/QR/link, rolagem, diálogo, falha e ausência OK.');
 }finally{await browser.close();}
}
