import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch({headless:true});
try{
 const ctx=await browser.newContext({viewport:{width:1600,height:900}}),page=await ctx.newPage();
 const now=()=>new Date().toISOString();
 let version=1,density='AUTO',pending=true,mutations=[];
 const table=(i)=>({id:'tbl_'+i,label:String(i).padStart(2,'0'),status:i===6?'BLOCKED':'ACTIVE',occupancy_id:i>=2&&i<=5?'occ_'+i:null,opened_at:i>=2&&i<=5?now():null,pending_count:pending&&i>=3&&i<=5?1:0,customerNames:i===3?['Cliente teste']:[]});
 const dashboard=()=>({restaurant:'Restaurante de teste Blue Gray',primaryColor:'#0f4c81',accentColor:'#e6f0ff',tables:Array.from({length:20},(_,i)=>table(i+1)),pendingRequests:pending?[{id:'req_bill',type:'BILL',table_id:'tbl_3',table_label:'03',created_at:now()},{id:'req_wait',type:'WAITER',table_id:'tbl_4',table_label:'04',created_at:now()},{id:'req_quick',type:'QUICK',table_id:'tbl_5',table_label:'05',created_at:now(),itemLabel:'Água'}]:[],serverTime:now(),snapshotVersion:version,expiresAt:new Date(Date.now()+3600000).toISOString()});
 await page.route('**/api/v1/**',async route=>{
  const req=route.request(),p=new URL(req.url()).pathname,m=req.method();
  const json=(status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  if(p.endsWith('/restaurant/dashboard'))return json(200,dashboard());
  if(p.endsWith('/restaurant/settings')){
   if(m==='PATCH'){mutations.push(p);density=req.postDataJSON().tableViewMode??density;return json(200,{ok:true});}
   return json(200,{soundEnabled:false,soundId:'soft',sounds:['soft','classic','discreet'],tableViewMode:density});
  }
  if(p.endsWith('/restaurant/vertice/modules'))return json(200,{modules:{menu:false,staff:false}});
  if(p.endsWith('/restaurant/history'))return json(200,{requests:[]});
  if(p.endsWith('/requests/req_bill/complete')){mutations.push(p);pending=false;version++;return json(200,{status:'ATTENDED',tableReleased:false});}
  return json(404,{error:{code:'NOT_FOUND'}});
 });
 await page.routeWebSocket('**/api/v1/restaurant/stream',socket=>socket.onMessage(message=>{if(message==='ping')socket.send('pong');}));
 await page.goto('http://127.0.0.1:4173/restaurante');
 await page.getByRole('heading',{name:'Mapa do salão'}).waitFor();
 const root=page.locator('.restaurant-portal[data-restaurant-design="blue-gray"]');
 assert.equal(await root.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(247, 248, 250)');
 assert.equal(await page.locator('.restaurant-table-tile').count(),20);
 assert.equal(await page.locator('.restaurant-call-item').count(),3);
 assert.equal(await page.locator('.restaurant-call-item').first().getAttribute('class'),'restaurant-call-item bill');
 assert.equal(await page.locator('.restaurant-navigation button.active').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(15, 76, 129)');
 const verify=async(width)=>{
  await page.setViewportSize({width,height:850});
  await page.waitForFunction(mobile=>document.querySelector('.restaurant-portal')?.classList.contains(mobile?'is-collapsed':'is-expanded'),width<900);
  const dimensions=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
  assert.ok(dimensions.scroll<=dimensions.width+1,'overflow '+width+': '+JSON.stringify(dimensions));
  const mobile=page.locator('.restaurant-mobile-navigation');
  assert.equal(await mobile.isVisible(),width<900);
  if(width<900){
   assert.equal(await mobile.getByRole('button').count(),5);
   assert.equal(await page.locator('.restaurant-sidebar').isVisible(),false);
   const sizes=await mobile.getByRole('button').evaluateAll(els=>els.map(el=>el.getBoundingClientRect().height));
   assert.ok(sizes.every(n=>n>=44));
  }
 };
 for(const width of [1600,1280,1024,899,768,393,320])await verify(width);
 await page.getByRole('button',{name:'Ativar modo escuro'}).click();
 assert.equal(await root.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(19, 26, 37)');
 await page.reload();await page.getByRole('heading',{name:'Mapa do salão'}).waitFor();
 assert.equal(await root.getAttribute('data-restaurant-theme'),'dark');
 assert.equal(await page.getByRole('button',{name:'Ativar modo claro'}).count(),1);
 for(const width of [320,393,768,1024,1280,1600])await verify(width);
 await page.setViewportSize({width:393,height:852});await page.reload();await page.getByRole('heading',{name:'Mapa do salão'}).waitFor();
 const mobile=page.getByRole('navigation',{name:'Atalhos da operação'});
 await mobile.getByRole('button',{name:'Mais seções'}).click();await page.getByRole('navigation',{name:'Seções do painel'}).waitFor();
 await page.getByRole('navigation',{name:'Seções do painel'}).getByRole('button',{name:'Histórico'}).click();
 await page.getByRole('heading',{name:'Histórico de chamados'}).waitFor();
 await mobile.getByRole('button',{name:'Mesas e chamados'}).click();await page.getByRole('heading',{name:'Mapa do salão'}).waitFor();
 const tile=page.locator('#restaurant-table-tbl_3');await tile.click();
 const dialog=page.getByRole('dialog');await dialog.waitFor();
 assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'Fechar detalhes');
 await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
 await page.waitForFunction(()=>document.activeElement?.id==='restaurant-table-tbl_3');
 await page.getByRole('button',{name:'Confortável',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('.restaurant-table-grid')?.getAttribute('data-density')==='comfortable');
 assert.equal(density,'COMFORTABLE');
 await page.locator('.restaurant-call-item.bill').getByRole('button',{name:'Atender chamado'}).click();
 // Confirmação no padrão Blue Gray (UX6), não mais a janela do navegador.
 const confirmBox=page.getByRole('dialog',{name:'Confirmação'});await confirmBox.waitFor();
 await confirmBox.getByRole('button',{name:'Confirmar'}).click();
 await page.getByText('Solicitação de conta atendida. A mesa permanece ocupada até o fechamento financeiro.',{exact:true}).waitFor();
 assert.ok(mutations.every(p=>p.endsWith('/restaurant/settings')||p.endsWith('/requests/req_bill/complete')));
 console.log('Blue Gray: viewport 320–1600, tema, marca, navegação, densidade, drawer, Escape/foco e ação BILL com API simulada OK.');
 await ctx.close();
}finally{await browser.close();}
