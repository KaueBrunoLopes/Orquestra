import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch({headless:true});
try{
 const context=await browser.newContext({viewport:{width:393,height:852}}),page=await context.newPage(),csrf='a'.repeat(64);
 const flow=[{state:'RECEIVED',label:'Recebido'},{state:'IN_PREPARATION',label:'Em preparo'},{state:'READY',label:'Pronto'}];
 let step=0,printAttempts=0,events=[],paid=0,closed=false,commands=[],credited=false,documentReads=0,docVersion=0;
 let queueClosedRead=0,recentReads=0,historyReads=0,secondOpen=false,remoteReleased=false,reconcile=false,reconcilePaid=1100,reconcileRevision=100,reconcileFee=100,reconcileStale=true,reconcilePosts=0;
 const clubMember=()=>({id:'vcm_test',name:'Cliente teste',phoneMasked:'••••1234',balance:credited?35:25,expiringSoon:{points:0,date:null},visitedToday:false,redeemedToday:false});
 const item=()=>({id:'voi_test',roundId:'vrd_test',createdAt:new Date(Date.now()-17*60000).toISOString(),name:'Prato de teste',quantity:1,note:'Sem cebola',state:flow[step].state,step,revision:step+1,flow,stationId:null,stationName:'Fila central',tableId:'tbl_a',tableLabel:'01',seatNumber:null,deliveryEvidence:step===2?'AUTO_ASSUMED':null});
 const ticket=[{id:'voi_test',name:'Prato de teste',quantity:1,note:'Sem cebola',tableLabel:'01',seatNumber:null,cancelled:0,stationName:'Fila central'}];
 const bill=()=>({id:'vck_test',tableLabel:'01',revision:step+paid+(closed?1:0),grossCents:1000,adjustmentsCents:0,paidCents:paid,balanceCents:1000-paid,collectiveCents:1000,seats:[],items:[{id:'voi_test',name:'Prato de teste',quantity:1,state:flow[step].state,seatNumber:null,netCents:1000}],entries:paid?[{id:'vfe_test',kind:'PAYMENT',amountCents:paid,paymentMethod:'PIX',reason:'Pagamento de teste',occurredAt:new Date().toISOString()}]:[],closedAt:closed?new Date().toISOString():null,closure:closed?{participants:3,shares:[334,333,333]}:null});
 await page.addInitScript(()=>{window.print=()=>{window.__printCalled=(window.__printCalled??0)+1;};});
 await page.route('**/api/v1/**',async route=>{
  const req=route.request(),p=new URL(req.url()).pathname,method=req.method();
  const json=(status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  if(p.endsWith('/staff/me'))return json(200,{staffId:'vst_test',displayName:'Equipe teste',role:'CASHIER',expiresAt:new Date(Date.now()+3600000).toISOString(),modules:{menu:true,orders:true,kds:true,billing:true,manualPrint:true,loyalty:true},csrfToken:csrf,permissions:['VIEW_TABLES','VIEW_KDS','UPDATE_KDS','PRINT_ORDER','REPRINT_ORDER','VIEW_BILL','REGISTER_PAYMENT',...(reconcile?['APPLY_DISCOUNT','APPLY_REFUND']:[])]});
  if(method==='GET'){
   if(p.endsWith('/kitchen/queue'))return json(200,{items:[item()],truncated:false});
   if(p.endsWith('/kitchen/salon'))return json(200,{items:step===2?[item()]:[],truncated:false});
   if(p.endsWith('/print/jobs'))return json(200,{jobs:[{id:'vpj_test',roundId:'vrd_test',stationKey:'central',ticketVersion:1,ticket,stale:false,attemptCount:printAttempts,lastAttemptId:printAttempts?'vpa_test':null,events}],profiles:{},truncated:false});
   if(p.endsWith('/staff/club'))return json(200,{programName:'Clube de teste',earnMode:'AMOUNT',pointsPerReal:1,visitPoints:10,validityMonths:12,rulesNote:'',rewards:[],canReverse:false,joinAvailable:true});
   if(p.endsWith('/staff/club/checkout/vck_test'))return json(200,{members:[],credited});
   if(p.endsWith('/finance/indicators'))return json(200,{netCents:paid,discountsCents:0,reversalsCents:0,closedCount:closed?1:0,closedConsumptionCents:1000,methods:[],club:null});
   if(p.endsWith('/finance/recent')){recentReads++;return json(200,{checks:[{...bill(),closedAt:new Date().toISOString()}],truncated:false});}
   if(p.endsWith('/finance/history')){historyReads++;return json(200,{from:'2026-12-09',to:'2026-12-09',today:'2026-12-09',timezone:'America/Campo_Grande',checks:closed?[{id:'vck_test',tableLabel:'01',closedAt:'2026-12-09T12:00:00Z',operator:'Equipe teste',consumptionCents:1000,paidCents:1000}]:[],nextCursor:null});}
   if(p.endsWith('/finance/daily-summary'))return json(200,{from:'2026-12-09',closedCount:1,grossCents:1000,discountsCents:0,cancellationsCents:0,writeOffCents:0,netSalesCents:1000,netReceivedCents:1000,methods:[]});
   if(reconcile&&p.endsWith('/finance/adjustments/vck_test'))return json(200,{revision:reconcileRevision,discountType:'NONE',discountValue:0,feeBp:reconcileFee?1000:0,discountCents:0,feeCents:reconcileFee,baseCents:1000,previousBaseCents:1100,stale:reconcileStale,awaiting:false,defaultFeeBp:1000,paidCents:reconcilePaid,writeOffCents:0,items:[{id:'voi_test',seatNumber:null,baseCents:1000}],seatPaid:[],reversiblePayments:[{id:'vfe_reconcile',seatNumber:null,method:'PIX',remainingCents:reconcilePaid,occurredAt:'2026-12-09T12:00:00Z'}],paymentsTruncated:false});
   const currentBill=reconcile?{...bill(),revision:reconcileRevision,closedAt:null,closure:null,paidCents:reconcilePaid,balanceCents:1000+reconcileFee-reconcilePaid,serviceFeeCents:reconcileFee,adjustmentStale:Number(reconcileStale),entries:[{id:'vfe_reconcile',kind:'PAYMENT',amountCents:1100,paymentMethod:'PIX',reason:'Teste de conciliação',occurredAt:'2026-12-09T12:00:00Z'}]}:bill();
   const other={...bill(),id:'vck_other',tableLabel:'02',requestedBill:1,closedAt:null,closure:null,paidCents:0,balanceCents:1000};
   if(p.endsWith('/finance/queue')){if(closed)queueClosedRead++;return json(200,{checks:[...(closed&&!reconcile?[]:[currentBill]),...(secondOpen&&!remoteReleased?[other]:[])]});}
   if(p.endsWith('/finance/checks/vck_other'))return json(200,remoteReleased?{...other,closedAt:'2026-12-09T12:00:00Z',managerReleased:1}:other);
   if(p.endsWith('/finance/checks/vck_test'))return json(200,currentBill);
   if(p.includes('/finance/documents/')){
    documentReads++;
    const kind=p.includes('/prebill/')?'prebill':'receipt';
    return json(200,{...bill(),closedAt:closed?'2026-12-09T12:00:00Z':null,entries:[],kind,revision:bill().revision+docVersion,generatedAt:new Date().toISOString(),restaurantName:'Restaurante teste',timezone:'America/Campo_Grande',items:[{...bill().items[0],unitCents:1000,options:'Ponto: ao ponto'}],payments:paid?[{id:'vfe_test',kind:'PAYMENT',amountCents:paid,method:'PIX',occurredAt:'2026-12-09T12:00:00Z'}]:[]});
   }
  }else{
   assert.equal(req.headers()['x-csrf-token'],csrf);
   const body=req.postDataJSON();
   if(p.endsWith('/staff/club/lookup')){assert.equal(body.phone,'11999991234');return json(200,{member:clubMember()});}
   if(p.endsWith('/staff/club/earn')){assert.equal(closed,true);assert.equal(body.checkId,'vck_test');assert.equal(body.amountCents,1000);assert.equal(credited,false);credited=true;return json(201,{points:10,member:clubMember()});}
   if(p.endsWith('/advance')){assert.equal(body.expectedRevision,step+1);step++;return json(201,{revision:step+1,state:flow[step].state});}
   if(p.endsWith('/print/jobs/vpj_test/attempts')){printAttempts++;assert.equal(body.action,printAttempts===1?'PRINT':'REPRINT');return json(201,{attemptId:'vpa_test',action:body.action,printerSlot:'BROWSER',printerLabel:null,ticket,ticketVersion:1});}
   if(p.endsWith('/print/attempts/vpa_test/events')){events.push({eventType:body.eventType});return json(201,{ok:true});}
   if(reconcile&&p.endsWith('/finance/checks/vck_test/entries')){
    assert.equal(body.kind,'PAYMENT_REVERSAL');assert.equal(body.relatedEntryId,'vfe_reconcile');assert.equal(body.amountCents,100);assert.equal(body.expectedRevision,100);assert.equal(reconcilePosts,0);
    reconcilePosts++;reconcilePaid-=100;reconcileRevision++;return json(201,{entryId:'vfe_reversed',revision:reconcileRevision});
   }
   if(reconcile&&p.endsWith('/finance/adjustments/vck_test')){
    assert.equal(body.expectedRevision,101);assert.equal(body.feeBp,0);assert.equal(body.discountType,'NONE');assert.equal(reconcilePaid,1000);assert.equal(reconcilePosts,1);
    reconcilePosts++;reconcileFee=0;reconcileStale=false;reconcileRevision++;return json(200,{revision:reconcileRevision});
   }
   if(p.endsWith('/finance/checks/vck_test/entries')){
    commands.push(body);assert.equal(body.amountCents,1000);assert.equal(body.paymentMethod,'PIX');
    assert.equal(body.closeParticipants,3);if(commands.length===1){paid=1000;closed=true;return route.abort('failed');}
    assert.deepEqual(commands[0],commands[1]);return json(200,{entryId:'vfe_test',revision:step+paid,reused:true});
   }
   if(p.endsWith('/finance/checks/vck_test/close')){assert.equal(paid,1000);assert.equal(step,2);assert.equal(body.participants,3);closed=true;return json(201,{shares:[334,333,333]});}
  }
  return json(404,{error:{code:'NOT_FOUND'}});
 });
 // Aceita as confirmações Blue Gray (UX6) como antes aceitava as do navegador.
 await page.addInitScript(()=>{new MutationObserver(()=>{const ok=document.querySelector('dialog.ui-confirm[open] .ui-confirm-ok');if(ok)ok.click();}).observe(document,{subtree:true,childList:true});});
 await page.goto('http://127.0.0.1:4173/equipe');
 await page.getByRole('heading',{name:'Produção e salão'}).waitFor();
 await page.locator('.staff-kds-ticket.critical').waitFor();
 await page.getByRole('button',{name:'Tela cheia — somente cards'}).click();
 await page.locator('.staff-kds-board.cards-only .staff-kds-ticket').waitFor();
 assert.equal(await page.getByRole('heading',{name:'Cozinha digital'}).isVisible(),false);
 await page.getByRole('button',{name:'Sair da tela cheia'}).click();
 await page.getByRole('heading',{name:'Cozinha digital'}).waitFor();
 await page.getByRole('button',{name:'Avançar: Em preparo'}).click();
 await page.getByRole('button',{name:'Avançar: Pronto'}).click();
 await page.getByText('Pronto · entrega presumida pelo sistema (não confirmação física)',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Preparar impressão'}).click();
 await page.getByRole('button',{name:'Registrar abertura da prévia'}).click();
 await page.getByRole('button',{name:'Abrir diálogo de impressão'}).click();
 assert.equal(await page.evaluate(()=>window.__printCalled),1);
 await page.getByLabel('Motivo da falha (opcional)').fill('Sem papel');
 await page.getByRole('button',{name:'Relatar falha'}).click();
 await page.getByText('Falha relatada',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Reimprimir (2ª via)'}).click();
 await page.getByRole('heading',{name:'2ª VIA — REIMPRESSÃO'}).waitFor();
 await page.getByRole('button',{name:'Resultado desconhecido'}).click();
 await page.getByRole('combobox',{name:'Comanda'}).selectOption('vck_test');
 await page.getByRole('button',{name:'Imprimir pré-conta'}).click();
 const prebill=page.getByRole('dialog',{name:'CONFERÊNCIA DE CONSUMO'});
 await prebill.waitFor();
 assert.match(await prebill.innerText(),/NÃO FISCAL/);
 assert.match(await prebill.innerText(),/Ponto: ao ponto/);
 docVersion++;
 await prebill.getByRole('button',{name:'Imprimir documento'}).click();
 await prebill.getByText('A conta mudou.',{exact:false}).waitFor();
 assert.equal(await page.evaluate(()=>window.__printCalled),1);
 await prebill.getByRole('button',{name:'Imprimir documento'}).click();
 await prebill.getByText('Diálogo de impressão solicitado.',{exact:false}).waitFor();
 assert.equal(await page.evaluate(()=>window.__printCalled),2);
 assert.equal(commands.length,0);
 assert.equal(documentReads,3);
 await prebill.getByRole('button',{name:'Fechar prévia'}).click();
 await page.getByRole('button',{name:'Clube de benefícios',exact:true}).click();
 const clubDrawer=page.getByRole('dialog',{name:'Clube de benefícios'});
 await clubDrawer.waitFor();
 await clubDrawer.getByLabel('WhatsApp do cliente').fill('11999991234');
 await page.getByRole('button',{name:'Consultar',exact:true}).click();
 await page.getByText('Pontos previstos pelo valor',{exact:true}).waitFor();
 assert.equal(await page.locator('.club-checkout-preview').getByText('25 pontos',{exact:true}).count(),1);
 assert.equal(await page.locator('.club-checkout-preview').getByText('+10 pontos',{exact:true}).count(),1);
 assert.equal(await page.getByRole('button',{name:'Lançar pelo valor'}).count(),0);
 await clubDrawer.getByRole('button',{name:'Fechar clube'}).click();
 await clubDrawer.waitFor({state:'hidden'});
 await page.getByRole('button',{name:'Dinheiro',exact:true}).click();
 await page.getByRole('button',{name:'Receber saldo integral'}).click();
 await page.getByLabel('Dinheiro entregue (opcional)').fill('20,00');
 assert.match(await page.locator('.cash-change').innerText(),/R\$\s*10,00/);
 await page.getByRole('button',{name:'Pix',exact:true}).click();
 await page.getByLabel('Valor em reais').fill('10,00');
 await page.getByLabel('Justificativa').fill('Pagamento de teste');
 assert.equal(await page.getByRole('button',{name:'Fechar conta e liberar mesa'}).isDisabled(),true);
 await page.getByLabel('Participantes no consumo coletivo').fill('3');
 await page.getByRole('button',{name:'Registrar lançamento'}).click();
 await page.getByText('Envio não confirmado. Consulte o mesmo lançamento, sem registrar outro pagamento.').waitFor();
 assert.equal(commands.length,1);
 await page.getByRole('button',{name:'Consultar mesmo lançamento'}).click();
 await page.getByText('Operação registrada.',{exact:true}).waitFor();
 assert.equal(commands.length,2);
 await page.getByText('Mesa liberada',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Comprovante / 2ª via'}).click();
 const receipt=page.getByRole('dialog',{name:'COMPROVANTE DE RECEBIMENTOS'});
 await receipt.getByText('Conta encerrada.',{exact:true}).waitFor();
 assert.match(await receipt.innerText(),/NÃO FISCAL/);
 assert.match(await receipt.innerText(),/Pix/);
 await receipt.getByRole('button',{name:'Imprimir documento'}).click();
 await receipt.getByText('Diálogo de impressão solicitado.',{exact:false}).waitFor();
 assert.equal(await page.evaluate(()=>window.__printCalled),3);
 assert.equal(commands.length,2);
 await receipt.getByRole('button',{name:'Fechar prévia'}).click();
 await page.getByRole('button',{name:'Clube de benefícios',exact:true}).click();
 await clubDrawer.getByText('Cliente teste',{exact:true}).waitFor();
 await clubDrawer.getByRole('button',{name:'Lançar pelo valor'}).click();
 await page.getByText('Esta comanda já recebeu pontos.',{exact:true}).waitFor();
 assert.equal(credited,true);
 assert.equal(await page.locator('.club-checkout-preview').getByText('35 pontos',{exact:true}).count(),1);
 await clubDrawer.getByRole('button',{name:'Fechar clube'}).click();
 assert.equal(await page.getByRole('combobox',{name:'Comanda'}).inputValue(),'');
 assert.equal(await page.getByRole('combobox',{name:'Comanda'}).locator('option').count(),1);
 assert.equal(await page.locator('.cash-table-card').count(),0);
 assert.equal(await page.getByRole('button',{name:'Encerradas',exact:true}).count(),0);
 assert.equal(recentReads,0);assert.ok(queueClosedRead>0);
 await page.getByRole('button',{name:'Concluir atendimento'}).click();
 assert.equal(await page.getByRole('button',{name:'Clube de benefícios',exact:true}).count(),0);
 await page.getByRole('tab',{name:'Indicadores'}).click();await page.getByText('Recebimentos líquidos',{exact:true}).waitFor();
 // Desktop dedicado: histórico separado, filtro de mesa/status e três colunas com atendimento ativo.
 await page.setViewportSize({width:1440,height:900});
 await page.goto('http://127.0.0.1:4173/equipe?restaurante=rest-teste&area=caixa');
 await page.locator('.staff-shell-cashier .cash-workstation').waitFor();
 const nav=page.getByRole('complementary',{name:'Navegação do caixa'});
 await nav.waitFor();
 const rail=await nav.boundingBox();assert.equal(rail.width,72);
 assert.equal(await page.locator('.cashier-nav-bar').count(),0);
 const header=await page.locator('.staff-topbar').boundingBox(),main=await page.locator('.staff-main').boundingBox();assert.ok(main.y-(header.y+header.height)<=12,'Sem faixa vertical extra');
 await nav.getByRole('button',{name:'Expandir menu lateral'}).click();
 assert.ok((await nav.boundingBox()).width>=220);
 await nav.getByRole('tab',{name:'Indicadores'}).click();await page.getByText('Recebimentos líquidos',{exact:true}).waitFor();
 await nav.getByRole('tab',{name:'Recebimentos'}).click();await nav.getByRole('button',{name:'Recolher menu lateral'}).click();
 assert.equal((await nav.boundingBox()).width,72);
 await nav.getByRole('button',{name:'Expandir menu lateral'}).click();
 await nav.getByRole('tab',{name:'Histórico'}).click();
 await page.getByRole('heading',{name:'Histórico de vendas'}).waitFor();
 await page.getByRole('button',{name:'Buscar vendas'}).click();
 await page.getByText('Mesa 01 · R
 await page.getByRole('button',{name:'Clube de benefícios',exact:true}).waitFor();
 assert.equal(await page.locator('.cash-workspace-grid .cash-loyalty').count(),0);
 assert.equal(await page.locator('.cash-workspace-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),3);
 assert.equal(await clubDrawer.isVisible(),false);
 const bounds=await page.locator('.cash-workspace-grid .cash-pane').evaluateAll(els=>els.map(e=>({left:e.getBoundingClientRect().left,top:e.getBoundingClientRect().top,right:e.getBoundingClientRect().right})));
 assert.equal(bounds.length,3);assert.ok(bounds.every(b=>Math.abs(b.top-bounds[0].top)<2&&b.right<=1440));
 for(const width of [1440,1280,1024,900,393]){await page.setViewportSize({width,height:900});await page.waitForFunction(w=>innerWidth===w,width);const layout=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll('.staff-shell-cashier, .staff-shell-cashier *')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.right>innerWidth+1||r.left< -1)&&!e.closest('.cash-pane-scroll');}).slice(0,12).map(e=>({tag:e.tagName,cls:String(e.className),left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right}))}));assert.ok(layout.scrollWidth<=layout.width+1,JSON.stringify(layout));}

 assert.equal(await nav.isVisible(),false);
 await page.getByRole('button',{name:'Abrir menu',exact:true}).click();await nav.waitFor();
 await nav.getByRole('tab',{name:'Indicadores'}).click();await nav.waitFor({state:'hidden'});
 await page.getByRole('button',{name:'Abrir menu',exact:true}).click();await nav.getByRole('tab',{name:'Recebimentos'}).click();await nav.waitFor({state:'hidden'});
 await page.getByRole('button',{name:'Clube de benefícios',exact:true}).click();
 await clubDrawer.waitFor();
 assert.equal(await clubDrawer.evaluate(el=>el.getBoundingClientRect().width<=innerWidth),true);
 await page.keyboard.press('Escape');await clubDrawer.waitFor({state:'hidden'});
 remoteReleased=true;
 await page.getByRole('button',{name:'Atualizar contas'}).click();
 await page.getByRole('heading',{name:'Selecione uma conta'}).waitFor();
 assert.equal(await selector.locator('option').count(),1);
 assert.equal(await selector.inputValue(),'');assert.equal(await queue.locator('.cash-table-card').count(),0);assert.equal(recentReads,0);
 assert.equal(closed,true);assert.equal(paid,1000);assert.equal(printAttempts,2);
 // Conciliação real da interface, API simulada: retira taxa depois de receber.
 reconcile=true;
 await page.setViewportSize({width:1280,height:900});
 await page.goto('http://127.0.0.1:4173/equipe?restaurante=rest-teste&area=caixa');
 await page.getByRole('combobox',{name:'Comanda'}).selectOption('vck_test');
 await page.getByRole('button',{name:'Revisar taxa e desconto',exact:true}).click();
 await page.getByRole('button',{name:'Retirar taxa e desconto',exact:true}).click();
 await page.getByText('Conciliação necessária:',{exact:false}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Confirmar novos valores'}).isDisabled(),true);
 await page.getByLabel('Recebimento a conciliar').selectOption('vfe_reconcile');
 assert.equal(await page.getByLabel('Valor a reverter',{exact:false}).inputValue(),'1,00');
 await page.getByLabel('Valor a reverter',{exact:false}).fill('1,01');
 assert.equal(await page.getByRole('button',{name:'Confirmar reversão do recebimento'}).isDisabled(),true);
 await page.getByLabel('Valor a reverter',{exact:false}).fill('1,00');
 await page.getByRole('button',{name:'Confirmar reversão do recebimento'}).click();
 await page.getByText('Reversão registrada.',{exact:false}).waitFor();
 await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent?.trim()==='Confirmar novos valores'&&!b.disabled));
 assert.equal(await page.getByLabel('Taxa de serviço (%)').inputValue(),'0,00');
 await page.getByRole('button',{name:'Confirmar novos valores'}).click();
 await page.getByRole('button',{name:'Taxa de serviço e desconto geral',exact:true}).waitFor();
 assert.equal(reconcilePosts,2);assert.equal(reconcilePaid,1000);assert.equal(reconcileFee,0);
 assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
 console.log('P7: produção, entrega presumida, impressão manual, falha, reimpressão, pagamento idempotente e encerramento no navegador com API simulada: OK.');
 await context.close();
}finally{await browser.close();}
,{exact:false}).waitFor();
 assert.ok(historyReads>0);
 await page.getByRole('button',{name:'Comprovante / 2ª via'}).click();
 await receipt.getByText('Conta encerrada.',{exact:true}).waitFor();
 await receipt.getByRole('button',{name:'Fechar prévia'}).click();
 await nav.getByRole('tab',{name:'Recebimentos'}).click();await nav.getByRole('button',{name:'Recolher menu lateral'}).click();
 secondOpen=true;
 await page.getByRole('button',{name:'Atualizar contas'}).click();
 const queue=page.getByRole('complementary',{name:'Fila de contas'}),selector=queue.getByRole('combobox',{name:'Comanda'});
 await selector.locator('option[value="vck_other"]').waitFor({state:'attached'});
 assert.equal(await selector.locator('option[value="vck_test"]').count(),0);
 await queue.getByRole('button',{name:'Saldo zerado',exact:true}).click();
 assert.equal(await selector.locator('option').count(),1);
 await queue.getByRole('button',{name:'Pediram conta',exact:true}).click();
 await selector.locator('option[value="vck_other"]').waitFor({state:'attached'});
 await queue.getByLabel('Buscar mesa ou balcão').fill('01');
 assert.equal(await selector.locator('option').count(),1);
 await queue.getByLabel('Buscar mesa ou balcão').fill('02');
 await selector.selectOption('vck_other');
 await page.getByRole('button',{name:'Clube de benefícios',exact:true}).waitFor();
 assert.equal(await page.locator('.cash-workspace-grid .cash-loyalty').count(),0);
 assert.equal(await page.locator('.cash-workspace-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),3);
 assert.equal(await clubDrawer.isVisible(),false);
 const bounds=await page.locator('.cash-workspace-grid .cash-pane').evaluateAll(els=>els.map(e=>({left:e.getBoundingClientRect().left,top:e.getBoundingClientRect().top,right:e.getBoundingClientRect().right})));
 assert.equal(bounds.length,3);assert.ok(bounds.every(b=>Math.abs(b.top-bounds[0].top)<2&&b.right<=1440));
 for(const width of [1440,1280,1024,900,393]){await page.setViewportSize({width,height:900});await page.waitForFunction(w=>innerWidth===w,width);const layout=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll('.staff-shell-cashier, .staff-shell-cashier *')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.right>innerWidth+1||r.left< -1)&&!e.closest('.cash-pane-scroll');}).slice(0,12).map(e=>({tag:e.tagName,cls:String(e.className),left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right}))}));assert.ok(layout.scrollWidth<=layout.width+1,JSON.stringify(layout));}

 assert.equal(await nav.isVisible(),false);
 await page.getByRole('button',{name:'Abrir menu',exact:true}).click();await nav.waitFor();
 await nav.getByRole('tab',{name:'Indicadores'}).click();await nav.waitFor({state:'hidden'});
 await page.getByRole('button',{name:'Abrir menu',exact:true}).click();await nav.getByRole('tab',{name:'Recebimentos'}).click();await nav.waitFor({state:'hidden'});
 await page.getByRole('button',{name:'Clube de benefícios',exact:true}).click();
 await clubDrawer.waitFor();
 assert.equal(await clubDrawer.evaluate(el=>el.getBoundingClientRect().width<=innerWidth),true);
 await page.keyboard.press('Escape');await clubDrawer.waitFor({state:'hidden'});
 assert.equal(closed,true);assert.equal(paid,1000);assert.equal(printAttempts,2);
 // Conciliação real da interface, API simulada: retira taxa depois de receber.
 reconcile=true;
 await page.setViewportSize({width:1280,height:900});
 await page.goto('http://127.0.0.1:4173/equipe?restaurante=rest-teste&area=caixa');
 await page.getByRole('combobox',{name:'Comanda'}).selectOption('vck_test');
 await page.getByRole('button',{name:'Revisar taxa e desconto',exact:true}).click();
 await page.getByRole('button',{name:'Retirar taxa e desconto',exact:true}).click();
 await page.getByText('Conciliação necessária:',{exact:false}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Confirmar novos valores'}).isDisabled(),true);
 await page.getByLabel('Recebimento a conciliar').selectOption('vfe_reconcile');
 assert.equal(await page.getByLabel('Valor a reverter',{exact:false}).inputValue(),'1,00');
 await page.getByLabel('Valor a reverter',{exact:false}).fill('1,01');
 assert.equal(await page.getByRole('button',{name:'Confirmar reversão do recebimento'}).isDisabled(),true);
 await page.getByLabel('Valor a reverter',{exact:false}).fill('1,00');
 await page.getByRole('button',{name:'Confirmar reversão do recebimento'}).click();
 await page.getByText('Reversão registrada.',{exact:false}).waitFor();
 await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent?.trim()==='Confirmar novos valores'&&!b.disabled));
 assert.equal(await page.getByLabel('Taxa de serviço (%)').inputValue(),'0,00');
 await page.getByRole('button',{name:'Confirmar novos valores'}).click();
 await page.getByRole('button',{name:'Taxa de serviço e desconto geral',exact:true}).waitFor();
 assert.equal(reconcilePosts,2);assert.equal(reconcilePaid,1000);assert.equal(reconcileFee,0);
 assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
 console.log('P7: produção, entrega presumida, impressão manual, falha, reimpressão, pagamento idempotente e encerramento no navegador com API simulada: OK.');
 await context.close();
}finally{await browser.close();}
