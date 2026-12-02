/** Vértice P2 — regras puras da autenticação individual de funcionários.
 * Sem efeitos colaterais: rotas/D1 ficam em verticeStaffRoutes.ts.
 * Identidade de funcionário é independente da sessão NFC do cliente e do login compartilhado do portal.
 */
import {STAFF_PERMISSIONS,STAFF_ROLES,validStaffPin,type Permission,type StaffRole} from './verticeStaffSeats.ts';

/** Turno máximo de uma sessão individual; depois disso o PIN é pedido de novo. */
export const STAFF_SESSION_TTL_MS=12*3600_000;
/** Aparelho pareado permanece autorizado até revogação explícita ou expiração do cookie. */
export const STAFF_DEVICE_TTL_S=180*24*3600;
export const PAIRING_TTL_MS=10*60_000;
export const PIN_MAX_FAILURES=5;
export const PIN_LOCK_MS=15*60_000;

/** Alfabeto sem caracteres ambíguos (0/O, 1/I/L, U). 10 símbolos ≈ 50 bits, válido 10 min e com limite de tentativas. */
const PAIRING_ALPHABET='23456789ABCDEFGHJKMNPQRSTVWXYZ';
export function createPairingCode(random:(n:number)=>Uint8Array=n=>crypto.getRandomValues(new Uint8Array(n))):string{
 const out:string[]=[];
 // Rejeição de viés: 240 é o maior múltiplo de 30 abaixo de 256.
 while(out.length<10){
  for(const b of random(16)){
   if(b<240&&out.length<10)out.push(PAIRING_ALPHABET[b%30]);
  }
 }
 return out.slice(0,5).join('')+'-'+out.slice(5).join('');
}
export function normalizePairingCode(value:unknown):string|null{
 if(typeof value!=='string')return null;
 const cleaned=value.trim().toUpperCase().replace(/[\s-]/g,'');
 if(cleaned.length!==10)return null;
 for(const ch of cleaned)if(!PAIRING_ALPHABET.includes(ch))return null;
 return cleaned.slice(0,5)+'-'+cleaned.slice(5);
}

const SAFE_TEXT=/^[^\u0000-\u001f\u007f<>]+$/;
export function normalizeLabel(value:unknown,min:number,max:number):string|null{
 if(typeof value!=='string')return null;
 const text=value.trim().replace(/\s+/g,' ');
 return text.length>=min&&text.length<=max&&SAFE_TEXT.test(text)?text:null;
}
export function isStaffRole(value:unknown):value is StaffRole{
 return typeof value==='string'&&(STAFF_ROLES as readonly string[]).includes(value);
}
export function isPermission(value:unknown):value is Permission{
 return typeof value==='string'&&(STAFF_PERMISSIONS as readonly string[]).includes(value);
}
export const isStaffId=(v:unknown):v is string=>typeof v==='string'&&/^vst_[a-f0-9-]{16,64}$/.test(v);
export const isDeviceId=(v:unknown):v is string=>typeof v==='string'&&/^vsd_[a-f0-9-]{16,64}$/.test(v);

export type NewStaffInput={displayName:string;role:StaffRole;pin:string};
export function normalizeNewStaff(body:unknown):NewStaffInput|null{
 if(!body||typeof body!=='object'||Array.isArray(body))return null;
 const b=body as Record<string,unknown>;
 const displayName=normalizeLabel(b.displayName,2,100);
 if(!displayName||!isStaffRole(b.role)||!validStaffPin(b.pin))return null;
 return {displayName,role:b.role,pin:b.pin};
}
export type StaffPatch={displayName?:string;role?:StaffRole;status?:'ACTIVE'|'DISABLED';revision:number};
export function normalizeStaffPatch(body:unknown):StaffPatch|null{
 if(!body||typeof body!=='object'||Array.isArray(body))return null;
 const b=body as Record<string,unknown>;
 if(!Number.isSafeInteger(b.revision)||(b.revision as number)<1)return null;
 const patch:StaffPatch={revision:b.revision as number};
 if(b.displayName!==undefined){const v=normalizeLabel(b.displayName,2,100);if(!v)return null;patch.displayName=v;}
 if(b.role!==undefined){if(!isStaffRole(b.role))return null;patch.role=b.role;}
 if(b.status!==undefined){if(b.status!=='ACTIVE'&&b.status!=='DISABLED')return null;patch.status=b.status;}
 if(patch.displayName===undefined&&patch.role===undefined&&patch.status===undefined)return null;
 return patch;
}

/** Bloqueio vigente no instante `nowIso`. Comparação ISO-8601 UTC é lexicográfica. */
export function isPinLocked(lockedUntil:unknown,nowIso:string):boolean{
 return typeof lockedUntil==='string'&&lockedUntil>nowIso;
}
type GrantRow={permission:string;allowed:number};
/** Permissões efetivas: padrão do cargo ← concessões do restaurante para o cargo ← exceção individual.
 * canStaffPerform continua aplicando as travas financeiras e de MFA acima de qualquer linha do banco. */
export function effectivePermissionOverrides(roleGrants:readonly GrantRow[],staffOverrides:readonly GrantRow[]):Partial<Record<Permission,boolean>>{
 const out:Partial<Record<Permission,boolean>>={};
 for(const row of [...roleGrants,...staffOverrides]){
  if(isPermission(row.permission)&&(row.allowed===0||row.allowed===1))out[row.permission]=row.allowed===1;
 }
 return out;
}
export function staffPepperReady(pepper:unknown):pepper is string{
 return typeof pepper==='string'&&pepper.length>=32;
}
