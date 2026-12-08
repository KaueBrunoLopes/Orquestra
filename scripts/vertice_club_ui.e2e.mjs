// Clube de Benefícios (06/12/2026): /equipe, NFC e painel do restaurante com API simulada, nomes fictícios.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';

const shots=process.env.CLUB_SHOTS||'';
if(shots)mkdirSync(shots,{recursive:true});
const csrf='c'.repeat(64);
const later=(days)=>new Date(Date.now()+days*86400000).toISOString();
const rules={programName:'Clube Sabor Fictício',earnMode:'BOTH',pointsPerReal:1,visitPoints:10,validityMonths:12,rulesNote:''};
const rewards=[{id:'vcr_sobremesa01',name:'Sobremesa grátis',description:'Uma sobremesa do dia',pointsCost:100},{id:'vcr_prato000001',name:'Prato executivo',description:'',pointsCost:400}];
// Foto fictícia do "Destaque da casa", servida pelo próprio teste (nenhuma requisição externa).
const PHOTO='https://imagens.example/destaque-combo.svg';
const DRINK_OPTS=['Repetir a mesma bebida','Cerveja','Refrigerante','Água'];
const PHOTO_SVG='<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4a259"/><stop offset="1" stop-color="#bc4b51"/></linearGradient></defs><rect width="1200" height="675" fill="url(#g)"/><circle cx="600" cy="360" r="190" fill="#fde4c3"/><circle cx="600" cy="360" r="130" fill="#e07a5f"/><text x="600" y="610" font-family="sans-serif" font-size="44" fill="#fff" text-anchor="middle">Foto fictícia</text></svg>';
const browser=await chromium.launch({headless:true});
const noOverflow=async(page,label)=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,'sem rolagem horizontal: '+label);
try{
 // ---------- /equipe ----------
 for(const [width,height,scheme] of [[360,780,'light'],[1280,900,'dark']]){
  const context=await browser.newContext({viewport:{width,height},colorScheme:scheme});
  const page=await context.newPage(),calls=[];
  let member={id:'vcm_anateste01',name:'Ana Teste',phoneMasked:'••••4321',balance:125,expiringSoon:{points:20,date:later(12)},visitedToday:false,redeemedToday:false};
  await page.route('**/api/v1/**',async route=>{
   const req=route.request(),p=new URL(req.url()).pathname,m=req.method();
   const json=(status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(p.endsWith('/staff/me'))return json(200,{staffId:'vst_mgr',displayName:'Gerente Fictício',role:'MANAGER',expiresAt:new Date(Date.now()+3600000).toISOString(),csrfToken:csrf,
    permissions:[],modules:{menu:false,orders:false,kds:false,billing:false,manualPrint:false,loyalty:true}});
   if(p==='/api/v1/restaurant/vertice/staff'||p.endsWith('/vertice/staff/team'))return json(200,{staff:[],devices:[]});
   if(p.startsWith('/api/v1/vertice/staff/club')){
    const sub=p.slice('/api/v1/vertice/staff/club'.length);calls.push([m,sub]);
    if(m==='POST')assert.equal(req.headers()['x-csrf-token'],csrf);
    const body=m==='POST'?req.postDataJSON():null;
    if(sub==='')return json(200,{...rules,rulesVersion:1,rewards,canReverse:true,joinAvailable:true});
    if(sub==='/lookup')return body.phone.replace(/\D/g,'').endsWith('4321')?json(200,{member}):json(200,{member:null,phoneMasked:'••••0000'});
    if(sub==='/earn'){assert.match(body.operationId,/^[A-Za-z0-9_-]{16,64}$/);
     const pts=body.basis==='AMOUNT'?Math.floor(body.amountCents/100):10;member={...member,balance:member.balance+pts,visitedToday:member.visitedToday||body.basis==='VISIT'};return json(201,{points:pts,replayed:false,member});}
    if(sub==='/redeem-code'){assert.equal(body.rewardId,'vcr_sobremesa01');return json(200,{whatsappUrl:'https://wa.me/5511900004321?text=codigo',expiresAt:later(0.007),phoneMasked:'••••4321'});}
    if(sub==='/redeem'){if(body.code!=='123456')return json(409,{error:{code:'CLUB_CODE_INVALID',message:'Código incorreto. Confira a mensagem do WhatsApp.'}});
     member={...member,balance:member.balance-100,redeemedToday:true};return json(201,{rewardName:'Sobremesa grátis',pointsUsed:100,member});}
    if(/\/members\/vcm_anateste01\/history$/.test(sub))return json(200,{history:[
     {id:'vcl_2',kind:'REDEEM',label:'Resgate',points:100,delta:-100,occurredAt:new Date().toISOString(),rewardName:'Sobremesa grátis',amountCents:null,reference:null,actorName:'Gerente Fictício',reason:null,reversed:false,canReverse:true},
     {id:'vcl_1',kind:'EARN',label:'Pontos ganhos',points:80,delta:80,occurredAt:new Date().toISOString(),rewardName:null,amountCents:8000,reference:'C-12',actorName:'Garçom Fictício',reason:null,reversed:false,canReverse:true}]});
    if(sub==='/reverse'){assert.equal(body.entryId,'vcl_2');assert.ok(body.reason.length>=3);member={...member,balance:member.balance+100,redeemedToday:false};return json(201,{member});}
   }
   return json(404,{error:{code:'NOT_AVAILABLE'}});
  });
  await page.routeWebSocket(/\/api\/v1\/vertice\/stream$/,ws=>ws.close({code:1011}));
  await page.goto('http://127.0.0.1:4173/equipe');
  await page.getByRole('heading',{name:'Clube Sabor Fictício'}).waitFor();
  await page.getByLabel('WhatsApp do cliente').fill('(11) 90000-4321');
  await page.getByRole('button',{name:'Consultar'}).click();
  await page.getByText('Ana Teste').first().waitFor();
  await page.getByText('20 pontos vencem em').waitFor();
  await noOverflow(page,'equipe '+width);
  if(shots)await page.screenshot({path:`${shots}/equipe-clube-${scheme}-${width}.png`,fullPage:true});
  // Lançar pelo valor (58,90 → 58 pontos) e por visita.
  await page.getByLabel('Valor da compra (R$)').fill('58,90');
  await page.getByLabel('Comanda (opcional)').fill('C-12');
  await page.getByRole('button',{name:'Lançar pelo valor'}).click();
  await page.getByText('58 pontos lançados para Ana Teste. Saldo: 183 pontos.').waitFor();
  await page.getByRole('button',{name:'Lançar visita (+10 pontos)'}).click();
  await page.getByRole('button',{name:'Visita de hoje já lançada'}).waitFor();
  // Resgate: escolhe, gera o código (link wa.me) e confirma com o código informado.
  await page.getByLabel('Recompensa').selectOption('vcr_sobremesa01');
  await page.getByRole('button',{name:'Gerar código para o WhatsApp'}).click();
  const link=page.getByRole('link',{name:/Abrir WhatsApp e enviar o código/});
  assert.equal(await link.getAttribute('href'),'https://wa.me/5511900004321?text=codigo');
  await page.locator('.club-confirm').getByText('Fica com').waitFor();
  assert.match(await page.locator('.club-confirm').innerText(),/Ana Teste[\s\S]*Sobremesa grátis[\s\S]*100 pontos[\s\S]*93 pontos/);
  await page.getByLabel('Código informado pelo cliente').fill('999999');
  await page.getByRole('button',{name:'Confirmar resgate'}).click();
  await page.getByText('Código incorreto. Confira a mensagem do WhatsApp.').waitFor();
  await page.getByLabel('Código informado pelo cliente').fill('123456');
  await page.getByRole('button',{name:'Confirmar resgate'}).click();
  await page.getByText('Resgate confirmado: Sobremesa grátis. Saldo de Ana Teste: 93 pontos.').waitFor();
  await page.getByText('Este cliente já trocou uma recompensa hoje.').waitFor();
  if(shots)await page.screenshot({path:`${shots}/equipe-clube-resgate-${scheme}-${width}.png`,fullPage:true});
  // Gerência desfaz com motivo.
  await page.getByRole('button',{name:'Ver histórico'}).click();
  await page.locator('.club-history li').first().getByRole('button',{name:'Desfazer'}).click();
  await page.getByLabel('Motivo').fill('Cliente desistiu');
  await page.getByRole('button',{name:'Desfazer lançamento'}).click();
  await page.getByText('Lançamento desfeito.').waitFor();
  // Número novo: oferece cadastro com aceite do regulamento.
  await page.getByLabel('WhatsApp do cliente').fill('(11) 90000-0000');
  await page.getByRole('button',{name:'Consultar'}).click();
  await page.getByText('ainda não está no Clube').waitFor();
  assert.ok(await page.getByRole('button',{name:'Cadastrar no Clube'}).isDisabled());
  await noOverflow(page,'equipe cadastro '+width);
  for(const b of await page.locator('.club-staff').getByRole('button').all())assert.ok((await b.boundingBox()).height>=40,'alvo de toque no Clube');
  assert.deepEqual(calls.filter(([m])=>m==='POST').map(([,s])=>s),['/lookup','/earn','/earn','/redeem-code','/redeem','/redeem','/reverse','/lookup']);
  await context.close();
 }

 // Cozinha não vê o Clube; Clube desligado não chama a rota.
 {
  const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage(),paths=[];
  await page.route('**/api/v1/**',async route=>{
   const p=new URL(route.request().url()).pathname;paths.push(p);
   const json=(status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(p.endsWith('/staff/me'))return json(200,{staffId:'vst_k',displayName:'Cozinha Fictícia',role:'KITCHEN',expiresAt:new Date(Date.now()+3600000).toISOString(),csrfToken:csrf,permissions:[],modules:{menu:false,orders:false,kds:false,billing:false,manualPrint:false,loyalty:true}});
   return json(404,{error:{code:'NOT_AVAILABLE'}});
  });
  await page.routeWebSocket(/\/api\/v1\/vertice\/stream$/,ws=>ws.close({code:1011}));
  await page.goto('http://127.0.0.1:4173/equipe');
  await page.getByRole('heading',{name:'Olá, Cozinha Fictícia'}).waitFor();
  await page.getByText('Nenhuma tarefa para o seu perfil no momento.').waitFor();
  assert.ok(!paths.some(p=>p.includes('/club')),JSON.stringify(paths));
  await context.close();
 }

 // ---------- NFC ----------
 for(const [width,scheme] of [[320,'light'],[390,'dark']]){
  const context=await browser.newContext({viewport:{width,height:820},colorScheme:scheme}),page=await context.newPage(),sent=[];
  const primary=width===320?'#0f4c81':'#f8c64d',accent=width===320?'#e6f0ff':'#ffede0';
  await page.route('**/api/v1/**',async route=>{
   const req=route.request(),p=new URL(req.url()).pathname,m=req.method();
   const json=(status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(p==='/api/v1/public/tags/tag_demo')return json(200,{restaurant:'Restaurante Fictício',logoUrl:null,coverUrl:null,menuUrl:null,table:'07',primaryColor:primary,accentColor:accent,welcomeMessage:'Bem-vindo',welcomeSubtitle:'',buttonOrder:['MENU','WAITER','QUICK','BILL'],clubName:'Clube Sabor Fictício',
    guestInfo:{wifi:null,hours:null,accessibility:null,notice:null,social:{},highlight:{title:'Experimente nosso combo especial',subtitle:'Burger + fritas + bebida',photoUrl:PHOTO}},
    quickItems:[{id:'qi_drink',label:'Pedir mais uma bebida',featured:true,options:DRINK_OPTS},{id:'qi_water',label:'Água'}]});
   if(p.endsWith('/quick-requests')&&m==='GET')return json(200,{requests:[],pendingItems:sent.filter(b=>b.itemId).map(b=>b.option?`${b.itemId}.o${DRINK_OPTS.indexOf(b.option)+1}`:b.itemId)});
   if(p.endsWith('/quick-requests')&&m==='POST'){const b=req.postDataJSON();sent.push(b);return json(201,{ok:true});}
   if(p.endsWith('/open'))return json(200,{ok:true});
   if(p.endsWith('/requests'))return json(200,{requests:[],tablePending:{WAITER:false,BILL:false}});
   if(p.endsWith('/club')&&m==='GET')return json(200,{...rules,rulesVersion:1,rewards,joinAvailable:true});
   if(p.endsWith('/club/balance')){const b=req.postDataJSON();sent.push(b);
    if(b.phone.replace(/\D/g,'').endsWith('7777'))return json(200,{member:true,balance:500,expiringSoon:{points:0,date:null},redeemedToday:true,history:[]});
    if(b.phone.replace(/\D/g,'').endsWith('4321'))return json(200,{member:true,balance:125,expiringSoon:{points:20,date:later(12)},redeemedToday:false,
     history:[{kind:'EARN',label:'Pontos ganhos',delta:80,occurredAt:new Date().toISOString(),rewardName:null,expiresAt:later(365)}]});
    return json(200,{member:false,joinAvailable:true});}
   if(p.endsWith('/club/join')){const b=req.postDataJSON();assert.equal(b.acceptTerms,true);return json(201,{member:true,balance:0,expiringSoon:{points:0,date:null},redeemedToday:false,history:[]});}
   return json(404,{error:{code:'NOT_AVAILABLE'}});
  });
  await page.route('https://imagens.example/**',route=>route.fulfill({status:200,contentType:'image/svg+xml',body:PHOTO_SVG}));
  await page.goto('http://127.0.0.1:4173/t/tag_demo');
  // Destaque da casa acima dos botões; bebida como botão próprio; Clube como cartão da lista (pedido de 06/12/2026).
  const highlight=page.locator('.client-highlight');
  await highlight.getByRole('heading',{name:'Experimente nosso combo especial'}).waitFor();
  assert.match(await highlight.innerText(),/DESTAQUE DA CASA[\s\S]*Burger \+ fritas \+ bebida/);
  // Foto do destaque (link HTTPS), no alto do cartão e carregada.
  const photo=highlight.locator('img.client-highlight-photo');
  await photo.waitFor();
  await page.waitForFunction(()=>{const i=document.querySelector('.client-highlight-photo');return i&&i.complete&&i.naturalWidth>0;});
  assert.equal(await photo.getAttribute('src'),PHOTO);
  const pb=await photo.boundingBox(),kb=await highlight.locator('.client-highlight-kicker').boundingBox();
  assert.ok(pb.y+pb.height<=kb.y&&pb.width>200,'foto acima do texto, na largura do cartão');
  const tiles=await page.locator('.client-experience-actions > .client-action').allInnerTexts();
  assert.deepEqual(tiles.map(t=>t.split('\n')[0]),['Chamar Garçom','Pedir mais uma bebida','Solicitações rápidas','Pedir a Conta','Clube Sabor Fictício']);
  const box=await highlight.boundingBox(),first=await page.locator('.client-experience-actions > .client-action').first().boundingBox();
  assert.ok(box.y+box.height<=first.y,'destaque acima dos botões');
  if(shots){await page.waitForTimeout(900);}
  if(shots)await page.screenshot({path:`${shots}/nfc-destaque-${scheme}-${width}.png`,fullPage:true});
  // Ao tocar, abre as opções; a escolhida vai para a equipe (pedido de 06/12/2026).
  await page.getByRole('button',{name:/Pedir mais uma bebida/}).click();
  const drinkSheet=page.getByRole('dialog',{name:'Pedir mais uma bebida'});
  await drinkSheet.getByText('ESCOLHA UMA OPÇÃO').waitFor();
  assert.deepEqual((await drinkSheet.locator('.client-quick-item strong').allInnerTexts()),DRINK_OPTS);
  if(shots)await page.screenshot({path:`${shots}/nfc-bebida-opcoes-${scheme}-${width}.png`});
  await drinkSheet.getByRole('button',{name:/^Cerveja/}).click();
  // Com quantidade (07/12/2026), a opção já pedida continua tocável para pedir mais.
  await drinkSheet.getByRole('button',{name:/^Cerveja — já pedido 1/}).waitFor();
  assert.deepEqual(sent.filter(b=>b.itemId),[{itemId:'qi_drink',option:'Cerveja'}]);
  assert.equal(await drinkSheet.getByRole('button',{name:/^Refrigerante — pedir 1/}).isEnabled(),true,'outras opções continuam livres');
  if(shots)await page.screenshot({path:`${shots}/nfc-bebida-enviada-${scheme}-${width}.png`});
  await drinkSheet.getByRole('button',{name:'Fechar pedir mais uma bebida'}).click();
  await page.getByRole('button',{name:/Pedir mais uma bebida.*Solicitação enviada/}).waitFor();
  await page.getByRole('button',{name:/Clube Sabor Fictício/}).click();
  const sheet=page.getByRole('dialog',{name:'Clube Sabor Fictício'});
  await sheet.getByText('Ganhe 1 ponto a cada R$ 1,00 gasto ou 10 pontos por visita').waitFor();
  assert.equal(await sheet.locator('.club-sheet-balance').count(),0);
  assert.equal(await sheet.locator('[data-reward-state="unknown"]').count(),2);
  await sheet.getByLabel('Seu WhatsApp').fill('11 90000-4321');
  await sheet.getByRole('button',{name:'Ver pontos'}).click();
  await sheet.locator('.club-sheet-balance').getByText('125 pontos').waitFor();
  await sheet.getByText('Você já pode trocar: peça à equipe.').waitFor();
  await sheet.getByText('Faltam 275 pontos.').waitFor();
  await sheet.getByText('20 pontos vencem em').waitFor();
  assert.equal(await sheet.locator('.club-sheet-next h3').innerText(),'Prato executivo');
  assert.equal(await sheet.locator('.club-sheet-next [role=progressbar]').getAttribute('aria-valuenow'),'31');
  assert.equal(await sheet.locator('[data-reward-state="available"]').count(),1);
  assert.equal(await sheet.locator('[data-reward-state="locked"]').count(),1);
  assert.equal(await sheet.locator('.club-sheet-latest b').innerText(),'+80 pontos');
  const colors=await sheet.locator('.club-sheet-balance').evaluate(el=>({background:getComputedStyle(el).backgroundColor,foreground:getComputedStyle(el.querySelector('strong')).color}));
  assert.equal(colors.background,width===320?'rgb(15, 76, 129)':'rgb(248, 198, 77)');
  assert.equal(colors.foreground,width===320?'rgb(255, 255, 255)':'rgb(0, 0, 0)');
  assert.ok(await sheet.locator('.client-guest-body').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'sem overflow interno');
  // Sem nome nem telefone na tela de saldo; nada guardado no aparelho.
  assert.equal(await sheet.getByText('Ana').count(),0);
  assert.equal(await page.evaluate(()=>JSON.stringify(localStorage)+JSON.stringify(sessionStorage)).then(s=>s.includes('4321')),false);
  await noOverflow(page,'nfc '+width);
  if(shots)await page.screenshot({path:`${shots}/nfc-clube-saldo-${scheme}-${width}.png`,fullPage:true});
  await sheet.getByLabel('Seu WhatsApp').fill('11 90000-7777');
  await sheet.getByRole('button',{name:'Ver pontos'}).click();
  await sheet.locator('.club-sheet-balance').getByText('500 pontos').waitFor();
  await sheet.getByText('Você já trocou uma recompensa hoje. Volte amanhã para a próxima.').waitFor();
  assert.equal(await sheet.locator('[data-reward-state="available"]').count(),0);
  assert.equal(await sheet.locator('[data-reward-state="tomorrow"]').count(),2);
  assert.equal(await sheet.locator('.club-sheet-next [role=progressbar]').count(),0);
  await sheet.getByLabel('Seu WhatsApp').fill('11 90000-0000');
  await sheet.getByRole('button',{name:'Ver pontos'}).click();
  await sheet.getByText('Esse número ainda não está no Clube').waitFor();
  await sheet.getByLabel('Seu nome').fill('Bruno Exemplo');
  assert.ok(await sheet.getByRole('button',{name:'Entrar no Clube'}).isDisabled());
  await sheet.getByRole('button',{name:'regulamento'}).click();
  await sheet.getByText('Limite de uma recompensa por dia.',{exact:false}).waitFor();
  await sheet.locator('.club-sheet-check input').check();
  await sheet.getByRole('button',{name:'Entrar no Clube'}).click();
  await sheet.locator('.club-sheet-balance').getByText('0 pontos').waitFor();
  assert.equal(await sheet.locator('.club-sheet-next h3').innerText(),'Sobremesa grátis');
  assert.equal(await sheet.locator('.club-sheet-next [role=progressbar]').getAttribute('aria-valuenow'),'0');
  assert.equal(await sheet.locator('[data-reward-state="locked"]').count(),2);
  if(shots)await page.screenshot({path:`${shots}/nfc-clube-cadastro-${scheme}-${width}.png`,fullPage:true});
  await page.keyboard.press('Escape');
  await sheet.waitFor({state:'detached'});
  assert.equal(sent.filter(b=>b.phone).length,3);
  await context.close();
 }

 // ---------- NFC: cliente já identificado (pedido do Kaue, 06/12/2026) ----------
 {
  const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage(),sent=[];
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/,route=>route.abort());
  await page.route('**/api/v1/**',async route=>{
   const req=route.request(),p=new URL(req.url()).pathname,m=req.method();
   const json=(status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(p==='/api/v1/public/tags/tag_demo')return json(200,{restaurant:'Restaurante Fictício',logoUrl:null,coverUrl:null,menuUrl:null,table:'07',primaryColor:'#0f4c81',accentColor:'#e6f0ff',welcomeMessage:'Bem-vindo',welcomeSubtitle:'',buttonOrder:['MENU','WAITER','QUICK','BILL'],clubName:'Clube Sabor Fictício',
    guestInfo:{wifi:null,hours:null,accessibility:null,notice:null,social:{}},quickItems:[]});
   if(p.endsWith('/quick-requests'))return json(200,{requests:[],pendingItems:[]});
   if(p.endsWith('/open'))return json(200,{ok:true});
   if(p.endsWith('/requests'))return json(200,{requests:[],tablePending:{WAITER:false,BILL:false}});
   if(p.endsWith('/club')&&m==='GET')return json(200,{...rules,rulesVersion:1,rewards,joinAvailable:true,prefill:{name:'Carla Exemplo',phone:'+5511900001111'}});
   if(p.endsWith('/club/balance')){sent.push(['balance',req.postDataJSON()]);return json(200,{member:false,joinAvailable:true});}
   if(p.endsWith('/club/join')){sent.push(['join',req.postDataJSON()]);return json(201,{member:true,balance:0,expiringSoon:{points:0,date:null},redeemedToday:false,history:[]});}
   return json(404,{error:{code:'NOT_AVAILABLE'}});
  });
  await page.goto('http://127.0.0.1:4173/t/tag_demo');
  await page.getByRole('button',{name:/Clube Sabor Fictício/}).click();
  const sheet=page.getByRole('dialog',{name:'Clube Sabor Fictício'});
  // Abre já consultado: WhatsApp e nome preenchidos, mas entrar ainda pede o aceite e o toque.
  await sheet.getByText('Esse número ainda não está no Clube').waitFor();
  assert.equal(await sheet.getByLabel('Seu WhatsApp').inputValue(),'(11) 90000-1111');
  assert.equal(await sheet.getByLabel('Seu nome').inputValue(),'Carla Exemplo');
  assert.deepEqual(sent,[['balance',{phone:'(11) 90000-1111'}]],'só consultou, não cadastrou');
  assert.ok(await sheet.getByRole('button',{name:'Entrar no Clube'}).isDisabled(),'sem aceite, não entra');
  if(shots){await page.waitForTimeout(600);await page.screenshot({path:`${shots}/nfc-clube-preenchido-390.png`});}
  await sheet.locator('.club-sheet-check input').check();
  await sheet.getByRole('button',{name:'Entrar no Clube'}).click();
  await sheet.locator('.club-sheet-balance').getByText('0 pontos').waitFor();
  assert.deepEqual(sent[1],['join',{name:'Carla Exemplo',phone:'(11) 90000-1111',acceptTerms:true}]);
  await context.close();
 }
 // ---------- /restaurante ----------
 {
  const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage(),puts=[];
  let rewardList=rewards.map(r=>({...r,active:true,revision:1})),revision=1;
  await page.route('**/api/v1/**',async route=>{
   const req=route.request(),p=new URL(req.url()).pathname,m=req.method();
   const json=(status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(p.endsWith('/restaurant/dashboard'))return json(200,{restaurant:'Restaurante Fictício',primaryColor:'#0f4c81',accentColor:'#e6f0ff',tables:[],pendingRequests:[],serverTime:new Date().toISOString(),snapshotVersion:1,expiresAt:later(1)});
   if(p.endsWith('/restaurant/settings'))return json(200,{soundEnabled:false,soundId:'soft',sounds:['soft'],tableViewMode:'AUTO'});
   if(p.endsWith('/restaurant/vertice/modules'))return json(200,{modules:{menu:false,staff:true,orders:false,loyalty:true}});
   if(p==='/api/v1/restaurant/club')return json(200,{settings:{...rules,active:true},configured:true,revision,rulesVersion:1,staffEnabled:true,joinAvailable:false,keyConfigured:true,
    rewards:rewardList,stats:{members:2,pointsInCirculation:340,pointsEarned30d:520,redemptions30d:3},csrfToken:csrf});
   if(p.endsWith('/restaurant/club/members'))return json(200,{members:[{id:'vcm_anateste01',name:'Ana Teste',phoneMasked:'••••4321',balance:125,joinedAt:new Date().toISOString(),lastActivityAt:new Date().toISOString(),joinedVia:'STAFF'}],page:0,hasMore:false});
   if(p.endsWith('/restaurant/club/settings')){assert.equal(req.headers()['x-csrf-token'],csrf);const b=req.postDataJSON();puts.push(b);revision++;
    return json(200,{settings:{programName:b.programName,earnMode:b.earnMode,pointsPerReal:b.pointsPerReal,visitPoints:b.visitPoints,validityMonths:b.validityMonths,rulesNote:b.rulesNote,active:b.active},revision,rulesVersion:2,configured:true});}
   if(p.endsWith('/restaurant/club/rewards')&&m==='POST'){const b=req.postDataJSON();rewardList=[...rewardList,{id:'vcr_cafe0000001',...b,revision:1}];return json(201,{id:'vcr_cafe0000001'});}
   if(p.endsWith('/restaurant/club/members/vcm_anateste01'))return json(200,{history:[]});
   if(p.endsWith('/restaurant/history'))return json(200,{requests:[]});
   const emptyContent={wifi:{enabled:false,ssid:'',note:''},hours:{enabled:false,text:''},accessibility:{enabled:false,text:''},notice:{enabled:false,text:''},
    social:{instagram:{enabled:false,url:''},facebook:{enabled:false,url:''},tiktok:{enabled:false,url:''},whatsapp:{enabled:false,url:''},website:{enabled:false,url:''}}};
   if(p.endsWith('/restaurant/guest-content')&&m==='GET')return json(200,{content:emptyContent,version:3});
   if(p.endsWith('/restaurant/guest-content')&&m==='PUT'){const b=req.postDataJSON();puts.push(b);return json(200,{content:b.content,version:4});}
   if(p.endsWith('/restaurant/quick-catalog')&&m==='GET')return json(200,{items:[{id:'qi_water',label:'Água',enabled:true}],version:1});
   if(p.endsWith('/restaurant/quick-catalog')&&m==='PUT'){const b=req.postDataJSON();puts.push(b);return json(200,{items:b.items,version:2});}
   return json(404,{error:{code:'NOT_AVAILABLE'}});
  });
  await page.routeWebSocket('**/api/v1/restaurant/stream',socket=>socket.onMessage(message=>{if(message==='ping')socket.send('pong');}));
  await page.route('https://imagens.example/**',route=>route.fulfill({status:200,contentType:'image/svg+xml',body:PHOTO_SVG}));
  await page.goto('http://127.0.0.1:4173/restaurante');
  await page.getByRole('button',{name:'Clube de Benefícios'}).click();
  await page.getByRole('heading',{name:'Clube de Benefícios',level:2}).waitFor();
  await page.getByText('cadastro de novos clientes ainda não foi liberado').waitFor();
  assert.match(await page.locator('.club-stats').innerText(),/2[\s\S]*340[\s\S]*520[\s\S]*3/);
  await page.getByText('Ana Teste').waitFor();
  if(shots)await page.screenshot({path:`${shots}/restaurante-clube-1440.png`,fullPage:true});
  await page.getByLabel('Pontos por R$ 1,00').fill('2');
  await page.getByRole('button',{name:'Salvar regras'}).click();
  await page.getByText('Regras salvas. O Clube está ligado.').waitFor();
  assert.equal(puts[0].pointsPerReal,2);assert.equal(puts[0].revision,1);
  await page.getByLabel('Nome',{exact:true}).fill('Café expresso');
  await page.getByLabel('Pontos necessários').fill('50');
  await page.getByRole('button',{name:'Criar recompensa'}).click();
  await page.getByText('Recompensa criada.').waitFor();
  await page.locator('.club-list').getByText('Café expresso').waitFor();
  await page.getByRole('button',{name:'Apagar'}).click();
  await page.getByText('Não dá para desfazer.',{exact:false}).waitFor();
  await page.setViewportSize({width:390,height:844});
  await noOverflow(page,'restaurante 390');
  if(shots)await page.screenshot({path:`${shots}/restaurante-clube-390.png`,fullPage:true});
  await page.setViewportSize({width:1440,height:1000});
  // Destaque da casa (conteúdo antigo sem o campo abre desligado) e modelo "Pedir mais uma bebida" como botão próprio.
  await page.getByRole('button',{name:'Informações aos clientes'}).click();
  await page.getByRole('heading',{name:'Destaque da casa'}).waitFor();
  await page.getByLabel('Mostrar o destaque').check();
  await page.getByLabel('Título',{exact:true}).fill('Experimente nosso combo especial');
  await page.getByLabel('Subtítulo (opcional)').fill('Burger + fritas + bebida');
  await page.getByLabel('Link da foto (opcional)').fill(PHOTO);
  await page.getByRole('img',{name:'Prévia da foto do destaque'}).waitFor();
  if(shots)await page.screenshot({path:`${shots}/restaurante-destaque-1440.png`});
  await page.getByRole('button',{name:'Salvar informações'}).click();
  await page.waitForFunction(()=>document.body.innerText.includes('Informações salvas'));
  assert.deepEqual(puts.at(-1).content.highlight,{enabled:true,title:'Experimente nosso combo especial',subtitle:'Burger + fritas + bebida',photoUrl:PHOTO});
  await page.getByRole('button',{name:'Solicitações rápidas'}).click();
  await page.getByRole('button',{name:/Adicionar modelo “Pedir mais uma bebida”/}).click();
  const optionsBox=page.getByLabel(/Opções que o cliente escolhe/);
  assert.equal(await optionsBox.inputValue(),'Repetir a mesma bebida\nRefrigerante\nCerveja\nÁgua\nSuco');
  await optionsBox.fill('Cerveja\nRefrigerante\n\n Água \n');
  if(shots)await page.screenshot({path:`${shots}/restaurante-bebida-opcoes-1440.png`});
  await page.getByRole('button',{name:'Salvar catálogo'}).click();
  await page.waitForFunction(()=>document.body.innerText.includes('Catálogo salvo'));
  const drink=puts.at(-1).items.find(i=>i.label==='Pedir mais uma bebida');
  assert.equal(drink.enabled,true);assert.equal(drink.featured,true);
  assert.deepEqual(drink.options,['Cerveja','Refrigerante','Água'],'linhas vazias e espaços saem');
  if(shots)await page.screenshot({path:`${shots}/restaurante-bebida-1440.png`});
  await context.close();
 }
 console.log('Clube de Benefícios: navegador OK');
}finally{await browser.close();}
