// Varredura visual: todos os painéis e seções em 360/390/1440, claro e escuro.
// Verifica elementos fora da tela, botões/links sobrepostos e rolagem horizontal; salva capturas.
// Faixas de abas roláveis (.admin-restaurant-tabs, role=tablist) e tabelas com rolagem própria são intencionais.
import {chromium} from 'playwright';import {BASE,DIR,watch} from './lib.mjs';import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
const OUT=process.argv[2]||DIR+'/visual';mkdirSync(OUT,{recursive:true});
const S=JSON.parse(readFileSync(DIR+'/fullstack_results.json')).S;
const b=await chromium.launch();const findings=[];const errs=[];let shots=0;
const CHECK=()=>{const vw=innerWidth,out=[];
 const vis=e=>{const r=e.getBoundingClientRect(),cs=getComputedStyle(e);return r.width>1&&r.height>1&&cs.visibility!=='hidden'&&cs.display!=='none'&&+cs.opacity>0.05;};
 const inScroller=e=>{for(let p=e.parentElement;p;p=p.parentElement){const o=getComputedStyle(p).overflowX;if((o==='auto'||o==='scroll')&&p!==document.documentElement&&p!==document.body)return true;}return false;};
 const clipped=e=>{for(let p=e.parentElement;p;p=p.parentElement){const cs=getComputedStyle(p);if(cs.overflow==='hidden'||cs.overflowX==='hidden'||cs.overflowX==='clip'){const pr=p.getBoundingClientRect(),r=e.getBoundingClientRect();if(r.right<=pr.left+1||r.left>=pr.right-1)return true;}}return false;};
 const label=e=>(e.tagName.toLowerCase()+(e.className&&typeof e.className==='string'?'.'+e.className.split(' ')[0]:'')+' "'+((e.getAttribute('aria-label')||e.innerText||'').replace(/\s+/g,' ').trim().slice(0,30))+'"');
 for(const e of document.querySelectorAll('*')){if(!vis(e))continue;const cs=getComputedStyle(e);if((cs.overflowX==='auto'||cs.overflowX==='scroll')&&e.scrollWidth>e.clientWidth+2&&!e.querySelector('table,pre,code')&&!e.matches('.admin-restaurant-tabs,[role=tablist]')&&e!==document.documentElement&&e!==document.body)out.push('rolagem horizontal interna: '+label(e)+' ('+(e.scrollWidth-e.clientWidth)+'px)');}
 if(document.documentElement.scrollWidth>vw+1)out.push('rolagem horizontal da página: '+(document.documentElement.scrollWidth-vw)+'px');
 for(const e of document.querySelectorAll('button,a,input,select,textarea,h1,h2,h3,p,label,small,span,strong,li')){
  if(!vis(e)||inScroller(e)||clipped(e))continue;const r=e.getBoundingClientRect();
  if((e.innerText||e.tagName==='INPUT')&&(r.right>vw+2||r.left<-2)){const leaf=![...e.children].some(c=>vis(c)&&(c.getBoundingClientRect().right>vw+2||c.getBoundingClientRect().left<-2));if(leaf)out.push('fora da tela: '+label(e)+' L'+Math.round(r.left)+' R'+Math.round(r.right));}
 }
 const fixedOf=e=>{for(let p=e;p&&p!==document.body;p=p.parentElement){const ps=getComputedStyle(p).position;if(ps==='fixed'||ps==='sticky')return p;}return null;};
 const ctrls=[...document.querySelectorAll('button,a[href],input,select,textarea,img,[class*=brand]')].filter(e=>vis(e)&&!inScroller(e)&&!/backdrop/.test(e.className));
 for(let i=0;i<ctrls.length;i++)for(let j=i+1;j<ctrls.length;j++){const a=ctrls[i],c=ctrls[j];if(a.contains(c)||c.contains(a))continue;if(fixedOf(a)!==fixedOf(c))continue;
  const A=a.getBoundingClientRect(),B=c.getBoundingClientRect();const w=Math.min(A.right,B.right)-Math.max(A.left,B.left),h=Math.min(A.bottom,B.bottom)-Math.max(A.top,B.top);
  if(w>4&&h>4){const area=w*h,min=Math.min(A.width*A.height,B.width*B.height);if(area>0.2*min){
   // Só conta se ambos estão visíveis no ponto (não é um escondido atrás de painel/modal opaco)
   const cx=Math.max(A.left,B.left)+w/2,cy=Math.max(A.top,B.top)+h/2;const top=document.elementFromPoint(cx,cy);
   if(top&&(a.contains(top)||c.contains(top)))out.push('sobreposição: '+label(a)+' x '+label(c));}}}
 return [...new Set(out)].slice(0,12);};
async function shoot(p,name,full=false){const f=await p.evaluate(CHECK);await p.screenshot({path:OUT+'/'+name+'.png',fullPage:full});shots++;if(f.length){findings.push({tela:name,problemas:f});console.log('PROBLEMA '+name+': '+f.join(' | '));}}
// Os painéis têm botão próprio de tema (não seguem o celular): no modo escuro, liga pelo botão e confere.
async function darkToggle(p,scheme){if(scheme!=='dark')return;
 const a=p.getByRole('button',{name:'Ativar modo escuro'}).first();if(await a.count()&&await a.isVisible()){await a.click();await p.waitForTimeout(400);return;}
 const st=p.locator('button.staff-theme-toggle[aria-pressed="false"]').first();if(await st.count()){await st.click();await p.waitForTimeout(400);}}
const modes=[['360','dark',{viewport:{width:360,height:780},isMobile:true,hasTouch:true}],['390','light',{viewport:{width:390,height:844},isMobile:true,hasTouch:true}],['390','dark',{viewport:{width:390,height:844},isMobile:true,hasTouch:true}],['1440','light',{viewport:{width:1440,height:900}}],['1440','dark',{viewport:{width:1440,height:900}}]];
for(const [w,scheme,vp] of modes){const tag=w+'-'+scheme;
 // ---- Restaurante: cada seção + menu aberto no celular
 {const c=await b.newContext({...vp,colorScheme:scheme,storageState:DIR+'/rest.json'});const p=await c.newPage();watch(p,errs,'rest-'+tag);p.on('dialog',d=>d.dismiss());
  await p.goto(BASE+'/restaurante');await p.waitForTimeout(1500);await darkToggle(p,scheme);
  const items=await p.locator('nav button[aria-label], nav button[title]').evaluateAll(es=>[...new Set(es.map(e=>e.getAttribute('aria-label')||e.title).filter(x=>x&&!/menu|Mais seções/i.test(x)))]);
  for(const it of items){const bt=p.locator('nav').getByRole('button',{name:it,exact:true}).first();
   if(!(await bt.isVisible())){const more=p.getByRole('button',{name:'Mais seções'});if(await more.count()&&(await more.first().getAttribute('aria-expanded'))!=='true'){await more.first().click();await p.waitForTimeout(500);}}
   await bt.click({timeout:5000}).catch(e=>findings.push({tela:'restaurante-'+tag+'-'+it,problemas:['não foi possível abrir a seção: '+e.message.split('\n')[0]]}));
   await p.waitForTimeout(900);const bd=p.locator('button.restaurant-mobile-backdrop:visible');if(await bd.count()){await bd.first().click({position:{x:5,y:5}}).catch(()=>{});await p.waitForTimeout(400);}await shoot(p,'restaurante-'+tag+'-'+it.replace(/\W+/g,'_'));}
  if(+w<900){const more=p.getByRole('button',{name:'Mais seções'});if(await more.count()&&(await more.first().getAttribute('aria-expanded'))!=='true'){await more.first().click();await p.waitForTimeout(700);await shoot(p,'restaurante-'+tag+'-MENU_ABERTO');
   await p.locator('nav.restaurant-navigation').evaluate(n=>{let s=n;while(s&&s.scrollHeight<=s.clientHeight)s=s.parentElement;if(s)s.scrollTop=s.scrollHeight;});await p.waitForTimeout(300);await shoot(p,'restaurante-'+tag+'-MENU_ABERTO_FIM');}}
  await c.close();}
 // ---- Admin (uso no computador, mas conferimos também o celular)
 {const c=await b.newContext({...vp,colorScheme:scheme,storageState:DIR+'/admin.json'});const p=await c.newPage();watch(p,errs,'admin-'+tag);p.on('dialog',d=>d.dismiss());
  await p.goto(BASE+'/admin');await p.waitForTimeout(1500);await darkToggle(p,scheme);
  if(await p.getByText('Acesso administrativo').count()){findings.push({tela:'admin-'+tag,problemas:['sessão admin expirada; não verificado']});}
  else{await shoot(p,'admin-'+tag+'-gestao');
   for(const n of ['System Analytics','Configurações']){const bt=p.getByRole('button',{name:n,exact:true}).first();if(await bt.isVisible()){await bt.click();await p.waitForTimeout(900);await shoot(p,'admin-'+tag+'-'+n.replace(/\W+/g,'_'));}}
   const g=p.getByRole('button',{name:'Gestão de restaurantes',exact:true}).first();if(await g.isVisible()){await g.click();await p.waitForTimeout(800);}
   const ger=p.locator('table button:has-text("Gerenciar"), button:has-text("Gerenciar")').first();if(await ger.count()){await ger.click();await p.waitForTimeout(900);
    for(const n of ['Marca','Mesas e NFC','Acessos','Configurações','Auditoria']){const t=p.locator('main.admin-main').locator('button,[role=tab]').filter({hasText:new RegExp('^'+n)}).first();if(await t.count()){await t.click().catch(()=>{});await p.waitForTimeout(700);await shoot(p,'admin-'+tag+'-rest-'+n.replace(/\W+/g,'_'));}}}}
  await c.close();}
 // ---- Equipe
 {const c=await b.newContext({...vp,colorScheme:scheme,storageState:DIR+'/equipe.json'});const p=await c.newPage();watch(p,errs,'equipe-'+tag);p.on('dialog',d=>d.dismiss());
  await p.goto(BASE+'/equipe');await p.waitForTimeout(1500);await darkToggle(p,scheme);await shoot(p,'equipe-'+tag+'-inicio',true);
  const tabs=(await p.locator('nav button:visible, [role=tab]:visible').allInnerTexts()).map(s=>s.trim()).filter(Boolean);
  for(const t of tabs){await p.getByRole('button',{name:t,exact:true}).first().click().catch(()=>{});await p.waitForTimeout(700);await shoot(p,'equipe-'+tag+'-'+t.replace(/\W+/g,'_'));}
  await c.close();}
 // ---- NFC do cliente, Clube e Fila (sem login)
 {const c=await b.newContext({...vp,colorScheme:scheme});const p=await c.newPage();watch(p,errs,'nfc-'+tag);p.on('dialog',d=>d.dismiss());
  await p.goto(BASE+S.tags[1]);await p.waitForTimeout(2000);await shoot(p,'nfc-'+tag+'-inicio');
  await p.evaluate(()=>scrollTo(0,document.body.scrollHeight));await p.waitForTimeout(500);await shoot(p,'nfc-'+tag+'-rolado');
  for(const n of [/Ver Cardápio/,/Solicitações rápidas/,/Clube de Benefícios/]){await p.evaluate(()=>scrollTo(0,0));const bt=p.getByRole('button',{name:n}).first();if(await bt.count()){await bt.click().catch(()=>{});await p.waitForTimeout(900);await shoot(p,'nfc-'+tag+'-'+String(n).replace(/\W+/g,'_'));await p.keyboard.press('Escape');const fx=p.getByRole('button',{name:/^Fechar|voltar/i}).first();if(await fx.count())await fx.click().catch(()=>{});await p.waitForTimeout(400);}}
  await p.goto(BASE+S.fila);await p.waitForTimeout(1500);await shoot(p,'fila-'+tag);
  await p.goto(BASE+'/');await p.waitForTimeout(800);await shoot(p,'inicio-'+tag);
  await c.close();}
}
writeFileSync(OUT+'/findings.json',JSON.stringify({shots,findings,consoleErrors:errs},null,1));
console.log('\nCAPTURAS: '+shots+' · TELAS COM PROBLEMA: '+findings.length+' · ERROS DE CONSOLE/5xx: '+errs.length);
if(errs.length)console.log(errs.slice(0,10));
await b.close();
process.exitCode=findings.length||errs.length?1:0;
