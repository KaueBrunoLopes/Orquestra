/** Vértice P2 — contratos de identidade, autorização e desenho automático de cadeiras.
 * Nunca utilizar a identidade NFC do cliente como identidade de funcionário.
 */
export type StaffRole='WAITER'|'KITCHEN'|'CASHIER'|'MANAGER';
export const STAFF_ROLES:readonly StaffRole[]=Object.freeze(['WAITER','KITCHEN','CASHIER','MANAGER']);
export type Permission=
 |'VIEW_TABLES'|'CREATE_ORDER'|'APPROVE_NFC'|'CANCEL_PREPARATION'
 |'VIEW_KDS'|'UPDATE_KDS'|'TRANSFER_ITEMS'|'VIEW_BILL'
 |'REGISTER_PAYMENT'|'APPLY_DISCOUNT'|'APPLY_REFUND'
 |'PRINT_ORDER'|'REPRINT_ORDER'|'EDIT_MENU'|'MANAGE_STAFF'|'CONFIGURE_OPERATION';
export const STAFF_PERMISSIONS:readonly Permission[]=Object.freeze([
 'VIEW_TABLES','CREATE_ORDER','APPROVE_NFC','CANCEL_PREPARATION',
 'VIEW_KDS','UPDATE_KDS','TRANSFER_ITEMS','VIEW_BILL',
 'REGISTER_PAYMENT','APPLY_DISCOUNT','APPLY_REFUND',
 'PRINT_ORDER','REPRINT_ORDER','EDIT_MENU','MANAGE_STAFF','CONFIGURE_OPERATION'
]);
const DEFAULTS:Record<StaffRole,readonly Permission[]>={
 WAITER:['VIEW_TABLES','CREATE_ORDER','APPROVE_NFC','CANCEL_PREPARATION','VIEW_BILL'],
 KITCHEN:['VIEW_KDS','UPDATE_KDS','PRINT_ORDER'],
 CASHIER:['VIEW_TABLES','VIEW_BILL','REGISTER_PAYMENT','APPLY_DISCOUNT','APPLY_REFUND'],
 MANAGER:[...STAFF_PERMISSIONS]
};
const FINANCIAL=new Set<Permission>(['REGISTER_PAYMENT','APPLY_DISCOUNT','APPLY_REFUND']);

export interface StaffAuthorization {
 role:StaffRole;
 active:boolean;
 deviceAuthorized:boolean;
 /** Obsoleto desde 05/12/2026 (decisão do proprietário): gerente não usa mais segundo fator; ignorado. */
 managerMfaVerified?:boolean;
 permissions?:Partial<Record<Permission,boolean>>;
}
export function canStaffPerform(staff:StaffAuthorization,permission:Permission):boolean{
 if(!staff.active||!staff.deviceAuthorized||!STAFF_PERMISSIONS.includes(permission)||
    !STAFF_ROLES.includes(staff.role))return false;
 // A decisão aprovada é mais forte que qualquer override/role customizado.
 if(FINANCIAL.has(permission)&&staff.role!=='CASHIER'&&staff.role!=='MANAGER')return false;
 if(staff.role==='WAITER'&&permission==='CANCEL_PREPARATION')return true;
 // Gestão da equipe e configuração são exclusivas da gerência; override não as concede a outros perfis.
 // 05/12/2026: o gerente (criado pela TOORU no Admin) entra só com PIN em aparelho autorizado, sem segundo fator.
 if((permission==='MANAGE_STAFF'||permission==='CONFIGURE_OPERATION')&&staff.role!=='MANAGER')return false;
 const own=staff.permissions?.[permission];
 return own===undefined?DEFAULTS[staff.role].includes(permission):own===true;
}

/** PIN simples para dispositivo pré-autorizado; KDF com pepper obrigatório e rate limit no servidor. */
export function validStaffPin(value:unknown):value is string{
 return typeof value==='string'&&/^\d{6,8}$/.test(value)&&!/^(\d)\1+$/.test(value);
}
const toB64=(v:Uint8Array)=>btoa(String.fromCharCode(...v)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const fromB64=(v:string)=>Uint8Array.from(atob(v.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-v.length%4)%4)),ch=>ch.charCodeAt(0));
async function derivePin(pin:string,pepper:string,salt:Uint8Array):Promise<Uint8Array>{
 const raw=new TextEncoder().encode(pin+':'+pepper);
 const key=await crypto.subtle.importKey('raw',raw,'PBKDF2',false,['deriveBits']);
 return new Uint8Array(await crypto.subtle.deriveBits({
  name:'PBKDF2',salt:new Uint8Array(salt),iterations:100000,hash:'SHA-256'
 },key,256));
}
export async function createStaffPinHash(pin:string,pepper:string,salt:Uint8Array):Promise<string|null>{
 if(!validStaffPin(pin)||typeof pepper!=='string'||pepper.length<32||
    salt.length!==16)return null;
 return 'pbkdf2-sha256:100000:'+toB64(salt)+':'+toB64(await derivePin(pin,pepper,salt));
}
export async function verifyStaffPin(pin:string,pepper:string,stored:string):Promise<boolean>{
 if(!validStaffPin(pin)||typeof pepper!=='string'||pepper.length<32)return false;
 try{
  const [algorithm,rounds,saltB64,digestB64,...rest]=stored.split(':');
  if(rest.length||algorithm!=='pbkdf2-sha256'||rounds!=='100000')return false;
  const salt=fromB64(saltB64),expected=fromB64(digestB64);
  if(salt.length!==16||expected.length!==32)return false;
  const actual=await derivePin(pin,pepper,salt);
  let delta=0;for(let i=0;i<expected.length;i++)delta|=actual[i]^expected[i];
  return delta===0;
 }catch{return false;}
}
export type SeatPosition={seat:number;x:number;y:number};
/** Desenho visual determinístico; não cria identidade de consumidor nem altera comandas. */
export function autoSeatLayout(seatCount:number):SeatPosition[]|null{
 if(!Number.isSafeInteger(seatCount)||seatCount<1||seatCount>60)return null;
 return Array.from({length:seatCount},(_,i)=>{
  const angle=-Math.PI/2+2*Math.PI*i/seatCount;
  return {seat:i+1,x:Math.round((50+42*Math.cos(angle))*100)/100,
   y:Math.round((50+37*Math.sin(angle))*100)/100};
 });
}
/** Não remover cadeira com consumo: transferir previamente itens e valores alocados. */
export function canRemoveSeat(seat:number,seatCount:number,occupiedSeatNumbers:ReadonlySet<number>):boolean{
 return Number.isSafeInteger(seat)&&seat>=1&&seat<=seatCount&&
  seatCount>1&&!occupiedSeatNumbers.has(seat);
}
