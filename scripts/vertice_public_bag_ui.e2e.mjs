import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch({headless:true});
try{
 const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage(),commands=[],csrf='a'.repeat(64);
 let occupancy='b'.repeat(64),version=0,quickPosts=0;
 const products=[{id:'vmp_burger',categoryId:'lanches',name:'Burger fictício',description:'Pão e carne',priceCents:2990,photoUrl:null,availability:'AVAILABLE',position:0,revision:1},{id:'vmp_suco',categoryId:'lanches',name:'Suco fictício',description:'',priceCents:500,photoUrl:null,availability:'AVAILABLE',position:1,revision:1}];
 await page.route('**/api/v1/**',async route=>{
  const req=route.request(),p=new URL(req.url()).pathname;
  const json=(status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  if(p==='/api/v1/public/tags/tag_demo')return json(200,{restaurant:'Restaurante Fictício',logoUrl:null,coverUrl:null,menuUrl:null,table:'07',primaryColor:'#8b0f14',accentColor:'#f4ede4',welcomeMessage:'Bem-vindo',welcomeSubtitle:'',buttonOrder:['MENU','WAITER','QUICK','BILL'],nativeMenuEnabled:true,quickItems:[],guestInfo:{wifi:null,hours:null,accessibility:null,notice:null,social:{}}});
  if(p.endsWith('/open'))return json(200,{ok:true});
  if(p.endsWith('/requests'))return json(200,{requests:[],tablePending:{WAITER:false,BILL:false}});
  if(p.endsWith('/quick-requests')){if(req.method()==='POST')quickPosts++;return json(200,{requests:[],pendingItems:[]});}
  if(p.endsWith('/menu-view'))return json(200,{recorded:true});
  if(p.endsWith('/vertice/menu'))return json(200,{categories:[{id:'lanches',name:'Lanches',position:0}],products});
  if(p.endsWith('/vertice/orders/context'))return json(200,{expectedVersion:version,occupancyRef:occupancy,csrfToken:csrf});
  if(p.endsWith('/vertice/orders/rounds')){
   assert.equal(req.headers()['x-csrf-token'],csrf);
   commands.push(req.postDataJSON());
   if(commands.length===1)return route.abort('failed');
   if(commands.length===2){assert.deepEqual(commands[1],commands[0]);version=1;return json(200,{roundId:'vrd_test',revision:1,totalCents:5980,reused:true});}
   assert.notEqual(commands.at(-1).occupancyRef,occupancy);return json(409,{error:{code:'OCCUPANCY_CHANGED'}});
  }
  return json(404,{error:{code:'NOT_AVAILABLE'}});
 });
 await page.goto('http://127.0.0.1:4173/t/tag_demo');
 await page.locator('button[data-action="menu"]').click();
 const sheet=page.getByRole('dialog',{name:'Explore o cardápio'});
 await sheet.getByRole('button',{name:'Abrir sacola'}).waitFor();
 const add=async(name,qty,note='')=>{
  await sheet.getByRole('button',{name:'Ver detalhes de '+name}).click();
  await sheet.getByRole('spinbutton',{name:'Quantidade do produto',exact:true}).fill(String(qty));
  await sheet.getByLabel('Observações do produto').fill(note);
  await sheet.getByRole('button',{name:/Adicionar à sacola/}).click();
 };
 await add('Burger fictício',1,'Sem cebola');
 await add('Suco fictício',1);
 await sheet.getByRole('button',{name:'Abrir sacola'}).click();
 await sheet.getByRole('button',{name:'Aumentar quantidade de burger fictício',exact:true}).click();
 assert.equal(await sheet.getByRole('spinbutton',{name:'Quantidade de Burger fictício',exact:true}).inputValue(),'2');
 await sheet.locator('.vm-bag-line').filter({hasText:'Burger fictício'}).getByRole('button',{name:'Editar item'}).click();
 await sheet.getByLabel('Observações do produto').fill('Sem cebola');await sheet.getByRole('button',{name:/Salvar alterações/}).click();
 await sheet.getByRole('button',{name:'Remover Suco fictício'}).click();
 assert.equal(commands.length,0);assert.equal(quickPosts,0);
 await sheet.getByRole('button',{name:'Voltar ao cardápio'}).click();
 await sheet.getByRole('button',{name:'Abrir sacola'}).click();
 assert.equal(await sheet.getByRole('spinbutton',{name:'Quantidade de Burger fictício',exact:true}).inputValue(),'2');
 await context.setOffline(true);
 await sheet.getByText('Sem conexão ou cardápio em atualização. Envio bloqueado.').waitFor();
 assert.equal(await sheet.getByRole('button',{name:'Revisar pedido'}).isDisabled(),true);
 await context.setOffline(false);
 await sheet.getByRole('button',{name:'Revisar pedido'}).click();assert.equal(commands.length,0);await sheet.getByRole('button',{name:'Confirmar pedido'}).click();
 await sheet.getByText('Envio não confirmado.',{exact:false}).waitFor();
 assert.equal(commands.length,1);assert.equal(await sheet.getByRole('button',{name:'Voltar ao cardápio'}).isDisabled(),true);
 assert.equal(await sheet.getByRole('button',{name:'Remover Burger fictício'}).count(),0);
 await sheet.getByRole('button',{name:'Conferir se o pedido chegou'}).click();
 await sheet.getByText('Pedido registrado:',{exact:false}).waitFor();
 assert.equal(commands.length,2);assert.deepEqual(commands[0].items,[{productId:'vmp_burger',productRevision:1,quantity:2,seatNumber:null,note:'Sem cebola'}]);
 await sheet.getByRole('button',{name:'Continuar escolhendo'}).click();
 await add('Burger fictício',1);await sheet.getByRole('button',{name:'Abrir sacola'}).click();await sheet.getByRole('button',{name:'Revisar pedido'}).click();
 occupancy='c'.repeat(64);version=0;
 await sheet.getByRole('button',{name:'Confirmar pedido'}).click();
 await sheet.getByText('A mesa recebeu outro atendimento.',{exact:false}).waitFor();
 assert.equal(commands.length,3);assert.equal(await sheet.getByRole('button',{name:'Remover Burger fictício'}).count(),0);
 assert.equal(await sheet.getByRole('button',{name:'Confirmar pedido'}).isDisabled(),true);
 assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);assert.equal(quickPosts,0);
 await context.close();console.log('MENU-P2: sacola NFC, edição, confirmação, offline, retry e ocupação com API simulada OK');
}finally{await browser.close();}
