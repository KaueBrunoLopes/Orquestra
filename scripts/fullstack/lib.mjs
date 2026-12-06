// Utilitários do teste ponta a ponta local (Worker real + D1 local + Chromium). Sem rede externa.
import {createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';
export const DIR=process.env.FS_DIR;
if(!DIR)throw Error('Use scripts/vertice_fullstack_local.mjs (define FS_DIR e FS_BASE).');
export const BASE=process.env.FS_BASE||'http://127.0.0.1:8799';
function b32(s){const a='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits=0,acc=0;const o=[];for(const c of s){acc=(acc<<5)|a.indexOf(c);bits+=5;if(bits>=8){bits-=8;o.push((acc>>>bits)&255);}}return Buffer.from(o);}
export function totp(secret,off=0){const ctr=Math.floor(Date.now()/30000)+off,b=Buffer.alloc(8);b.writeBigUInt64BE(BigInt(ctr));const m=createHmac('sha1',b32(secret)).update(b).digest(),o=m[19]&15;return String(((m.readUInt32BE(o)&0x7fffffff)%1e6)).padStart(6,'0');}
export const SECRET=()=>readFileSync(DIR+'/totp.secret','utf8').trim();
export const ADMIN_EMAIL='admin.teste@vertice.example';
export const ADMIN_PASSWORD='SenhaFicticia-2026-Teste';
// Registra erros de página, de console (exceto falhas de rede já cobertas pelo status) e respostas 5xx da API.
export function watch(page,errors,label){
 page.on('pageerror',e=>errors.push(label+' pageerror: '+e.message));
 page.on('console',m=>{if(m.type()==='error'&&!m.text().startsWith('Failed to load resource'))errors.push(label+' console: '+m.text());});
 page.on('response',r=>{if(r.url().includes('/api/')&&r.status()>=500)errors.push(label+' HTTP '+r.status()+' '+r.request().method()+' '+new URL(r.url()).pathname);});
}
