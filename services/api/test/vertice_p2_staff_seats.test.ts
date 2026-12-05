import test from 'node:test';
import assert from 'node:assert/strict';
import {
 STAFF_ROLES,STAFF_PERMISSIONS,canStaffPerform,validStaffPin,
 createStaffPinHash,verifyStaffPin,autoSeatLayout,canRemoveSeat
} from '../src/verticeStaffSeats.ts';

test('Vértice P2: cargos e dispositivos; negar acesso desligado/revogado',()=>{
 const waiter={role:'WAITER' as const,active:true,deviceAuthorized:true,managerMfaVerified:false};
 assert.equal(canStaffPerform(waiter,'CREATE_ORDER'),true);
 assert.equal(canStaffPerform(waiter,'CANCEL_PREPARATION'),true);
 assert.equal(canStaffPerform({...waiter,active:false},'CREATE_ORDER'),false);
 assert.equal(canStaffPerform({...waiter,deviceAuthorized:false},'CREATE_ORDER'),false);
 assert.equal(canStaffPerform({...waiter,permissions:{CREATE_ORDER:false}},'CREATE_ORDER'),false);
 assert.equal(canStaffPerform({...waiter,permissions:{CANCEL_PREPARATION:false}},'CANCEL_PREPARATION'),true);
 assert.equal(STAFF_ROLES.length,4);
 assert.ok(STAFF_PERMISSIONS.includes('APPLY_REFUND'));
});
test('Vértice P2: override jamais concede estorno/desconto a garçom/cozinha',()=>{
 for(const role of ['WAITER','KITCHEN'] as const){
  const account={role,active:true,deviceAuthorized:true,managerMfaVerified:true,
   permissions:{APPLY_REFUND:true,APPLY_DISCOUNT:true,REGISTER_PAYMENT:true} as const};
  for(const permission of ['APPLY_REFUND','APPLY_DISCOUNT','REGISTER_PAYMENT'] as const)
   assert.equal(canStaffPerform(account,permission),false);
 }
 for(const role of ['CASHIER','MANAGER'] as const){
  const account={role,active:true,deviceAuthorized:true,managerMfaVerified:true};
  assert.equal(canStaffPerform(account,'APPLY_DISCOUNT'),true);
 }
 // 05/12/2026 (decisão do proprietário): gerente sem segundo fator; gestão continua exclusiva da gerência.
 const manager={role:'MANAGER' as const,active:true,deviceAuthorized:true,managerMfaVerified:false};
 assert.equal(canStaffPerform(manager,'MANAGE_STAFF'),true);
 assert.equal(canStaffPerform(manager,'CONFIGURE_OPERATION'),true);
 assert.equal(canStaffPerform(manager,'APPLY_REFUND'),true);
 assert.equal(canStaffPerform({...manager,deviceAuthorized:false},'MANAGE_STAFF'),false);
 for(const role of ['WAITER','KITCHEN','CASHIER'] as const){
  const account={role,active:true,deviceAuthorized:true,permissions:{MANAGE_STAFF:true,CONFIGURE_OPERATION:true} as const};
  assert.equal(canStaffPerform(account,'MANAGE_STAFF'),false);
  assert.equal(canStaffPerform(account,'CONFIGURE_OPERATION'),false);
 }
});
test('Vértice P2: PIN individual protegido por KDF PBKDF2 e pepper de servidor',async()=>{
 assert.equal(validStaffPin('123456'),true);
 assert.equal(validStaffPin('000000'),false);
 assert.equal(validStaffPin('1234'),false);
 assert.equal(validStaffPin('abc123'),false);
 assert.equal(validStaffPin('12345678'),true);
 const salt=new Uint8Array(16).fill(7);
 const pepper='segredo-sintetico-de-servidor-com-mais-de-32-bytes-para-testes';
 const hash=await createStaffPinHash('135790',pepper,salt);
 assert.ok(hash?.startsWith('pbkdf2-sha256:100000:'));
 assert.equal(hash?.includes('135790'),false);
 assert.equal(await verifyStaffPin('135790',pepper,hash||''),true);
 assert.equal(await verifyStaffPin('135791',pepper,hash||''),false);
 assert.equal(await verifyStaffPin('135790',pepper+'x',hash||''),false);
 assert.equal(await createStaffPinHash('135790','fraco',salt),null);
 assert.equal(await createStaffPinHash('135790',pepper,new Uint8Array(4)),null);
});
test('Vértice P2: mapa visual automático e lista numerada preservam IDs estáveis',()=>{
 const seats=autoSeatLayout(6);
 assert.ok(seats);
 assert.deepEqual(seats!.map(s=>s.seat),[1,2,3,4,5,6]);
 assert.equal(new Set(seats!.map(s=>s.seat)).size,6);
 assert.ok(seats!.every(s=>s.x>=0&&s.x<=100&&s.y>=0&&s.y<=100));
 assert.deepEqual(autoSeatLayout(1)?.map(s=>s.seat),[1]);
 assert.equal(autoSeatLayout(0),null);
 assert.equal(autoSeatLayout(61),null);
 assert.equal(autoSeatLayout(2.5),null);
 assert.equal(canRemoveSeat(2,4,new Set([2])),false);
 assert.equal(canRemoveSeat(3,4,new Set([2])),true);
 assert.equal(canRemoveSeat(1,1,new Set()),false);
});
