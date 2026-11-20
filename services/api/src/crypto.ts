import {MIN_OPERATOR_PASSWORD_LENGTH} from './operatorPassword';
export function randomId(prefix='') {return prefix+crypto.randomUUID();}
export function randomToken() {
  const v=crypto.getRandomValues(new Uint8Array(32));
  return base64Url(v);
}
function base64Url(bytes:Uint8Array) {return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
export async function digest(value:string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))).map(x=>x.toString(16).padStart(2,'0')).join('');
}
export async function verifyPassword(password:string,stored:string) {
  const [alg,iterations,salt,expected]=stored.split(':');
  // O runtime Cloudflare Workers rejeita PBKDF2 com mais de 100.000 iteracoes.
  // Rejeitar hashes legados incompatíveis sem provocar NotSupportedError no login.
  if(alg!=='pbkdf2-sha256'||Number(iterations)!==100000||!salt||!expected) return false;
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
  const bits=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:decodeBase64Url(salt),iterations:+iterations},key,256));
  const actual=base64Url(bits);
  if(actual.length!==expected.length) return false;
  let difference=0;for(let i=0;i<actual.length;i++)difference|=actual.charCodeAt(i)^expected.charCodeAt(i);
  return difference===0;
}
export function decodeBase64Url(value:string) {
  const str=value.replace(/-/g,'+').replace(/_/g,'/');
  return Uint8Array.from(atob(str+'='.repeat((4-str.length%4)%4)),c=>c.charCodeAt(0));
}
/**
 * Classes de erro distintas para diagnostico seguro no log do Worker.
 * Nenhuma classe inclui o segredo, a chave, o ciphertext ou o codigo MFA.
 */
class MfaKeyFormatError extends Error {
  constructor(){super('MFA_CONFIGURATION_INVALID');this.name='MfaKeyFormatError';}
}
class MfaCiphertextFormatError extends Error {
  constructor(){super('MFA_CONFIGURATION_INVALID');this.name='MfaCiphertextFormatError';}
}
class MfaKeyMismatchError extends Error {
  constructor(){super('MFA_CONFIGURATION_INVALID');this.name='MfaKeyMismatchError';}
}
export async function decryptTotp(encrypted:string,base64Key:string) {
  // Um CR/LF de colagem ou espaco acidental nao deve inutilizar uma chave correta.
  const normalizedKey=String(base64Key??'').trim();
  if(!/^[A-Za-z0-9_-]{43}$/.test(normalizedKey))throw new MfaKeyFormatError();
  let keyBytes:ReturnType<typeof decodeBase64Url>;
  try{keyBytes=decodeBase64Url(normalizedKey);}catch{throw new MfaKeyFormatError();}
  if(keyBytes.length!==32)throw new MfaKeyFormatError();

  const parts=String(encrypted??'').split('.');
  if(parts.length!==2||!/^[A-Za-z0-9_-]{16}$/.test(parts[0])||!/^[A-Za-z0-9_-]{64}$/.test(parts[1]))
    throw new MfaCiphertextFormatError();
  let iv:ReturnType<typeof decodeBase64Url>,content:ReturnType<typeof decodeBase64Url>;
  try{
    iv=decodeBase64Url(parts[0]);content=decodeBase64Url(parts[1]);
  }catch{throw new MfaCiphertextFormatError();}
  if(iv.length!==12||content.length!==48)throw new MfaCiphertextFormatError();
  const key=await crypto.subtle.importKey('raw',keyBytes,'AES-GCM',false,['decrypt']);
  try{
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv},key,content);
    return new TextDecoder().decode(plain);
  }catch{
    // A mensagem e o tipo sao fixos: sem revelar chave, segredo ou dados do usuario.
    throw new MfaKeyMismatchError();
  }
}
function base32Decode(value:string) {
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits=0,buffer=0;const bytes:number[]=[];
  for(const char of value.toUpperCase().replace(/=|\s/g,'')) {const n=alphabet.indexOf(char);if(n<0)throw new Error('Invalid base32');buffer=(buffer<<5)|n;bits+=5;if(bits>=8){bits-=8;bytes.push((buffer>>bits)&255);}}
  return new Uint8Array(bytes);
}
export async function verifyTotp(secret:string,code:string,now=Date.now()):Promise<number|null> {
  if(!/^\d{6}$/.test(code)) return null;
  const key=await crypto.subtle.importKey('raw',base32Decode(secret),{name:'HMAC',hash:'SHA-1'},false,['sign']);
  const counter=Math.floor(now/30000);
  for(let step=counter-1;step<=counter+1;step++){
    const buf=new Uint8Array(8);let n=BigInt(step);for(let i=7;i>=0;i--){buf[i]=Number(n&255n);n>>=8n;}
    const mac=new Uint8Array(await crypto.subtle.sign('HMAC',key,buf));const off=mac[19]&15;
    const value=(((mac[off]&127)<<24)|((mac[off+1]&255)<<16)|((mac[off+2]&255)<<8)|(mac[off+3]&255))%1000000;
    if(String(value).padStart(6,'0')===code) return step;
  }
  return null;
}

export async function hashPassword(password:string,iterations=100000) {
 if(password.length<MIN_OPERATOR_PASSWORD_LENGTH)throw Error('Password too short');
 if(iterations!==100000)throw Error('PBKDF2_WORKERS_ITERATION_LIMIT');
 const salt=crypto.getRandomValues(new Uint8Array(16));
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
 const bits=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations},key,256));
 return `pbkdf2-sha256:${iterations}:${base64Url(salt)}:${base64Url(bits)}`;
}

/** Recovery codes: 96 bits de aleatoriedade. O hash SHA-256 é adequado para códigos aleatórios de alta entropia. */
export function normalizeRecoveryCode(value:string):string|null {
  const cleaned=value.trim().toUpperCase().replace(/[\s-]/g,'').replace(/^ORQ/,'');
  return /^[0-9A-F]{24}$/.test(cleaned)?cleaned:null;
}
export async function createRecoveryCodes(count=10):Promise<{codes:string[];digests:string[]}>{
  if(!Number.isInteger(count)||count<1||count>20)throw new Error('Invalid recovery code count');
  const codes:string[]=[],digests:string[]=[];
  for(let i=0;i<count;i++){
    const raw=Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();
    codes.push(`ORQ-${raw.match(/.{1,6}/g)!.join('-')}`);
    digests.push(await digest(raw));
  }
  return {codes,digests};
}
