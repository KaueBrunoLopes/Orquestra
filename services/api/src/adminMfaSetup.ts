import {decodeBase64Url} from './crypto.ts';

/** SEC01: segredo provisório gerado no servidor, vinculado à sessão e à revisão
 * do fator atual; não é persistido nem permite autenticação até confirmação. */
const b64=(v:Uint8Array)=>btoa(String.fromCharCode(...v)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const enc=new TextEncoder();
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const ttl=10*60_000;
async function key(value:string){
 const normalized=String(value??'').trim();
 if(!/^[A-Za-z0-9_-]{43}$/.test(normalized))throw Error('MFA_CONFIGURATION_INVALID');
 const bytes=decodeBase64Url(normalized);
 if(bytes.length!==32)throw Error('MFA_CONFIGURATION_INVALID');
 return crypto.subtle.importKey('raw',bytes,{name:'AES-GCM'},false,['encrypt','decrypt']);
}
function base32(bytes:Uint8Array){
 let out='',buffer=0,bits=0;
 for(const b of bytes){buffer=(buffer<<8)|b;bits+=8;while(bits>=5){bits-=5;out+=alphabet[(buffer>>>bits)&31];}}
 if(bits)out+=alphabet[(buffer<<(5-bits))&31];
 return out;
}
export type MfaSetupScope={sessionId:string;adminId:string;currentCiphertext:string};
const aad=(scope:MfaSetupScope,expires:number)=>enc.encode(JSON.stringify(['SEC01-MFA-SETUP',scope.sessionId,scope.adminId,scope.currentCiphertext,expires]));
export async function createMfaSetup(encryptionKey:string,scope:MfaSetupScope,now=Date.now()){
 const secret=base32(crypto.getRandomValues(new Uint8Array(20))),expires=now+ttl;
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(scope,expires)},await key(encryptionKey),enc.encode(secret)));
 return {secret,challenge:[expires,b64(iv),b64(cipher)].join('.'),expiresAt:new Date(expires).toISOString()};
}
export async function readMfaSetup(encryptionKey:string,scope:MfaSetupScope,challenge:string,now=Date.now()):Promise<string|null>{
 const parts=String(challenge??'').split('.');
 if(parts.length!==3||!/^\d{13}$/.test(parts[0])||!/^[A-Za-z0-9_-]{16}$/.test(parts[1])||!/^[A-Za-z0-9_-]{64}$/.test(parts[2]))return null;
 const expires=Number(parts[0]);
 if(expires<=now||expires>now+ttl)return null;
 const k=await key(encryptionKey);
 try{
  const result=await crypto.subtle.decrypt({name:'AES-GCM',iv:decodeBase64Url(parts[1]),additionalData:aad(scope,expires)},k,decodeBase64Url(parts[2]));
  const secret=new TextDecoder().decode(result);
  return /^[A-Z2-7]{32}$/.test(secret)?secret:null;
 }catch{return null;}
}
/** Formato compatível com decryptTotp; IV independente e sem AAD. */
export async function encryptAdminTotp(secret:string,encryptionKey:string){
 if(!/^[A-Z2-7]{32}$/.test(secret))throw Error('MFA_CONFIGURATION_INVALID');
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const ciphertext=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(encryptionKey),enc.encode(secret)));
 return b64(iv)+'.'+b64(ciphertext);
}
