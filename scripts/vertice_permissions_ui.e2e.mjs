// UX7 (07/12/2026): permissões da equipe em tabela perfil × permissão (API simulada).
// Um toque troca entre permitido e bloqueado; voltar ao padrão do perfil apaga a regra (allowed:null).
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';

const shots=process.env.PERMISSIONS_SHOTS||'';
if(shots)mkdirSync(shots,{recursive:true});
const csrf='b'.repeat(64);
const roles=['WAITER','KITCHEN','CASHIER','MANAGER'],permissions=['VIEW_TABLES','CREATE_ORDER','VIEW_KDS','REGISTER_PAYMENT','MANAGE_STAFF'];
const defaults={WAITER:{VIEW_TABLES:true,CREATE_ORDER:true,VIEW_KDS:false,REGISTER_PAYMENT:false,MANAGE_STAFF:false},
 KITCHEN:{VIEW_TABLES:false,CREATE_ORDER:false,VIEW_KDS:true,REGISTER_PAYMENT:false,MANAGE_STAFF:false},
 CASHIER:{VIEW_TABLES:true,CREATE_ORDER:false,VIEW_KDS:false,REGISTER_PAYMENT:true,MANAGE_STAFF:false},
 MANAGER:{VIEW_TABLES:true,CREATE_ORDER:true,VIEW_KDS:true,REGISTER_PAYMENT:true,MANAGE_STAFF:true}};
const browser=await chromium.launch({headless:true});
try{
 for(const [width,height,theme] of [[390,844,'light'],[1280,900,'dark']]){
  const context=await browser.newContext({viewport:{width,height},colorScheme:theme});
  const page=await context.newPage();
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/,route=>route.abort());
  let grants=[],revision=3;const patches=[];
  await page.route('**/api/v1/**',async route=>{
   const req=route.request(),p=new URL(req.url()).pathname;
   const json=(status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(p.endsWith('/staff/me'))return json(200,{staffId:'vst_m',displayName:'Gerente Fictícia',role:'MANAGER',expiresAt:new Date(Date.now()+3600000).toISOString(),managerMfaVerified:false,csrfToken:csrf,
    permissions:permissions,modules:{menu:true,staff:true,orders:true,kds:true,billing:false,manualPrint:false,loyalty:false}});
   if(p.endsWith('/operation/permissions')){
    if(req.method()==='GET')return json(200,{roles,permissions,defaults,grants,overrides:[],staff:[{id:'vst_w',displayName:'Garçom Fictício',role:'WAITER',status:'ACTIVE'}],revision});
    assert.equal(req.method(),'PATCH');assert.equal(req.headers()['x-csrf-token'],csrf);
    const body=JSON.parse(req.postData()||'{}');patches.push(body);
    grants=grants.filter(g=>!(g.role===body.role&&g.permission===body.permission));
    if(body.allowed!==null)grants.push({role:body.role,permission:body.permission,allowed:body.allowed?1:0});
    revision++;return json(200,{ok:true,revision});
   }
   // Os outros blocos do /equipe não fazem parte deste teste: respondem indisponível e mostram o próprio aviso.
   return json(503,{error:{code:'SERVICE_UNAVAILABLE'}});
  });
  await page.goto('http://127.0.0.1:4173/equipe');
  const gerencia=page.getByRole('tab',{name:'Gerência'});page.on('pageerror',e=>console.log('pageerror',e.message));await gerencia.waitFor();await gerencia.click();
  const matrix=page.locator('.staff-perm-matrix');await matrix.waitFor();
  const cell=page.getByRole('button',{name:'Consultar cozinha para Garçom: bloqueado'});
  await cell.click();
  await page.getByRole('button',{name:'Consultar cozinha para Garçom: permitido'}).waitFor();
  assert.deepEqual(patches.at(-1),{role:'WAITER',permission:'VIEW_KDS',allowed:true,revision:3});
  if(shots)await page.screenshot({path:`${shots}/equipe-permissoes-${width}-${theme}.png`,fullPage:true});
  // Voltar ao padrão do perfil apaga a regra em vez de gravar "bloqueado".
  await page.getByRole('button',{name:'Consultar cozinha para Garçom: permitido'}).click();
  await page.getByRole('button',{name:'Consultar cozinha para Garçom: bloqueado'}).waitFor();
  assert.deepEqual(patches.at(-1),{role:'WAITER',permission:'VIEW_KDS',allowed:null,revision:4});
  // A tabela rola dentro do próprio quadro: a página não ganha rolagem lateral.
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'rolagem lateral em '+width);
  await page.getByText('Mais opções (exceção para um funcionário)').waitFor();
  await context.close();
 }
 console.log('vertice_permissions_ui: ok');
}finally{await browser.close();}
