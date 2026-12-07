import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {toggleModule,validDependencies,blockedReason,MODULES,type ModuleFlags,type ModulesSnapshot} from '../../../apps/web/src/admin/verticeModules.ts';

// Usa a expressão real do servidor (o módulo do servidor importa caminhos sem extensão, fora do alcance do strip-types).
const serverSource=readFileSync(new URL('../src/routes/verticeAdminModules.ts',import.meta.url),'utf8');
const serverExpr=/export function validDependencies\(f:ModuleFlags\):boolean\{\s*return ([^;]+);/.exec(serverSource)![1];
const serverValid=new Function('f','return '+serverExpr) as (f:ModuleFlags)=>boolean;
const read=(p:string)=>readFileSync(new URL('../../../apps/web/src/'+p,import.meta.url),'utf8');
const off:ModuleFlags={menu:false,staff:false,orders:false,kds:false,billing:false,manualPrint:false,loyalty:false};
const snap=(o:Partial<ModulesSnapshot>={}):ModulesSnapshot=>({modules:{...off},revision:0,occupied:false,openChecks:false,managerReady:false,keysReady:true,csrfToken:'x',...o});

test('UX2: marcar/desmarcar um módulo sempre gera uma combinação aceita pelo servidor',()=>{
 const keys=MODULES.map(m=>m.key);
 for(let mask=0;mask<(1<<keys.length);mask++){
  const start=Object.fromEntries(keys.map((k,i)=>[k,!!(mask&(1<<i))])) as ModuleFlags;
  if(!serverValid(start))continue;
  for(const k of keys)for(const on of [true,false]){
   const next=toggleModule(start,k,on);
   assert.equal(next[k],on);
   assert.ok(serverValid(next),JSON.stringify({start,k,on,next}));
   assert.equal(validDependencies(next),serverValid(next));
  }
 }
});
test('UX2: motivos de bloqueio espelham as regras do servidor',()=>{
 assert.match(blockedReason(snap({keysReady:false}),'staff')||'',/chave da equipe/);
 assert.equal(blockedReason(snap(),'menu'),null);
 assert.match(blockedReason(snap({modules:{...off,menu:true,staff:true}}),'orders')||'',/criar o gerente/);
 assert.match(blockedReason(snap({modules:{...off,menu:true,staff:true},managerReady:true,occupied:true}),'orders')||'',/mesas ocupadas/);
 assert.equal(blockedReason(snap({modules:{...off,menu:true,staff:true},managerReady:true}),'orders'),null);
 assert.match(blockedReason(snap({modules:{...off,menu:true,staff:true}}),'kds')||'',/junto com Pedidos/);
});
test('UX2: Admin mostra a configuração guiada no topo do restaurante e mesa repetida tem erro claro',()=>{
 const admin=read('admin/Admin.tsx'),guide=read('admin/AdminSetupGuide.tsx'),api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
 assert.ok(admin.indexOf('<AdminSetupGuide')>0&&admin.indexOf('<AdminSetupGuide')<admin.indexOf('<AdminRestaurantTabs active'));
 assert.match(admin,/onSaved=\{\(\)=>setSetupRefresh\(v=>v\+1\)\}/);
 assert.match(guide,/Criar o gerente do restaurante/);
 assert.ok(!/MFA/.test(guide),'gerente sem autenticador (05/12/2026)');
 assert.match(guide,/onActivate/);
 assert.ok(!admin.includes('PRONTO PARA ATIVAR?'),'checklist antigo no fim da aba foi substituído');
 assert.match(api,/WHERE NOT EXISTS\(SELECT 1 FROM tables WHERE restaurant_id=\? AND label=\?\)/);
 assert.match(api,/fail\(409,'TABLE_LABEL_EXISTS'\)/);
});
test('Gerente sem autenticador (05/12/2026): TOORU cria no Admin e o gerente cadastra a equipe no /equipe',()=>{
 const staff=read('restaurante/VerticeStaff.tsx'),menu=read('restaurante/VerticeMenuEditor.tsx'),admin=read('admin/Admin.tsx'),card=read('admin/AdminVerticeManager.tsx');
 const index=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8'),routes=readFileSync(new URL('../src/verticeStaffRoutes.ts',import.meta.url),'utf8');
 // Admin: cartão do gerente na aba Acessos, rota protegida pela sessão admin com MFA e só cria perfil Gerência.
 assert.match(admin,/<AdminVerticeManager key=\{selected\} restaurantId=\{selected\} active=\{restaurantTab==='access'\}/);
 assert.match(card,/role:'MANAGER'/);assert.match(card,/'X-CSRF-Token':data!\.csrfToken/);
 assert.match(index,/handleAdminVerticeTeam\(req,teamPath\[1\]/);
 assert.match(routes,/s\.mfa_verified=1 AND a\.status='ACTIVE'/);
 assert.match(routes,/if\(!input\|\|admin&&input\.role!=='MANAGER'\)h\.fail\(422,'INVALID_STAFF'\)/);
 // /equipe: gerente vê o cadastro da equipe; nada de MFA nem de ferramentas desligadas.
 assert.match(staff,/principal\.role==='MANAGER'&&<VerticeStaffEditor (?:key="team" )?mode=\{\{kind:'manager'/);
 for(const gone of ['ManagerMfa','ModuleNotice','Ferramentas ainda desligadas','Autenticação reforçada','StaffSetupGuide'])assert.ok(!staff.includes(gone),gone);
 for(const gated of ["on('orders')&&has('CREATE_ORDER')","on('kds')&&(has('VIEW_KDS')","on('billing')&&has('VIEW_BILL')","on('manualPrint')&&(has('PRINT_ORDER')"])assert.ok(staff.includes(gated),gated);
 assert.match(staff,/id="vertice-staff-new"/);assert.match(staff,/id="vertice-staff-pair"/);
 // Cardápio: o login do restaurante edita sem depender da gerência no mesmo navegador.
 assert.ok(!menu.includes('vertice-menu-locked'));
});
