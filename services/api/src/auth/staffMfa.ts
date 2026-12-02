/** TOTP gerencial: segredo cifrado com chave exclusiva e AAD do tenant/funcionário.
 * Nunca reutilizar ADMIN_ENCRYPTION_KEY, retornar ciphertext ou registrar códigos.
 */
import {decodeBase64Url,verifyTotp,digest} from '../crypto';
const b64=(v:Uint8Array)=>btoa(String.fromCharCode(...v)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const enc=new TextEncoder();
export const MFA_ENROLLMENT_MS=5*60_000;
export const MFA_ATTEMPT_WINDOW_MS=15*60_000;
export const MFA_MAX_ATTEMPTS=5;
export function staffMfaKeyReady(v:unknown):v is string{
 if(typeof v!=='string'||! /^[A-Za-z0-9_-]{43}$/.test(v))return false;
 try{return decodeBase64Url(v).length===32&&b64(decodeBase64Url(v))===v;}catch{return false;}
}
async function key(v:string){
 if(!staffMfaKeyReady(v))throw Error('STAFF_MFA_CONFIGURATION_INVALID');
 return crypto.subtle.importKey('raw',decodeBase64Url(v),'AES-GCM',false,['encrypt','decrypt']);
}
const aad=(rid:string,sid:string)=>enc.encode(JSON.stringify(['vertice-staff-totp-v1',rid,sid]));
export function generateStaffTotpSecret(){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',bytes=crypto.getRandomValues(new Uint8Array(20));
 let acc=0,bits=0,out='';
 for(const byte of bytes){
  acc=(acc<<8)|byte;bits+=8;
  while(bits>=5){bits-=5;out+=alphabet[(acc>>>bits)&31];}
 }
 return out;
}
export async function sealStaffTotp(secret:string,keyB64:string,rid:string,sid:string){
 if(!/^[A-Z2-7]{32}$/.test(secret))throw Error('STAFF_MFA_SECRET_INVALID');
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(rid,sid)},await key(keyB64),enc.encode(secret)));
 return 'v1.'+b64(iv)+'.'+b64(cipher);
}
export async function openStaffTotp(sealed:string,keyB64:string,rid:string,sid:string){
 try{
  const [version,iv,cipher,...rest]=sealed.split('.');
  if(version!=='v1'||rest.length||! /^[A-Za-z0-9_-]{16}$/.test(iv)||! /^[A-Za-z0-9_-]{64}$/.test(cipher))throw Error();
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:decodeBase64Url(iv),additionalData:aad(rid,sid)},await key(keyB64),decodeBase64Url(cipher));
  const secret=new TextDecoder().decode(plain);
  if(!/^[A-Z2-7]{32}$/.test(secret))throw Error();
  return secret;
 }catch{throw Error('STAFF_MFA_CONFIGURATION_INVALID');}
}
export async function freshStaffTotp(secret:string,code:unknown,lastStep:number,nowMs:number){
 if(typeof code!=='string'||!/^\d{6}$/.test(code))return null;
 const step=await verifyTotp(secret,code,nowMs);
 return step!==null&&step>lastStep?step:null;
}
export async function recoveryDigest(rid:string,sid:string,value:unknown){
 if(typeof value!=='string')return null;
 const raw=value.trim().toUpperCase().replace(/[\s-]/g,'').replace(/^VTX/,'');
 if(!/^[A-F0-9]{24}$/.test(raw))return null;
 return digest(JSON.stringify(['vertice-staff-recovery-v1',rid,sid,raw]));
}
export async function createStaffRecoveryCodes(rid:string,sid:string){
 const codes:string[]=[],digests:string[]=[];
 for(let i=0;i<10;i++){
  const raw=Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();
  const code='VTX-'+raw.match(/.{6}/g)!.join('-');
  codes.push(code);digests.push((await recoveryDigest(rid,sid,code))!);
 }
 return {codes,digests};
}
