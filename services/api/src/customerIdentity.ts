/** Tratamento de dados pessoais 3.9: AES-GCM para campos e HMAC para buscas.
 * O segredo deve existir como CUSTOMER_DATA_KEY (base64url de 32 bytes).
 * Nem o lookup nem os ciphertexts devem entrar em logs, URLs, WS ou outbox. */
import {decodeBase64Url} from './crypto';

export type NormalizedIdentity={name:string;phone:string};
export function normalizeCustomerIdentity(raw:unknown):NormalizedIdentity|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const data=raw as Record<string,unknown>;
 if(typeof data.name!=='string'||typeof data.phone!=='string')return null;
 const name=data.name.trim().replace(/\s+/g,' ');
 if(name.length<2||name.length>70||!/^[\p{L}\p{M}][\p{L}\p{M}\s.'-]*$/u.test(name))return null;
 const phone=normalizeCustomerPhone(data.phone);
 return phone?{name,phone}:null;
}
/** Telefone/WhatsApp em E.164; números brasileiros sem DDI recebem +55. */
export function normalizeCustomerPhone(raw:unknown):string|null{
 if(typeof raw!=='string')return null;
 const value=raw.trim();
 if(!/^[+\d\s().-]{10,26}$/.test(value))return null;
 let phoneDigits=value.replace(/\D/g,'');
 if(!value.startsWith('+')&&(phoneDigits.length===10||phoneDigits.length===11))
  phoneDigits='55'+phoneDigits;
 if(!/^[1-9]\d{9,14}$/.test(phoneDigits))return null;
 if(phoneDigits.startsWith('55')&&!/^55\d{10,11}$/.test(phoneDigits))return null;
 return '+'+phoneDigits;
}

function keyBytes(secret:string|undefined):Uint8Array|null{
 if(typeof secret!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(secret.trim()))return null;
 try{
  const bytes=decodeBase64Url(secret.trim());
  return bytes.length===32?bytes:null;
 }catch{return null;}
}
export function customerKeyAvailable(secret:string|undefined):boolean{return !!keyBytes(secret);}

/** Liberação em duas etapas. Chave válida não equivale a aprovação jurídica.
 * Habilitar só após aceite formal da nova finalidade; sem flag -> coleta bloqueada. */
export function customerCollectionReady(env:{CUSTOMER_DATA_KEY?:string;CUSTOMER_IDENTITY_LEGAL_APPROVED?:string}):boolean{
 return customerKeyAvailable(env.CUSTOMER_DATA_KEY)&&env.CUSTOMER_IDENTITY_LEGAL_APPROVED==='true';
}

async function derive(secret:string,info:string,algorithm:'AES-GCM'|'HMAC'):Promise<CryptoKey>{
 const bytes=keyBytes(secret);
 if(!bytes)throw new Error('CUSTOMER_DATA_KEY_UNAVAILABLE');
 const stable=new Uint8Array(32);stable.set(bytes);
 const root=await crypto.subtle.importKey('raw',stable.buffer,'HKDF',false,['deriveKey']);
 const params={name:'HKDF',hash:'SHA-256',salt:new TextEncoder().encode('tooru.customer.data.v1'),info:new TextEncoder().encode(info)};
 return algorithm==='AES-GCM'
  ?crypto.subtle.deriveKey(params,root,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
  :crypto.subtle.deriveKey(params,root,{name:'HMAC',hash:'SHA-256',length:256},false,['sign']);
}
const bytesToUrl=(input:Uint8Array)=>btoa(String.fromCharCode(...input)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
async function encrypted(secret:string,tenant:string,field:'name'|'phone',value:string){
 const key=await derive(secret,'aes-gcm.customer.v1','AES-GCM');
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const additionalData=new TextEncoder().encode(tenant+'|'+field);
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData},key,new TextEncoder().encode(value));
 return bytesToUrl(iv)+'.'+bytesToUrl(new Uint8Array(cipher));
}
async function decrypted(secret:string,tenant:string,field:'name'|'phone',payload:string):Promise<string>{
 const parts=String(payload).split('.');
 if(parts.length!==2||!/^[A-Za-z0-9_-]{16}$/.test(parts[0])||!/^[A-Za-z0-9_-]{24,}$/.test(parts[1]))throw new Error('CUSTOMER_CIPHER_INVALID');
 const iv=decodeBase64Url(parts[0]),bytes=decodeBase64Url(parts[1]);
 if(iv.length!==12||bytes.length>2048)throw new Error('CUSTOMER_CIPHER_INVALID');
 const key=await derive(secret,'aes-gcm.customer.v1','AES-GCM');
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(tenant+'|'+field)},key,bytes);
 return new TextDecoder('utf-8',{fatal:true}).decode(plain);
}
async function keyedDigest(secret:string,domain:string,value:string){
 const key=await derive(secret,'hmac.customer.v1','HMAC');
 const mac=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(domain+'|'+value));
 return Array.from(new Uint8Array(mac),v=>v.toString(16).padStart(2,'0')).join('');
}
export async function protectIdentity(secret:string,tenant:string,value:NormalizedIdentity){
 const [nameCipher,phoneCipher,phoneLookupDigest]=await Promise.all([
  encrypted(secret,tenant,'name',value.name),
  encrypted(secret,tenant,'phone',value.phone),
  keyedDigest(secret,'phone:'+tenant,value.phone)
 ]);
 return {nameCipher,phoneCipher,phoneLookupDigest};
}
/** Mesmo HMAC do cadastro 3.9: busca por telefone sem guardar o número em claro. */
export async function phoneLookup(secret:string,tenant:string,phone:string):Promise<string>{
 return keyedDigest(secret,'phone:'+tenant,phone);
}
export async function unprotectIdentity(secret:string,tenant:string,data:{name_cipher:string;phone_cipher:string}){
 const [name,phone]=await Promise.all([
  decrypted(secret,tenant,'name',data.name_cipher),
  decrypted(secret,tenant,'phone',data.phone_cipher)
 ]);
 return {name,phone};
}
/** Apenas o nome, sem trazer o telefone para o painel de atendimento. */
export async function unprotectCustomerName(secret:string,tenant:string,nameCipher:string):Promise<string>{
 return decrypted(secret,tenant,'name',nameCipher);
}

export async function occupancyLookup(secret:string,tenant:string,occupancyId:string){
 return keyedDigest(secret,'visit:'+tenant,occupancyId);
}
