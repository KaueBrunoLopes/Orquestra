import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const app='http://127.0.0.1:4173',url='https://example.com/cardapio';
const browser=await chromium.launch({headless:true});
try{
 const ctx=await browser.newContext({viewport:{width:390,height:844}}),page=await ctx.newPage();
 let native=false,external=null,menuGets=0,orderPosts=0,quickPosts=0,contextCode='ORDERS_UNAVAILABLE',contextStatus=404;
 await page.route('**/api/v1/**',route=>{
  const p=new URL(route.request().url()).pathname;
  const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  if(p==='/api/v1/public/tags/tag_demo')return json({restaurant:'Restaurante Fictício',logoUrl:null,coverUrl:null,menuUrl:external,table:'07',primaryColor:'#8b0f14',accentColor:'#f4ede4',welcomeMessage:'Bem-vindo',welcomeSubtitle:'',buttonOrder:['MENU','WAITER','QUICK','BILL'],nativeMenuEnabled:native,quickItems:[{id:'qi_water',label:'Água'}],guestInfo:{wifi:null,hours:null,accessibility:null,notice:null,social:{}},campaigns:[]});
  if(p.endsWith('/open'))return json({ok:true});
  if(p.endsWith('/quick-requests')){if(route.request().method()==='POST')quickPosts++;return json({requests:[],pendingItems:[]});}
  if(p.endsWith('/requests'))return json({requests:[],tablePending:{WAITER:false,BILL:false}});
  if(p.endsWith('/menu-view'))return json({recorded:true});
  if(p.endsWith('/vertice/menu')){menuGets++;return json({categories:[{id:'lanches',name:'Lanches',position:0},{id:'bebidas',name:'Bebidas',position:1}],products:[
   {id:'vmp_burger',categoryId:'lanches',name:'Hambúrguer da casa',description:'Pão, queijo e cebola',priceCents:2990,photoUrl:null,availability:'AVAILABLE',position:0,revision:1},
   {id:'vmp_suco',categoryId:'bebidas',name:'Suco de maçã',description:'Bebida natural',priceCents:900,photoUrl:null,availability:'SOLD_OUT',position:0,revision:1}]});}
  if(p.endsWith('/vertice/orders/context'))return json({error:{code:contextCode}},contextStatus);
  if(p.endsWith('/vertice/orders/rounds'))orderPosts++;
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
  if(n){
   await buttons.click();
   const sheet=page.getByRole('dialog',{name:'Explore o cardápio'});
   await sheet.getByRole('heading',{name:'Hambúrguer da casa'}).waitFor();
   await sheet.getByRole('button',{name:'Buscar produtos'}).click();
   const search=sheet.getByRole('searchbox',{name:'Buscar no cardápio'});
   const rows=sheet.locator('.vertice-public-product'),before=menuGets;
   assert.equal(await rows.count(),2);
   await sheet.getByText('Cardápio para consulta. Pedidos são feitos com a equipe.',{exact:true}).waitFor();
   assert.equal(await sheet.getByRole('button',{name:/Tenho interesse|Selecionar Hambúrguer/}).count(),0);
   await search.fill('hamburguer cebola');
   await sheet.locator('#vmc-bebidas').waitFor({state:'detached'});assert.equal(await rows.count(),1);await sheet.getByRole('heading',{name:'Hambúrguer da casa'}).waitFor();
   await search.fill('bebidas');
   await sheet.locator('#vmc-lanches').waitFor({state:'detached'});assert.equal(await rows.count(),1);await sheet.getByRole('heading',{name:'Suco de maçã'}).waitFor();
   await sheet.getByText('Esgotado').waitFor();
   await search.fill('maca');assert.equal(await rows.count(),1);
   await search.fill('inexistente');await sheet.getByText('Nenhum produto encontrado.').waitFor();assert.equal(await rows.count(),0);
   await sheet.getByRole('button',{name:'Limpar busca do cardápio'}).click();await sheet.getByRole('heading',{name:'Hambúrguer da casa'}).waitFor();assert.equal(await rows.count(),2);
   await sheet.getByRole('button',{name:'Ver detalhes de Hambúrguer da casa'}).click();
   await sheet.locator('.vm-detail h3').getByText('Hambúrguer da casa').waitFor();
   assert.equal(await sheet.locator('.vm-detail-copy p').first().innerText(),'Pão, queijo e cebola');
   await sheet.getByRole('button',{name:'Voltar ao cardápio'}).click();
   assert.equal(await rows.count(),2);
   await sheet.getByRole('button',{name:'Ativar modo escuro'}).click();
   assert.equal(await sheet.getAttribute('data-ui-theme'),'dark');
   assert.equal(await sheet.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(26, 26, 26)');
   await sheet.getByRole('button',{name:'Ativar modo claro'}).click();
   await sheet.getByRole('button',{name:'Todas as categorias'}).click();
   await sheet.locator('.vm-all-categories').getByRole('button',{name:'Bebidas'}).click();
   await sheet.locator('.vm-chip-track').getByRole('button',{name:'Bebidas'}).waitFor();
   await sheet.locator('#vmc-bebidas h3 button').click();
   assert.equal(await sheet.locator('#vmc-bebidas .vertice-public-product').count(),0);
   await sheet.locator('#vmc-bebidas h3 button').click();
   assert.equal(await rows.count(),2);
   assert.equal(menuGets,before,'busca e navegacao nao consultam API');
   assert.equal(orderPosts,0,'busca nao registra pedido');
   assert.equal(await sheet.getByRole('button',{name:'Confirmar pedido'}).count(),0);
   assert.ok(await sheet.locator('.vertice-public-body').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'sem overflow');
   await sheet.getByRole('button',{name:'Fechar cardápio'}).click();
   await sheet.waitFor({state:'detached'});
  }
 }
 native=true;external=null;
 for(const [code,status,label] of [['ORDER_ORIGIN_DISABLED',403,'Cardápio para consulta. Pedidos são feitos com a equipe.'],['CSRF_FAILED',403,'Não foi possível verificar os pedidos desta mesa.'],['NOT_AVAILABLE',404,'Não foi possível verificar os pedidos desta mesa.'],['CLIENT_SESSION_REQUIRED',401,'Não foi possível verificar os pedidos desta mesa.']]){
  contextCode=code;contextStatus=status;await page.goto(app+'/t/tag_demo');await page.locator('button[data-action="menu"]').click();const sheet=page.getByRole('dialog',{name:'Explore o cardápio'});await sheet.getByText(label,{exact:true}).waitFor();assert.equal(await sheet.getByRole('button',{name:/Tenho interesse|Abrir sacola|Selecionar Hambúrguer/}).count(),0);await sheet.getByRole('button',{name:'Ver detalhes de Hambúrguer da casa'}).click();assert.equal(await sheet.getByRole('button',{name:/Adicionar à sacola|Tenho interesse/}).count(),0);
 }
 assert.equal(quickPosts,0);assert.equal(orderPosts,0);
 await ctx.close();console.log('UX17: quatro modos no DOM mobile, link externo e atendimento preservados');
}finally{await browser.close();}
