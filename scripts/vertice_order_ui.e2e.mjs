import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch({headless:true});
try{
 const context=await browser.newContext({viewport:{width:393,height:852}});
 const page=await context.newPage(),commands=[],csrf='a'.repeat(64);
 let occupancy='b'.repeat(64),version=0;
 await page.route('**/api/v1/**',async route=>{
  const req=route.request(),p=new URL(req.url()).pathname;
  const json=(status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  if(p.endsWith('/staff/me'))return json(200,{staffId:'vst_test',displayName:'Garçom teste',role:'WAITER',expiresAt:new Date(Date.now()+3600000).toISOString(),modules:{menu:true,orders:true,kds:true,billing:true,manualPrint:true},csrfToken:csrf,permissions:['VIEW_TABLES','CREATE_ORDER']});
  if(p.endsWith('/staff/floor'))return json(200,{tables:[{id:'tbl_a',label:'Mesa 01',status:'ACTIVE',occupied:true,openedAt:new Date().toISOString(),waiterPending:0,billPending:0,quickPending:0}],requests:[],serverTime:new Date().toISOString()});
  if(p.endsWith('/orders/bootstrap'))return json(200,{tables:[{id:'tbl_a',label:'Mesa 01'}],products:[{id:'vmp_test',name:'Prato do dia',priceCents:1299,revision:1,availability:'AVAILABLE',categoryId:'pratos',categoryName:'Pratos'},{id:'vmp_suco',name:'Suco de maçã',priceCents:500,revision:1,availability:'AVAILABLE',categoryId:'bebidas',categoryName:'Bebidas'},{id:'vmp_burger',name:'Hambúrguer',priceCents:2000,revision:1,availability:'AVAILABLE',categoryId:'pratos',categoryName:'Pratos',optionGroups:[{id:'ponto',name:'Ponto da carne',min:1,max:1,options:[{id:'bem',name:'Bem passado',extraCents:0,available:true}]}]}]});
  if(p.endsWith('/consumption'))return json(200,{seatCount:4,groups:[{seatNumber:2,grossCents:1299,quantity:1}],items:[{id:'voi_test',name:'Prato do dia',quantity:1,seatNumber:2,state:'RECEIVED',grossCents:1299}],truncated:false});
  if(p.endsWith('/context'))return json(200,{expectedVersion:version,occupancyRef:occupancy,seatCount:4,csrfToken:csrf});
  if(p.endsWith('/rounds')){
   assert.equal(req.headers()['x-csrf-token'],csrf);
   commands.push(req.postDataJSON());
   if(commands.length===1)return route.abort('failed');
   if(commands.length===2){assert.deepEqual(commands[1],commands[0]);version=1;return json(200,{roundId:'vrd_test',revision:1,totalCents:2598,reused:true});}
   assert.notEqual(commands.at(-1).occupancyRef,occupancy);return json(409,{error:{code:'OCCUPANCY_CHANGED'}});
  }
  return json(404,{error:{code:'NOT_FOUND'}});
 });
 await page.goto('http://127.0.0.1:4173/equipe');
 await page.getByRole('heading',{name:'Mesas e chamados'}).waitFor();
 assert.equal(await page.getByRole('heading',{name:'Pedidos por mesa'}).isVisible(),false);
 await page.getByRole('button',{name:'Abrir comanda Mesa 01'}).click();
 await page.getByRole('heading',{name:'Mesa 01',exact:true}).waitFor();
 assert.equal(await page.getByRole('heading',{name:'Mesas e chamados'}).isVisible(),false);
 await page.getByRole('button',{name:'Bebidas',exact:true}).click();
 await page.getByLabel('Buscar produto').fill('maca');
 assert.equal(await page.getByRole('button',{name:/Suco de maçã.*Adicionar/}).count(),1);
 assert.equal(await page.getByRole('button',{name:/Prato do dia.*Adicionar/}).count(),0);
 await page.getByLabel('Buscar produto').fill('');
 await page.getByRole('button',{name:'Pratos',exact:true}).click();
 await page.getByRole('button',{name:'Cadeira 2',exact:true}).click();
 assert.equal(await page.getByRole('button',{name:'Cadeira 2',exact:true}).getAttribute('aria-pressed'),'true');
 await page.getByRole('button',{name:/Consumo lançado/}).click();
 await page.getByText('Total bruto da mesa:',{exact:false}).waitFor();
 await page.getByRole('button',{name:'Fechar',exact:true}).click();
 // Complemento obrigatório impede inclusão até seleção; revisão não envia automaticamente.
 await page.getByRole('button',{name:/Hambúrguer.*Selecionar opções/}).click();
 assert.equal(await page.getByRole('button',{name:/Adicionar ao pedido/}).isDisabled(),true);
 await page.getByLabel('Bem passado',{exact:false}).check();
 await page.getByRole('button',{name:/Adicionar ao pedido/}).click();
 await page.getByRole('button',{name:'Revisar pedido'}).click();
 await page.getByRole('button',{name:'Remover',exact:true}).click();
 assert.equal(commands.length,0);
 await page.getByRole('button',{name:'Revisar pedido'}).waitFor({state:'visible'});
 await page.getByRole('button',{name:'Opções de Prato do dia',exact:true}).click();
 await page.getByLabel('Quantidade',{exact:true}).fill('2');
 await page.getByLabel('Observação (opcional)').fill('Sem cebola');
 await page.getByRole('button',{name:/Adicionar ao pedido/}).click();
 // O diálogo fecha e o efeito de rascunho notifica o componente pai em commits React distintos.
 // Aguarda a prova da inclusão e do bloqueio efetivo, sem remover a asserção.
 await page.locator('.waiter-order-sheet[open]').waitFor({state:'hidden'});
 await page.waitForFunction(()=>{const b=document.querySelector('button[aria-label="Trocar mesa"]');return b instanceof HTMLButtonElement&&b.disabled;});
 assert.equal(await page.getByRole('button',{name:'Trocar mesa'}).isDisabled(),true);
 await page.getByText('Pedido em edição. Revise ou remova os itens antes de trocar de mesa.',{exact:true}).waitFor();
 await page.getByRole('tab',{name:'Mesas e chamados'}).click();
 await page.getByRole('heading',{name:'Mesas e chamados'}).waitFor();
 await page.getByRole('tab',{name:'Comandas'}).click();
 await page.getByRole('button',{name:'Revisar pedido'}).click();
 assert.equal(await page.getByRole('button',{name:'Remover'}).count(),1);
 await context.setOffline(true);
 await page.getByRole('dialog').getByRole('button',{name:'Confirmar pedido'}).waitFor();
 await page.waitForFunction(()=>[...document.querySelectorAll('dialog[open] button')].some(b=>b.textContent.trim()==='Confirmar pedido'&&b.disabled));
 assert.equal(await page.getByRole('button',{name:'Confirmar pedido'}).isDisabled(),true);
 assert.equal(commands.length,0);
 await context.setOffline(false);
 await page.getByRole('button',{name:'Confirmar pedido'}).click();
 await page.getByRole('dialog').getByText('Envio não confirmado.',{exact:false}).waitFor();
 assert.equal(commands.length,1);
 assert.equal(await page.getByRole('button',{name:'Conferir se o pedido chegou'}).isEnabled(),true);
 await page.getByRole('button',{name:'Conferir se o pedido chegou'}).click();
 await page.getByText('Pedido registrado:',{exact:false}).waitFor();
 assert.equal(commands.length,2);
 assert.equal(commands[0].occupancyRef,'b'.repeat(64));
 assert.equal(commands[0].items[0].seatNumber,2);
 assert.equal(commands[0].items[0].quantity,2);
 assert.equal(commands[0].items[0].note,'Sem cebola');
 await page.getByRole('button',{name:/Prato do dia.*Adicionar/}).click();
 await page.getByRole('button',{name:/Prato do dia.*Adicionar/}).click();
 assert.equal(commands.length,2);
 await page.getByRole('button',{name:'Revisar pedido'}).click();
 assert.equal(await page.getByRole('button',{name:'Remover'}).count(),1);
 occupancy='c'.repeat(64);version=0;
 await page.getByRole('button',{name:'Confirmar pedido'}).click();
 await page.getByText('A mesa recebeu outro atendimento.',{exact:false}).waitFor();
 assert.equal(commands.length,3);
 assert.equal(commands[2].items[0].quantity,2);
 assert.equal(await page.getByRole('button',{name:'Revisar pedido'}).isDisabled(),true);
 await page.waitForFunction(()=>{const b=document.querySelector('button[aria-label="Trocar mesa"]');return b instanceof HTMLButtonElement&&!b.disabled;});
 assert.equal(await page.getByRole('button',{name:'Trocar mesa'}).isDisabled(),false);
 for(const width of [320,360,393,768,1280]){await page.setViewportSize({width,height:852});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'overflow '+width);if(width<850){const bar=await page.locator('.waiter-order-footer').boundingBox();assert.ok(bar&&bar.y+bar.height<=853&&bar.y>=0,'barra fora da tela '+width);}}
 assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
 console.log('P3: composição, cadeira, offline e retry idempotente no Chromium (API simulada): OK.');
 await context.close();
}finally{await browser.close();}
