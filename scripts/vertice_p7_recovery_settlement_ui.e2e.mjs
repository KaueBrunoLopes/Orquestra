// Browser local + API simulada; não toca Cloudflare, não usa segredos reais.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch({headless:true});
const url='http://127.0.0.1:4173/equipe',csrf='a'.repeat(64);
const principal=(role,_unused,permissions=[],modules={menu:true,orders:true,kds:false,billing:false,manualPrint:false})=>({staffId:'vst_test',displayName:'Teste P7',role,expiresAt:new Date(Date.now()+3600000).toISOString(),csrfToken:csrf,permissions,modules});
try{
 // 05/12/2026: gerente sem autenticador cadastra a equipe e autoriza aparelhos pelo próprio /equipe.
 const ctx=await browser.newContext({viewport:{width:390,height:844}}),page=await ctx.newPage();
 const team=[{id:'vst_test',displayName:'Teste P7',role:'MANAGER',status:'ACTIVE',revision:1,locked:false}],created=[],pairings=[];
 await page.route('**/api/v1/**',async route=>{
  const req=route.request(),p=new URL(req.url()).pathname,m=req.method();
  const json=(status,body)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(p.endsWith('/staff/me'))return json(200,principal('MANAGER',false,['VIEW_TABLES','MANAGE_STAFF','CONFIGURE_OPERATION','EDIT_MENU'],{menu:true,orders:false,kds:false,billing:false,manualPrint:false}));
  if(p.includes('/mfa/'))throw new Error('o /equipe não deve mais chamar MFA');
  if(p.endsWith('/vertice/staff/team')&&m==='GET')return json(200,{staff:team,devices:[{id:'vsd_test',label:'Celular do gerente',status:'AUTHORIZED'}],managerRequired:false,canManage:true});
  if(p.endsWith('/vertice/staff/team')&&m==='POST'){
   assert.equal(req.headers()['x-csrf-token'],csrf);const body=req.postDataJSON();created.push(body);
   team.push({id:'vst_new0000000000000000',displayName:body.displayName,role:body.role,status:'ACTIVE',revision:1,locked:false});
   return json(201,{id:'vst_new0000000000000000',displayName:body.displayName,role:body.role,status:'ACTIVE',revision:1});
  }
  if(p.endsWith('/vertice/staff/pairings')&&m==='POST'){assert.equal(req.headers()['x-csrf-token'],csrf);pairings.push(req.postDataJSON());return json(201,{pairingId:'vdp_x',code:'ABCDE-FGHJK',label:'Celular do salão',restaurantSlug:'bistro-teste',expiresAt:new Date(Date.now()+600000).toISOString()});}
  if(p.endsWith('/staff/floor'))return json(200,{tables:[],requests:[],serverTime:new Date().toISOString()});
  return json(404,{error:{code:'NOT_FOUND'}});
 });
 await page.routeWebSocket(/\/api\/v1\/vertice\/stream$/,ws=>ws.close({code:1011}));
 await page.goto(url);
 const teamSection=page.getByRole('region',{name:'Equipe',exact:true});
 // /equipe em abas (07/12/2026): o turno abre em "Atender" (mesas e chamados); o cadastro da equipe fica em "Gerência".
 await page.getByRole('tab',{name:'Atender'}).waitFor();
 assert.equal(await page.getByRole('tab',{name:'Atender'}).getAttribute('aria-selected'),'true');
 assert.equal(await teamSection.isVisible(),false);
 await page.getByRole('tab',{name:'Gerência'}).click();
 await teamSection.getByRole('heading',{name:'Novo funcionário'}).waitFor();
 await page.getByText('Teste P7 (você)').waitFor();
 await teamSection.getByLabel('Nome').fill('Garçom Novo');
 await teamSection.getByLabel('Perfil').selectOption('WAITER');
 await teamSection.getByLabel('PIN (6 a 8 números)').fill('482915');
 await teamSection.getByRole('button',{name:'Cadastrar'}).click();
 await page.getByText('Garçom Novo cadastrado.',{exact:false}).waitFor();
 assert.deepEqual(created,[{displayName:'Garçom Novo',role:'WAITER',pin:'482915'}]);
 assert.equal(await teamSection.getByLabel('PIN (6 a 8 números)').inputValue(),'');
 await page.locator('.vertice-staff-row',{hasText:'Garçom Novo'}).waitFor();
 // O próprio gerente não tem botão de desativar.
 assert.equal(await page.locator('.vertice-staff-row',{hasText:'Teste P7 (você)'}).getByRole('button',{name:'Desativar'}).count(),0);
 await page.getByLabel('Nome do aparelho').fill('Celular do salão');
 await page.getByRole('button',{name:'Gerar código'}).click();
 await page.getByText('ABCDE-FGHJK').waitFor();
 assert.deepEqual(pairings,[{label:'Celular do salão'}]);
 assert.equal(await page.getByText('autenticador',{exact:false}).count(),0);
 assert.equal(await page.getByText('desligad',{exact:false}).count(),0);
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
 await p2.addInitScript(()=>{new MutationObserver(()=>{const ok=document.querySelector('dialog.ui-confirm[open] .ui-confirm-ok');if(ok)ok.click();}).observe(document,{subtree:true,childList:true});});await p2.goto(url);
 const basic=p2.getByRole('region',{name:'Encerramento simplificado'});
 await basic.getByLabel('Mesa para encerramento').selectOption('occ_test');
 await basic.getByLabel('Forma de pagamento').selectOption('PIX');
 const close=basic.getByRole('button',{name:'Confirmar quitação e liberar mesa'});
 assert.equal(await close.isDisabled(),true);
 pendingItems=0;await basic.getByRole('button',{name:'Atualizar atendimentos'}).click();
 await basic.getByRole('button',{name:'Confirmar quitação e liberar mesa'}).waitFor();
 await close.click();await basic.getByText('A conexão falhou antes da confirmação.',{exact:false}).waitFor();
 assert.equal(commands.length,1);
 await basic.getByRole('button',{name:'Conferir se foi registrado'}).click();
 await basic.getByText('Quitação confirmada e mesa liberada.',{exact:true}).waitFor();
 assert.equal(commands.length,2);assert.equal(settled,true);
 assert.equal(await p2.evaluate(()=>localStorage.length+sessionStorage.length),0);
 await c2.close();
 // Decisão 02/12/2026: caixa (ou gerente) desconta no fechamento básico o item cancelado ainda cobrado.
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
 await p3.addInitScript(()=>{new MutationObserver(()=>{const ok=document.querySelector('dialog.ui-confirm[open] .ui-confirm-ok');if(ok)ok.click();}).observe(document,{subtree:true,childList:true});});await p3.goto(url);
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
 console.log('P7: manager registers team and pairs devices without MFA; basic settlement production guard, same-key retry and cancelled-item adjustment: OK (API simulada).');
}finally{await browser.close();}
