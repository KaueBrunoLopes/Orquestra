import test from 'node:test';
import assert from 'node:assert/strict';
import {operationAvailable,operationAllowed,OPERATION_AREAS} from '../src/verticeOperationAreas.ts';
import {canStaffPerform,type Permission,type StaffRole} from '../src/verticeStaffSeats.ts';
const all={staff:true,orders:true,kds:true,billing:true,manualPrint:true,loyalty:true};
const allowed=(area:typeof OPERATION_AREAS[number],role:StaffRole,permissions:Partial<Record<Permission,boolean>>={},m=all)=>operationAllowed(area,m,role,p=>canStaffPerform({role,active:true,deviceAuthorized:true,permissions},p));
test('UX9 módulos desligados não disponibilizam áreas',()=>{
 for(const area of OPERATION_AREAS)assert.equal(operationAvailable(area,{...all,staff:false}),false);
 assert.equal(operationAvailable('caixa',{staff:true,orders:true,billing:false}),true);
 assert.equal(operationAvailable('cozinha',{staff:true,orders:true,kds:false}),false);
});
test('UX9 áreas respeitam permissões efetivas e limites de perfil',()=>{
 assert.equal(allowed('comandas','WAITER'),true);
 assert.equal(allowed('comandas','KITCHEN'),false);
 assert.equal(allowed('cozinha','WAITER'),false);
 assert.equal(allowed('cozinha','KITCHEN'),true);
 assert.equal(allowed('cozinha','KITCHEN',{VIEW_KDS:false}),false);
 assert.equal(allowed('cozinha','WAITER',{VIEW_KDS:true}),true);
 assert.equal(allowed('caixa','WAITER',{REGISTER_PAYMENT:true}),false);
 assert.equal(allowed('caixa','CASHIER'),true);
 assert.equal(allowed('clube','KITCHEN'),false);
 assert.equal(allowed('gerencia','WAITER',{MANAGE_STAFF:true}),false);
 assert.equal(allowed('gerencia','MANAGER'),true);
 assert.equal(allowed('impressao','KITCHEN',{PRINT_ORDER:false}),false);
});
