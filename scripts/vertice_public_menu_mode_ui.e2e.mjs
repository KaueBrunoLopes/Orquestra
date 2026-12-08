import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const app='http://127.0.0.1:4173',url='https://example.com/cardapio';
const browser=await chromium.launch({headless:true});
try{
 const ctx=await browser.newContext({viewport:{width:390,height:844}}),page=await ctx.newPage();
 let native=false,external=null;
 await page.route('**/api/v1/**',route=>{
  const p=new URL(route.request().url()).pathname;
  const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  if(p==='/api/v1/public/tags/tag_demo')return json({restaurant:'Restaurante Fictício',logoUrl:null,coverUrl:null,menuUrl:external,table:'07',primaryColor:'#8b0f14',accentColor:'#f4ede4',welcomeMessage:'Bem-vindo',welcomeSubtitle:'',buttonOrder:['MENU','WAITER','QUICK','BILL'],nativeMenuEnabled:native,quickItems:[{id:'qi_water',label:'Água'}],guestInfo:{wifi:null,hours:null,accessibility:null,notice:null,social:{}},campaigns:[]});
  if(p.endsWith('/open'))return json({ok:true});
  if(p.endsWith('/quick-requests'))return json({requests:[],pendingItems:[]});
  if(p.endsWith('/requests'))return json({requests:[],tablePending:{WAITER:false,BILL:false}});
  if(p.endsWith('/menu-view'))return json({recorded:true});
  if(p.endsWith('/vertice/menu'))return json({categories:[],products:[]});
  return json({error:{code:'NOT_AVAILABLE'}},404);
 });
 for(const [n,e] of [[false,url],[true,null],[true,url],[false,null]]){
  native=n;external=e;await page.goto(app+'/t/tag_demo');
  await page.getByRole('button',{name:/Chamar Garçom/}).waitFor();
  const buttons=page.locator('button[data-action="menu"]'),links=page.locator('a[data-action="menu"]');
  assert.equal(await buttons.count(),n?1:0);assert.equal(await links.count(),e?1:0);
  if(e){assert.equal(await links.getAttribute('href'),url);assert.equal(await links.getAttribute('target'),'_blank');}
  if(n&&e){assert.match(await buttons.innerText(),/Cardápio Orquestra/);assert.match(await links.innerText(),/Cardápio externo/);}
  assert.equal(await page.getByRole('button',{name:/Pedir a Conta/}).count(),1);
 }
 await ctx.close();console.log('UX17: quatro modos no DOM mobile, link externo e atendimento preservados');
}finally{await browser.close();}
