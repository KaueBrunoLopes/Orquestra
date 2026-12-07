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
  if(p.endsWith('/staff/me'))return json(200,{staffId:'vst_test',displayName:'Garçom teste',role:'WAITER',expiresAt:new Date(Date.now()+3600000).toISOString(),modules:{menu:true,orders:true,kds:true,billing:true,manualPrint:true},csrfToken:csrf,permissions:['CREATE_ORDER']});
  if(p.endsWith('/orders/bootstrap'))return json(200,{tables:[{id:'tbl_a',label:'Mesa 01'}],products:[{id:'vmp_test',name:'Prato do dia',priceCents:1299,revision:1,availability:'AVAILABLE'}]});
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
 await page.getByRole('heading',{name:'Pedidos por mesa'}).waitFor();
 await page.getByRole('combobox',{name:'Mesa',exact:true}).selectOption('tbl_a');
 await page.getByLabel('Produto',{exact:true}).selectOption('vmp_test');
 await page.getByRole('button',{name:/Cadeira 2.*Lançar item/}).click();
 assert.equal(await page.getByLabel('Cadeira',{exact:true}).inputValue(),'2');
 await page.getByText('Total bruto da mesa:',{exact:false}).waitFor();
 await page.getByLabel('Quantidade',{exact:true}).fill('2');
 await page.getByLabel('Observação (opcional)').fill('Sem cebola');
 await page.getByRole('button',{name:'Adicionar ao pedido'}).click();
 await context.setOffline(true);
 await page.getByText('Sem conexão. Novos lançamentos estão bloqueados.').waitFor();
 assert.equal(await page.getByRole('button',{name:'Confirmar pedido'}).isDisabled(),true);
 assert.equal(commands.length,0);
 await context.setOffline(false);
 await page.getByRole('button',{name:'Confirmar pedido'}).click();
 await page.getByText('Envio não confirmado.',{exact:false}).waitFor();
 assert.equal(commands.length,1);
 assert.equal(await page.getByRole('combobox',{name:'Mesa',exact:true}).isDisabled(),true);
 await page.getByRole('button',{name:'Verificar o mesmo envio'}).click();
 await page.getByText('Pedido registrado:',{exact:false}).waitFor();
 assert.equal(commands.length,2);
 assert.equal(commands[0].occupancyRef,'b'.repeat(64));
 assert.equal(commands[0].items[0].seatNumber,2);
 assert.equal(commands[0].items[0].quantity,2);
 await page.getByLabel('Produto',{exact:true}).selectOption('vmp_test');
 await page.getByRole('button',{name:'Adicionar ao pedido'}).click();
 occupancy='c'.repeat(64);version=0;
 await page.getByRole('button',{name:'Confirmar pedido'}).click();
 await page.getByText('A mesa recebeu outro atendimento.',{exact:false}).waitFor();
 assert.equal(commands.length,3);
 assert.equal(await page.getByRole('button',{name:'Confirmar pedido'}).isDisabled(),true);
 assert.equal(await page.getByRole('button',{name:'Remover'}).count(),0);
 assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
 console.log('P3: composição, cadeira, offline e retry idempotente no Chromium (API simulada): OK.');
 await context.close();
}finally{await browser.close();}
