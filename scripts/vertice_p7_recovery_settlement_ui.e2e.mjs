// Browser local + API simulada; não toca Cloudflare, não usa segredos reais.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch({headless:true});
const url='http://127.0.0.1:4173/equipe',csrf='a'.repeat(64);
const principal=(role,verified,permissions=[])=>({staffId:'vst_test',displayName:'Teste P7',role,expiresAt:new Date(Date.now()+3600000).toISOString(),managerMfaVerified:verified,csrfToken:csrf,permissions});
try{
 const ctx=await browser.newContext({viewport:{width:390,height:844}}),page=await ctx.newPage();
 let rotated=false,startCount=0,confirmCount=0;
 const candidate={rotationId:'11111111-1111-4111-8111-111111111111',secret:'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',expiresAt:new Date(Date.now()+300000).toISOString()};
 const codes=['VTX-111111-222222-333333-444444','VTX-555555-666666-777777-888888'];
 await page.route('**/api/v1/**',async route=>{
  const req=route.request(),p=new URL(req.url()).pathname,m=req.method();
  const json=(status,body)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(p.endsWith('/staff/me'))return json(200,principal('MANAGER',rotated));
  if(p.endsWith('/mfa/status'))return json(200,{enrolled:true,configured:true,verified:rotated});
  if(m==='POST'&&p.endsWith('/mfa/rotate-start')){
   assert.equal(req.headers()['x-csrf-token'],csrf);startCount++;
   assert.deepEqual(req.postDataJSON(),{method:'RECOVERY',code:'VTX-AAAAAA-BBBBBB-CCCCCC-DDDDDD'});
   return json(201,candidate);
  }
  if(m==='POST'&&p.endsWith('/mfa/rotate-confirm')){
   assert.equal(req.headers()['x-csrf-token'],csrf);confirmCount++;
   const body=req.postDataJSON();assert.equal(body.rotationId,candidate.rotationId);
   if(confirmCount===1)return json(401,{error:{code:'STAFF_MFA_INVALID'}});
   assert.equal(body.code,'123456');rotated=true;return json(200,{verified:true,recoveryCodes:codes});
  }
  return json(404,{error:{code:'NOT_FOUND'}});
 });
 await page.goto(url);await page.getByRole('button',{name:'Substituir autenticador',exact:true}).click();
 const section=page.getByRole('region',{name:'Substituir autenticador'});
 await section.getByLabel('Código do fator atual').fill('VTX-AAAAAA-BBBBBB-CCCCCC-DDDDDD');
 await section.getByRole('button',{name:'Gerar chave temporária'}).click();
 await section.getByText(candidate.secret,{exact:true}).waitFor();
 assert.equal(startCount,1);assert.equal(rotated,false);
 await section.getByLabel('Código do novo autenticador').fill('000000');
 await section.getByRole('button',{name:'Confirmar novo autenticador'}).click();
 await section.getByRole('alert').waitFor();
 assert.equal(await section.getByLabel('Código do novo autenticador').inputValue(),'');
 await section.getByLabel('Código do novo autenticador').fill('123456');
 await section.getByRole('button',{name:'Confirmar novo autenticador'}).click();
 await page.getByRole('region',{name:'Novos códigos de recuperação'}).getByText(codes[0],{exact:true}).waitFor();
 assert.equal(rotated,true);assert.equal(confirmCount,2);
 await page.getByRole('button',{name:'Já guardei os novos códigos'}).click();
 assert.equal(await page.getByText(codes[0],{exact:true}).count(),0);
 assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
 await ctx.close();

 const c2=await browser.newContext({viewport:{width:393,height:852}}),p2=await c2.newPage();
 let settled=false,commands=[],pendingItems=1;
 await p2.route('**/api/v1/**',async route=>{
  const req=route.request(),p=new URL(req.url()).pathname,m=req.method();
  const json=(status,body)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(p.endsWith('/staff/me'))return json(200,principal('CASHIER',false,['VIEW_BILL','REGISTER_PAYMENT']));
  if(p.endsWith('/finance/basic/queue'))return json(200,{billing:false,occupancies:settled?[]:[{occupancyId:'occ_test',tableId:'tbl_test',tableLabel:'07',revision:2,balanceCents:3000,pendingItems}]});
  if(m==='POST'&&p.endsWith('/finance/basic/settle')){
   assert.equal(req.headers()['x-csrf-token'],csrf);const command=req.postDataJSON();commands.push(command);
   assert.equal(command.occupancyId,'occ_test');assert.equal(command.tableId,'tbl_test');assert.equal(command.expectedRevision,2);assert.equal(command.amountCents,3000);assert.equal(command.paymentMethod,'PIX');
   if(commands.length===1){settled=true;return route.abort('failed');}
   assert.deepEqual(commands[0],commands[1]);return json(200,{ok:true,reused:true});
  }
  return json(404,{error:{code:'NOT_FOUND'}});
 });
 p2.on('dialog',d=>d.accept());await p2.goto(url);
 const basic=p2.getByRole('region',{name:'Encerramento simplificado'});
 await basic.getByLabel('Mesa para encerramento').selectOption('occ_test');
 await basic.getByLabel('Meio externo').selectOption('PIX');
 const close=basic.getByRole('button',{name:'Confirmar quitação e liberar mesa'});
 assert.equal(await close.isDisabled(),true);
 pendingItems=0;await basic.getByRole('button',{name:'Atualizar atendimentos'}).click();
 await basic.getByRole('button',{name:'Confirmar quitação e liberar mesa'}).waitFor();
 await close.click();await basic.getByText('Envio não confirmado.',{exact:false}).waitFor();
 assert.equal(commands.length,1);
 await basic.getByRole('button',{name:'Consultar mesmo fechamento'}).click();
 await basic.getByText('Quitação confirmada e mesa liberada.',{exact:true}).waitFor();
 assert.equal(commands.length,2);assert.equal(settled,true);
 assert.equal(await p2.evaluate(()=>localStorage.length+sessionStorage.length),0);
 await c2.close();
 // Decisão 02/12/2026: caixa (ou gerente com MFA) desconta no fechamento básico o item cancelado ainda cobrado.
 const c3=await browser.newContext({viewport:{width:393,height:852}}),p3=await c3.newPage();
 let adjusted=null;
 await p3.route('**/api/v1/**',async route=>{
  const req=route.request(),p=new URL(req.url()).pathname,m=req.method();
  const json=(status,body)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(p.endsWith('/staff/me'))return json(200,principal('CASHIER',false,['VIEW_BILL','REGISTER_PAYMENT','APPLY_REFUND']));
  if(p.endsWith('/finance/basic/queue'))return json(200,{billing:false,occupancies:[{occupancyId:'occ_adj',tableId:'tbl_adj',tableLabel:'08',revision:adjusted?4:3,checkId:'vck_adj',balanceCents:adjusted?2000:6200,pendingItems:0,
   cancelledItems:adjusted?[]:[{id:'voi_adj',productName:'Massa Teste',quantity:1,chargedCents:4200}]}]});
  if(m==='POST'&&p.endsWith('/finance/basic/adjust')){
   assert.equal(req.headers()['x-csrf-token'],csrf);adjusted=req.postDataJSON();
   return json(201,{ok:true,reused:false,entryId:'vfe_adj',revision:4});
  }
  return json(404,{error:{code:'NOT_FOUND'}});
 });
 p3.on('dialog',d=>d.accept());await p3.goto(url);
 const b3=p3.getByRole('region',{name:'Encerramento simplificado'});
 await b3.getByLabel('Mesa para encerramento').selectOption('occ_adj');
 const discount=b3.getByRole('button',{name:'Descontar'});
 assert.equal(await discount.isDisabled(),true);
 await b3.getByLabel('Motivo do desconto').fill('Massa cancelada, cliente não paga');
 await discount.click();
 await b3.getByText('Desconto do item cancelado registrado.',{exact:true}).waitFor();
 assert.deepEqual({...adjusted,idempotencyKey:undefined},{checkId:'vck_adj',kind:'CANCEL_ADJUSTMENT',itemId:'voi_adj',amountCents:4200,reason:'Massa cancelada, cliente não paga',expectedRevision:3,idempotencyKey:undefined});
 await b3.getByText('Saldo a quitar: R$',{exact:false}).filter({hasText:'20,00'}).waitFor();
 assert.equal(await b3.getByRole('button',{name:'Descontar'}).count(),0);
 await c3.close();
 console.log('P7: MFA replacement and one-time codes; basic settlement production guard, same-key retry and cancelled-item adjustment: OK (API simulada).');
}finally{await browser.close();}
