// Alertas do /equipe (parecer de UX 10/12/2026, P1): som/vibração só para chamado NOVO,
// botão Som ligado/desligado guardado no aparelho e manifest da tela inicial sem start_url.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const csrf='a'.repeat(64);
const iso=(m)=>new Date(Date.now()-m*60000).toISOString();
const tables=[{id:'tbl_1',label:'01',status:'ACTIVE',occupied:true,openedAt:iso(10),waiterPending:1,billPending:0,quickPending:0}];
let requests=[{id:'req_1',type:'WAITER',itemLabel:null,createdAt:iso(1),tableId:'tbl_1',tableLabel:'01'}];
const browser=await chromium.launch({headless:true});
try{
 const context=await browser.newContext({viewport:{width:390,height:844}});
 const page=await context.newPage();
 // Conta vibrações e notas tocadas sem depender de alto-falante.
 await page.addInitScript(()=>{
  window.__alerts={vibrate:0,tones:0};
  Object.defineProperty(navigator,'vibrate',{configurable:true,value:()=>{window.__alerts.vibrate++;return true;}});
  const Real=window.AudioContext;
  window.AudioContext=class extends Real{createOscillator(){const o=super.createOscillator();const start=o.start.bind(o);o.start=(...a)=>{window.__alerts.tones++;return start(...a);};return o;}};
 });
 await page.route('**/api/v1/**',route=>{
  const p=new URL(route.request().url()).pathname;
  const json=(status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  if(p.endsWith('/staff/me'))return json(200,{staffId:'vst_test',displayName:'Garçom Fictício',role:'WAITER',expiresAt:new Date(Date.now()+3600000).toISOString(),managerMfaVerified:false,csrfToken:csrf,
   permissions:['VIEW_TABLES'],modules:{menu:true,orders:false,kds:false,billing:false,manualPrint:false}});
  if(p.endsWith('/staff/floor'))return json(200,{serverTime:new Date().toISOString(),tables,requests});
  return json(404,{error:{code:'VERTICE_ORDERS_NOT_AVAILABLE'}});
 });
 await page.routeWebSocket(/\/api\/v1\/vertice\/stream$/,ws=>ws.close({code:1011}));
 await page.goto('http://127.0.0.1:4173/equipe');
 await page.getByRole('heading',{name:'Mesas e chamados'}).waitFor();
 // Manifest só nas telas da equipe/restaurante; sem start_url para manter ?restaurante=…&area=….
 const href=await page.locator('link[rel="manifest"]').getAttribute('href');
 assert.equal(href,'/equipe.webmanifest');
 const manifest=await (await page.request.get('http://127.0.0.1:4173/equipe.webmanifest')).json();
 assert.equal(manifest.display,'standalone');assert.equal(manifest.scope,'/equipe');assert.equal('start_url' in manifest,false);
 assert.equal(await page.evaluate(()=>'serviceWorker' in navigator&&navigator.serviceWorker.controller),null);
 const toggle=page.getByRole('button',{name:'Som ligado'});
 await toggle.waitFor();assert.equal(await toggle.getAttribute('aria-pressed'),'true');
 // Abrir a tela não toca: só o que chega depois.
 await page.waitForTimeout(300);
 assert.equal(await page.evaluate(()=>window.__alerts.vibrate),0);
 await page.getByRole('button',{name:'Atualizar mesas'}).click(); // gesto real libera o áudio
 await page.waitForTimeout(300);
 assert.equal(await page.evaluate(()=>window.__alerts.vibrate),0,'mesma lista não toca');
 requests=[...requests,{id:'req_2',type:'QUICK',itemLabel:'Água',createdAt:iso(0),tableId:'tbl_1',tableLabel:'01',sector:'BAR',slaMinutes:3,urgent:false}];
 await page.getByRole('button',{name:'Atualizar mesas'}).click();
 await page.waitForFunction(()=>document.querySelectorAll('.staff-call').length===2);
 await page.waitForFunction(()=>window.__alerts.vibrate===1);
 await page.waitForFunction(()=>window.__alerts.tones>=1);
 // Desligar fica guardado no aparelho e silencia o próximo chamado.
 await toggle.click();
 await page.getByRole('button',{name:'Som desligado'}).waitFor();
 assert.equal(await page.evaluate(()=>localStorage.getItem('orquestra.equipe.alertas')),'off');
 requests=[...requests,{id:'req_3',type:'WAITER',itemLabel:null,createdAt:iso(0),tableId:'tbl_1',tableLabel:'01'}];
 await page.waitForTimeout(1600);
 await page.getByRole('button',{name:'Atualizar mesas'}).click();
 await page.waitForFunction(()=>document.querySelectorAll('.staff-call').length===3);
 await page.waitForTimeout(300);
 assert.equal(await page.evaluate(()=>window.__alerts.vibrate),1);
 // Página do cliente não recebe manifest.
 await page.goto('http://127.0.0.1:4173/fila/teste');
 assert.equal(await page.locator('link[rel="manifest"]').count(),0);
 console.log('vertice_staff_alerts_ui ok');
}finally{await browser.close();}
