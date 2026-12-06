// Painel individual da equipe: mesas e chamados, só ferramentas ativas e permitidas, tema Blue Gray (API simulada).
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';

const shots=process.env.STAFF_FLOOR_SHOTS||'';
if(shots)mkdirSync(shots,{recursive:true});
const csrf='a'.repeat(64);
const iso=(minutesAgo)=>new Date(Date.now()-minutesAgo*60000).toISOString();
const floor={serverTime:new Date().toISOString(),
 tables:[
  {id:'tbl_1',label:'01',status:'ACTIVE',occupied:true,openedAt:iso(42),waiterPending:1,billPending:0,quickPending:0},
  {id:'tbl_2',label:'02',status:'ACTIVE',occupied:true,openedAt:iso(80),waiterPending:0,billPending:1,quickPending:0},
  {id:'tbl_3',label:'03',status:'ACTIVE',occupied:true,openedAt:iso(15),waiterPending:0,billPending:0,quickPending:1},
  {id:'tbl_4',label:'04',status:'ACTIVE',occupied:true,openedAt:iso(5),waiterPending:0,billPending:0,quickPending:0},
  {id:'tbl_5',label:'05',status:'ACTIVE',occupied:false,openedAt:null,waiterPending:0,billPending:0,quickPending:0},
  {id:'tbl_6',label:'06',status:'BLOCKED',occupied:false,openedAt:null,waiterPending:0,billPending:0,quickPending:0}
 ],
 requests:[
  {id:'req_b',type:'BILL',itemLabel:null,createdAt:iso(3),tableId:'tbl_2',tableLabel:'02'},
  {id:'req_w',type:'WAITER',itemLabel:null,createdAt:iso(7),tableId:'tbl_1',tableLabel:'01'},
  {id:'qreq_1',type:'QUICK',itemLabel:'Água',createdAt:iso(1),tableId:'tbl_3',tableLabel:'03',sector:'BAR',slaMinutes:3,urgent:true}
 ]};
const browser=await chromium.launch({headless:true});
try{
 for(const [width,height] of [[320,700],[390,844],[1280,900]]){
  const context=await browser.newContext({viewport:{width,height},colorScheme:'light'});
  const page=await context.newPage(),paths=[];
  let floorCalls=0,role='WAITER';const attends=[],hidden=[],taken=[];
  await page.route('**/api/v1/**',async route=>{
   const req=route.request(),p=new URL(req.url()).pathname;paths.push([req.method(),p]);
   const json=(status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(p.endsWith('/staff/me'))return json(200,{staffId:'vst_test',displayName:'Garçom Fictício',role,expiresAt:new Date(Date.now()+3600000).toISOString(),managerMfaVerified:false,csrfToken:csrf,
    permissions:role==='WAITER'?['VIEW_TABLES','CREATE_ORDER','APPROVE_NFC','CANCEL_PREPARATION','VIEW_BILL']:['VIEW_KDS','UPDATE_KDS','PRINT_ORDER'],
    modules:{menu:true,orders:false,kds:false,billing:false,manualPrint:false}});
   if(p.endsWith('/staff/floor')){floorCalls++;assert.equal(req.method(),'GET');return role==='WAITER'?json(200,{...floor,requests:floor.requests.filter(r=>!hidden.includes(r.id))}):json(403,{error:{code:'STAFF_PERMISSION_DENIED'}});}
   const call=p.match(/\/vertice\/calls\/([^/]+)\/attend$/);
   if(call){assert.equal(req.method(),'POST');assert.equal(req.headers()['x-csrf-token'],csrf);attends.push(call[1]);
    hidden.push(call[1]);
    if(taken.includes(call[1]))return json(409,{error:{code:'REQUEST_STATE_CONFLICT'}});
    return json(200,{status:'ATTENDED',tableReleased:false});}
   // Módulos desligados: as demais telas respondem 404 como no Worker.
   return json(404,{error:{code:'VERTICE_ORDERS_NOT_AVAILABLE'}});
  });
  await page.routeWebSocket(/\/api\/v1\/vertice\/stream$/,ws=>ws.close({code:1011}));
  await page.goto('http://127.0.0.1:4173/equipe');
  await page.getByRole('heading',{name:'Olá, Garçom Fictício'}).waitFor();
  await page.getByRole('heading',{name:'Mesas e chamados'}).waitFor();
  // Chamados inteligentes (E5): atrasado primeiro (garçom há 7 min, prazo 5), depois urgente, depois conta.
  const calls=await page.locator('.staff-call').allInnerTexts();
  assert.equal(calls.length,3);
  assert.match(calls[0],/Chamou o garçom[\s\S]*Mesa 01[\s\S]*Salão[\s\S]*Atrasado [12] min/);
  assert.match(calls[1],/Pedido rápido: Água[\s\S]*Mesa 03[\s\S]*Bar[\s\S]*Urgente[\s\S]*Prazo 3 min/);
  assert.match(calls[2],/Pediu a conta[\s\S]*Mesa 02[\s\S]*Caixa/);
  assert.equal(await page.locator('.staff-kpi.late strong').innerText(),'1');
  // Filtro por setor: só o Bar, guardado no aparelho; "Todos" volta à fila inteira.
  await page.getByRole('button',{name:'Bar 1'}).click();
  await page.waitForFunction(()=>document.querySelectorAll('.staff-call').length===1);
  assert.match(await page.locator('.staff-call').innerText(),/Pedido rápido: Água/);
  assert.equal(await page.evaluate(()=>localStorage.getItem('orquestra.equipe.setor')),'BAR');
  await page.getByRole('button',{name:'Cozinha 0'}).click();
  await page.getByText('Nenhum chamado para Cozinha.').waitFor();
  await page.getByRole('button',{name:'Todos 3'}).click();
  await page.waitForFunction(()=>document.querySelectorAll('.staff-call').length===3);
  assert.equal(await page.evaluate(()=>localStorage.getItem('orquestra.equipe.setor')),null);
  assert.equal(await page.locator('.staff-table').count(),6);
  assert.equal(await page.locator('.staff-table.blocked').getByText('Bloqueada').count(),1);
  assert.equal(await page.locator('.staff-kpi.free strong').innerText(),'1');
  assert.equal(await page.locator('.staff-kpi.occupied strong').innerText(),'4');
  // Pedido do proprietário (05/12/2026): nada de ferramentas desligadas nem avisos sobre elas; nenhuma chamada a módulos desligados.
  assert.equal(await page.getByText('desligad',{exact:false}).count(),0);
  assert.equal(await page.getByText('Autenticação reforçada').count(),0);
  assert.ok(paths.every(([,p])=>/\/vertice\/staff\/(me|floor)$|\/vertice\/stream$/.test(p)),JSON.stringify(paths));
  // Blue Gray aplicado, sem rolagem horizontal, alvos de toque e modo escuro sem armazenamento local.
  const root=page.locator('.staff-app');
  assert.equal(await root.getAttribute('data-staff-design'),'blue-gray');
  assert.equal(await root.getAttribute('data-staff-theme'),'light');
  assert.equal(await root.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(247, 248, 250)');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,`sem rolagem horizontal em ${width}px`);
  for(const b of await page.getByRole('button').all())assert.ok((await b.boundingBox()).height>=40,'alvo de toque');
  if(shots)await page.screenshot({path:`${shots}/equipe-garcom-claro-${width}.png`,fullPage:true});
  // Conta não tem botão; garçom e pedido rápido podem ser marcados como atendidos.
  assert.equal(await page.locator('.staff-call.bill').getByRole('button').count(),0);
  await page.locator('.staff-call.bill').getByText('Concluir a conta no painel do restaurante.').waitFor();
  await page.getByRole('button',{name:'Marcar como atendido: mesa 01, chamou o garçom'}).click();
  await page.getByText('Mesa 01: chamado marcado como atendido.').waitFor();
  await page.waitForFunction(()=>document.querySelectorAll('.staff-call').length===2);
  assert.deepEqual(attends,['req_w']);
  taken.push('qreq_1');
  // Outro aparelho já atendeu: aviso claro e lista atualizada.
  await page.getByRole('button',{name:'Marcar como atendido: mesa 03, pedido rápido: água'}).click();
  await page.getByText('Este chamado já foi atendido ou a mesa foi liberada.').waitFor();
  await page.waitForFunction(()=>document.querySelectorAll('.staff-call').length===1);
  assert.deepEqual(attends,['req_w','qreq_1']);
  hidden.length=0;taken.length=0;attends.length=0;
  await page.getByRole('button',{name:'Atualizar mesas'}).click();
  await page.waitForFunction(()=>document.querySelectorAll('.staff-call').length===3);
  await page.getByRole('button',{name:'Modo escuro'}).click();
  assert.equal(await root.getAttribute('data-staff-theme'),'dark');
  assert.equal(await root.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(19, 26, 37)');
  if(shots){await page.mouse.move(0,height-1);await page.waitForTimeout(400);await page.screenshot({path:`${shots}/equipe-garcom-escuro-${width}.png`,fullPage:true});}
  await page.getByRole('button',{name:'Modo claro'}).click();
  assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  assert.ok(floorCalls>=1);
  assert(paths.every(([,p])=>p.startsWith('/api/v1/vertice/')));
  // Cozinha sem permissão de mesas e KDS desligado: turno iniciado, sem listar ferramentas indisponíveis.
  role='KITCHEN';
  await page.reload();
  await page.getByRole('heading',{name:'Olá, Garçom Fictício'}).waitFor();
  await page.getByText('Nenhuma tarefa para o seu perfil no momento.').waitFor();
  assert.equal(await page.getByText('desligad',{exact:false}).count(),0);
  assert.equal(await page.getByRole('heading',{name:'Mesas e chamados'}).count(),0);
  await context.close();
 }
 // Telas de pareamento e login também no Blue Gray (tema escuro do sistema respeitado).
 const context=await browser.newContext({viewport:{width:390,height:844},colorScheme:'dark'});
 const page=await context.newPage();
 await page.route('**/api/v1/**',route=>route.fulfill({status:401,contentType:'application/json',body:JSON.stringify({error:{code:'STAFF_DEVICE_REQUIRED'}})}));
 await page.goto('http://127.0.0.1:4173/equipe');
 await page.getByRole('heading',{name:'Autorizar aparelho'}).waitFor();
 assert.equal(await page.locator('.staff-app').getAttribute('data-staff-theme'),'dark');
 assert.equal(await page.locator('.staff-auth-card').count(),1);
 if(shots)await page.screenshot({path:`${shots}/equipe-pareamento-escuro-390.png`,fullPage:true});
 await context.close();
 console.log('Equipe: mesas e chamados, só ferramentas ativas, Blue Gray claro/escuro 320–1280 e telas de acesso com API simulada: OK.');
}finally{await browser.close();}
