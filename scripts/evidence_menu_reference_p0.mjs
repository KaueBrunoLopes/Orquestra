// Pesquisa visual pública. Nenhuma autenticação, carrinho, pedido ou POST remoto.
import {chromium} from 'playwright';
import {mkdirSync,writeFileSync} from 'node:fs';
const url='https://tomschef.menudino.com/?localmode=on';
const host=new URL(url).hostname;
const output='menu-p0-evidence';
mkdirSync(output,{recursive:true});
const reports=[];
const browser=await chromium.launch({headless:true});
try{
 for(const [label,width,height,mobile] of [['mobile',390,844,true],['tablet',768,1024,true],['desktop',1440,900,false]]){
  const context=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,locale:'pt-BR',reducedMotion:'reduce',serviceWorkers:'block'});
  const page=await context.newPage();
  const blocked=[];
  await context.route('**/*',route=>{
   const req=route.request(),u=new URL(req.url());
   if(!['GET','HEAD'].includes(req.method())||/google-analytics|googletagmanager|doubleclick|facebook\.com|analytics|telemetry/.test(u.hostname)){
    blocked.push([req.method(),u.hostname]);return route.abort();
   }
   if(u.protocol!=='https:')return route.abort();
   if(req.isNavigationRequest()&&req.frame()===page.mainFrame()&&u.hostname!==host)return route.abort();
   return route.continue();
  });
  const report={label,viewport:{width,height},capturedAt:new Date().toISOString(),requestedUrl:url,blockedMethods:[],status:'UNVERIFIED'};
  try{
   const res=await page.goto(url,{waitUntil:'domcontentloaded',timeout:30000});
   // SPA: aguardar conteúdo visual, sem acionar nenhum botão comercial.
   await page.waitForFunction(()=>document.body.innerText.trim().length>180,{timeout:20000}).catch(()=>{});
   await page.waitForTimeout(1500);
   report.httpStatus=res?.status();report.finalUrl=page.url();report.title=await page.title();
   report.dom=await page.evaluate(()=>{
    const take=(selector,limit)=>Array.from(document.querySelectorAll(selector)).filter(el=>el.getBoundingClientRect().width>0&&el.getBoundingClientRect().height>0).slice(0,limit).map(el=>{
     const r=el.getBoundingClientRect(),s=getComputedStyle(el);
     return {tag:el.tagName,text:(el.innerText||el.getAttribute('aria-label')||'').trim().slice(0,100),width:Math.round(r.width),height:Math.round(r.height),font:s.fontFamily,fontSize:s.fontSize,fontWeight:s.fontWeight,position:s.position,color:s.color,background:s.backgroundColor};
    });
    return {bodyText:document.body.innerText.slice(0,300),headings:take('h1,h2,h3,h4',20),buttons:take('button,[role=button]',25),inputs:take('input',8),images:take('img',15).map(({text,...r})=>r),sticky:take('header,nav,[role=navigation]',15),overflow:document.documentElement.scrollWidth>innerWidth};
   });
   const target=new URL(page.url()).hostname===host;
   if(target&&res?.ok()&&report.dom.bodyText.length>180&&(report.dom.headings.length||report.dom.buttons.length||report.dom.images.length))report.status='RENDERED_REQUIRES_VISUAL_REVIEW';
   await page.screenshot({path:output+'/'+label+'-inicio.png',animations:'disabled'});
   if(report.status==='RENDERED_REQUIRES_VISUAL_REVIEW'){
    await page.mouse.wheel(0,Math.round(height*.85));
    await page.waitForTimeout(700);
    await page.screenshot({path:output+'/'+label+'-rolagem.png',animations:'disabled'});
   }
  }catch(e){report.error=String(e).slice(0,400);await page.screenshot({path:output+'/'+label+'-diagnostico.png'}).catch(()=>{});}
  finally{report.blockedMethods=[...new Set(blocked.map(x=>x[0]))];reports.push(report);await context.close();}
 }
}finally{await browser.close();writeFileSync(output+'/manifest.json',JSON.stringify({scope:'Public visual observation; no order or mutation; raw images for private benchmark only',reports},null,2));}
console.log(JSON.stringify(reports.map(({label,status,httpStatus,error})=>({label,status,httpStatus,error}))));
