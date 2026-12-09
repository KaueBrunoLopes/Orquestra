/** UX9: contrato puro compartilhado pela Central de Operações e pelo servidor.
 * O atalho é somente navegação: todas as APIs continuam validando a sessão e suas permissões. */
import type {Permission,StaffRole} from './verticeStaffSeats.ts';
export const OPERATION_AREAS=['salao','comandas','cozinha','caixa','clube','impressao','gerencia'] as const;
export type OperationArea=typeof OPERATION_AREAS[number];
export type OperationModules={staff?:boolean;orders?:boolean;kds?:boolean;billing?:boolean;manualPrint?:boolean;loyalty?:boolean};
export const OPERATION_LABELS:Record<OperationArea,string>={salao:'Salão e chamados',comandas:'Comandas',cozinha:'Cozinha digital (KDS)',caixa:'Caixa',clube:'Clube de Benefícios',impressao:'Impressão',gerencia:'Gerência'};
export function isOperationArea(value:unknown):value is OperationArea{
 return typeof value==='string'&&(OPERATION_AREAS as readonly string[]).includes(value);
}
export function operationAvailable(area:OperationArea,m:OperationModules):boolean{
 if(!m.staff)return false;
 switch(area){
  case 'salao':case 'gerencia':return true;
  case 'comandas':case 'caixa':return m.orders===true;
  case 'cozinha':return m.kds===true;
  case 'clube':return m.loyalty===true;
  case 'impressao':return m.manualPrint===true;
 }
}
export function operationAllowed(area:OperationArea,m:OperationModules,role:StaffRole,has:(p:Permission)=>boolean):boolean{
 if(!operationAvailable(area,m))return false;
 switch(area){
  case 'salao':return has('VIEW_TABLES');
  case 'comandas':return has('CREATE_ORDER')||has('APPROVE_NFC')||has('CANCEL_PREPARATION')||has('TRANSFER_ITEMS');
  case 'cozinha':return has('VIEW_KDS');
  case 'caixa':return (role==='CASHIER'||role==='MANAGER')&&has('VIEW_BILL')&&(m.billing===true||has('REGISTER_PAYMENT'));
  case 'clube':return role!=='KITCHEN';
  case 'impressao':return has('PRINT_ORDER')||has('REPRINT_ORDER');
  case 'gerencia':return role==='MANAGER';
 }
}
