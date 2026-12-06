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
  await page.route('**/api/v1/**',async route=>{
   const req=route.request(),p=new URL(req.url()).pathname,m=req.method();
   const json=(status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(p==='/api/v1/public/tags/tag_demo')return json(200,{restaurant:'Restaurante Fictício',logoUrl:null,coverUrl:null,menuUrl:null,table:'07',primaryColor:'#0f4c81',accentColor:'#e6f0ff',welcomeMessage:'Bem-vindo',welcomeSubtitle:'',buttonOrder:['WAITER','BILL'],clubName:'Clube Sabor Fictício'});
   if(p.endsWith('/open'))return json(200,{ok:true});
   if(p.endsWith('/requests'))return json(200,{requests:[],tablePending:{WAITER:false,BILL:false}});
   if(p.endsWith('/club')&&m==='GET')return json(200,{...rules,rulesVersion:1,rewards,joinAvailable:true});
   if(p.endsWith('/club/balance')){const b=req.postDataJSON();sent.push(b);
    if(b.phone.replace(/\D/g,'').endsWith('4321'))return json(200,{member:true,balance:125,expiringSoon:{points:20,date:later(12)},redeemedToday:false,
     history:[{kind:'EARN',label:'Pontos ganhos',delta:80,occurredAt:new Date().toISOString(),rewardName:null,expiresAt:later(365)}]});
    return json(200,{member:false,joinAvailable:true});}
   if(p.endsWith('/club/join')){const b=req.postDataJSON();assert.equal(b.acceptTerms,true);return json(201,{member:true,balance:0,expiringSoon:{points:0,date:null},redeemedToday:false,history:[]});}
   return json(404,{error:{code:'NOT_AVAILABLE'}});
  });
  await page.goto('http://127.0.0.1:4173/t/tag_demo');
  await page.getByRole('button',{name:/Clube Sabor Fictício: ver meus pontos/}).click();
  const sheet=page.getByRole('dialog',{name:'Clube Sabor Fictício'});
  await sheet.getByText('Ganhe 1 ponto a cada R$ 1,00 gasto ou 10 pontos por visita').waitFor();
  await sheet.getByLabel('Seu WhatsApp').fill('11 90000-4321');
  await sheet.getByRole('button',{name:'Ver pontos'}).click();
  await sheet.locator('.club-sheet-balance').getByText('125 pontos').waitFor();
  await sheet.getByText('Você já pode trocar: peça à equipe.').waitFor();
  await sheet.getByText('Faltam 275 pontos.').waitFor();
  await sheet.getByText('20 pontos vencem em').waitFor();
  // Sem nome nem telefone na tela de saldo; nada guardado no aparelho.
  assert.equal(await sheet.getByText('Ana').count(),0);
  assert.equal(await page.evaluate(()=>JSON.stringify(localStorage)+JSON.stringify(sessionStorage)).then(s=>s.includes('4321')),false);
  await noOverflow(page,'nfc '+width);
  if(shots)await page.screenshot({path:`${shots}/nfc-clube-saldo-${scheme}-${width}.png`,fullPage:true});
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
  if(shots)await page.screenshot({path:`${shots}/nfc-clube-cadastro-${scheme}-${width}.png`,fullPage:true});
  await page.keyboard.press('Escape');
  await sheet.waitFor({state:'detached'});
  assert.equal(sent.length,2);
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
   return json(404,{error:{code:'NOT_AVAILABLE'}});
  });
  await page.routeWebSocket('**/api/v1/restaurant/stream',socket=>socket.onMessage(message=>{if(message==='ping')socket.send('pong');}));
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
  await context.close();
 }
 console.log('Clube de Benefícios: navegador OK');
}finally{await browser.close();}
