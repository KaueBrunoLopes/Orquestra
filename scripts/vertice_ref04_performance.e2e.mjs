import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {chromium,webkit,firefox,devices} from 'playwright';

// REF-04: exclusivamente build local + fixtures. Nunca abrir placa real ou chamar API remota.
// Medidas de navegador automatizado, nao NFC fisico, RTT real ou INP oficial.
const app='http://127.0.0.1:4173',tag='tag_demo',path='/api/v1/public/tags/'+tag;
const cover=app+'/ref04-fixture-cover.svg';
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="640" height="960"><rect width="640" height="960" fill="#16814a"/></svg>';
const profiles=[
 {name:'Chrome Android',engine:chromium,options:devices['Pixel 7']},
 {name:'Safari iPhone',engine:webkit,options:devices['iPhone 13']},
 {name:'Firefox estreito',engine:firefox,options:{viewport:{width:390,height:844},hasTouch:true}}
];
const scenarios=[{name:'local-controlled',apiMs:40,coverMs:120},{name:'delayed-fixture',apiMs:350,coverMs:700}];
const rounds=10,rows=[];
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const stats=values=>{
 assert.ok(values.length&&values.every(x=>Number.isFinite(x)&&x>=0),'invalid sample');
 const sorted=[...values].sort((a,b)=>a-b),q=p=>Math.round(sorted[Math.ceil(p*sorted.length)-1]);
 return {n:values.length,minMs:q(0.01),p50Ms:q(.5),p95Ms:q(.95),maxMs:q(1)};
};
const waitPaint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(performance.now()))));

async function measureAction(page,button,title){
 // Relogio no browser: click recebido -> estado de DOM visivel/ausente + 2 frames.
 // Nao inclui espera do Playwright por actionability, nem hardware touch.
 await page.evaluate(expected=>{
  window.__ref04Action=new Promise((resolve,reject)=>{
   let frame=0,settled=false;
   const timer=setTimeout(()=>finish(new Error('REF04_ACTION_TIMEOUT')),10000);
   function finish(error,value){
    if(settled)return;settled=true;clearTimeout(timer);cancelAnimationFrame(frame);
    document.removeEventListener('click',onClick,true);
    if(error)reject(error);else resolve(value);
   }
   function onClick(){
    const start=performance.now();
    const inspect=()=>{
     const dialog=document.querySelector('.client-quick-sheet[role="dialog"]');
     const matches=expected===null?!dialog:!!dialog&&dialog.getBoundingClientRect().height>0&&getComputedStyle(dialog).visibility!=='hidden'&&dialog.querySelector('h2')?.textContent===expected;
     if(!matches){frame=requestAnimationFrame(inspect);return;}
     frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(()=>finish(null,performance.now()-start));});
    };
    frame=requestAnimationFrame(inspect);
   }
   document.addEventListener('click',onClick,{capture:true,once:true});
  });
  // Evitar unhandled rejection se a automacao falhar antes de consumir a promise.
  void window.__ref04Action.catch(()=>{});
 },title);
 await button.click();
 const ms=await page.evaluate(()=>window.__ref04Action);
 if(title===null)await page.getByRole('dialog').waitFor({state:'detached'});
 else await page.getByRole('dialog').getByRole('heading',{name:title,exact:true}).waitFor();
 return ms;
}
async function sample(page,scenario,profile,visit,round,counters){
 const start={...counters};
 await page.goto(app+'/t/'+tag+'/n',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>{
  const root=document.querySelector('.client-startup-content[data-revealed="true"]');
  const btn=document.querySelector('[data-action="waiter"]');
  return !!root&&!root.hasAttribute('inert')&&!document.querySelector('.client-startup-screen')&&btn&&!btn.disabled&&btn.getBoundingClientRect().height>0;
 },null,{timeout:20000});
 const startupMs=await page.evaluate(waitPaint);
 const startupCounts={metadata:counters.metadata-start.metadata,open:counters.open-start.open,status:counters.status-start.status,quick:counters.quick-start.quick,cover:counters.cover-start.cover};
 assert.ok(startupCounts.metadata>=1&&startupCounts.open>=1&&startupCounts.status>=1&&startupCounts.quick>=1,'incomplete initial fixture');
 assert.equal(await page.locator('.client-cover-image').evaluate(el=>el.complete&&el.naturalWidth>0),true,'unexpected cover fallback');
 const quickButton=page.getByRole('button',{name:/Solicitações rápidas/});
 const drinkButton=page.getByRole('button',{name:/Mais uma bebida/});
 const dialog=page.getByRole('dialog');
 const quickOpenMs=await measureAction(page,quickButton,'Solicitações rápidas');
 const quickCloseMs=await measureAction(page,dialog.getByRole('button',{name:/^Fechar/}),null);
 const drinkOpenMs=await measureAction(page,drinkButton,'Mais uma bebida');
 const drillMs=await measureAction(page,dialog.getByRole('button',{name:/Refrigerante — ver opções/}),'Refrigerante');
 await dialog.getByRole('button',{name:'Aumentar quantidade de Cola'}).click();
 assert.equal(await dialog.getByRole('button',{name:/Cola — pedir 2/}).count(),1);
 const drillBackMs=await measureAction(page,dialog.getByRole('button',{name:/^Fechar/}),'Mais uma bebida');
 const drinkCloseMs=await measureAction(page,dialog.getByRole('button',{name:/^Fechar/}),null);
 assert.equal(counters.unexpectedWrites-start.unexpectedWrites,0,'menu navigation must not send a request');
 return {profile:profile.name,scenario:scenario.name,visit,round,startupMs,quickOpenMs,quickCloseMs,drinkOpenMs,drillMs,drillBackMs,drinkCloseMs,startupCounts};
}
for(const profile of profiles){
 const browser=await profile.engine.launch({headless:true});
 try{
  for(const scenario of scenarios){
   // Cenario com atraso aplicado apenas ao Chrome Android para limitar custo do CI.
   if(scenario.name==='delayed-fixture'&&profile.name!=='Chrome Android')continue;
   for(let round=1;round<=rounds;round++){
    const context=await browser.newContext({...profile.options,reducedMotion:'no-preference',serviceWorkers:'block'});
    try{
     const page=await context.newPage();
     const counters={metadata:0,open:0,status:0,quick:0,cover:0,unexpectedWrites:0};
     await context.route('**/*',async route=>{
      const url=new URL(route.request().url()),method=route.request().method(),p=url.pathname;
      // Guard absoluto: sem rede externa, cookies/IDs reais ou gravacao real.
      if(url.origin!==app)return route.abort();
      if(p==='/ref04-fixture-cover.svg'){
       counters.cover++;await delay(scenario.coverMs);
       return route.fulfill({status:200,contentType:'image/svg+xml',headers:{'cache-control':'no-store'},body:svg});
      }
      if(!p.startsWith('/api/'))return method==='GET'||method==='HEAD'?route.continue():route.abort();
      const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'cache-control':'no-store'},body:JSON.stringify(data)});
      await delay(scenario.apiMs);
      if(method==='GET'&&p===path){counters.metadata++;return json({restaurant:'Restaurante Fictício',logoUrl:null,coverUrl:cover,menuUrl:null,table:'07',primaryColor:'#8b0f14',accentColor:'#f4ede4',welcomeMessage:'Bem-vindo',welcomeSubtitle:'',buttonOrder:['MENU','WAITER','QUICK','BILL'],nativeMenuEnabled:false,quickItems:[{id:'qi_water',label:'Água'},{id:'qi_drinks',label:'Mais uma bebida',featured:true,options:['Refrigerante','Suco'],suboptions:[['Cola','Guaraná'],[]]}],guestInfo:{wifi:null,hours:null,accessibility:null,notice:null,social:{}},campaigns:[]});}
      if(method==='POST'&&p===path+'/open'){counters.open++;return json({ok:true});}
      if(method==='GET'&&p===path+'/requests'){counters.status++;return json({requests:[],tablePending:{WAITER:false,BILL:false}});}
      if(method==='GET'&&p===path+'/quick-requests'){counters.quick++;return json({requests:[],pendingItems:[]});}
      if(!['GET','HEAD'].includes(method))counters.unexpectedWrites++;
      return json({error:{code:'NOT_AVAILABLE'}},404);
     });
     rows.push(await sample(page,scenario,profile,'fresh-context',round,counters));
     rows.push(await sample(page,scenario,profile,'reused-context',round,counters));
    }finally{await context.close();}
   }
  }
 }finally{await browser.close();}
}
const groups=[];
for(const profile of profiles)for(const scenario of scenarios)for(const visit of ['fresh-context','reused-context']){
 const samples=rows.filter(x=>x.profile===profile.name&&x.scenario===scenario.name&&x.visit===visit);
 if(!samples.length)continue;
 assert.equal(samples.length,rounds);
 const metrics={};
 for(const key of ['startupMs','quickOpenMs','quickCloseMs','drinkOpenMs','drillMs','drillBackMs','drinkCloseMs'])metrics[key]=stats(samples.map(x=>x[key]));
 groups.push({profile:profile.name,scenario,visit,metrics});
}
assert.equal(rows.length,80);
const result={schema:'ref04-v1',commit:process.env.GITHUB_SHA??'local',node:process.version,platform:process.platform,method:'local Vite production build, mocked API and cover; context routing disables HTTP cache; reused-context is not a warm HTTP cache; external fonts blocked; 10 samples/group, nearest-rank p95 = max, directional baseline only; no hardware or production latency',groups,samples:rows};
const out=process.env.REF04_REPORT??'ref04-performance.json';
writeFileSync(out,JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({schema:result.schema,commit:result.commit,groups},null,2));
