import test from 'node:test';
import assert from 'node:assert/strict';
import {digest,hashPassword,verifyPassword,decryptTotp,randomToken,verifyTotp,normalizeRecoveryCode,createRecoveryCodes} from '../src/crypto.ts';

test('tokens são não triviais, variáveis e têm digests determinísticos',async()=>{
 const a=randomToken(),b=randomToken();assert.notEqual(a,b);assert.ok(a.length>=40);assert.equal(await digest(a),await digest(a));
});
test('senha forte pode ser verificada e senha errada é rejeitada',async()=>{
 const hash=await hashPassword('senha-forte-testes-2026');
 assert.equal(await verifyPassword('senha-forte-testes-2026',hash),true);
 assert.equal(await verifyPassword('senha-invalida-testes',hash),false);
});
test('TOTP RFC6238 SHA1 verifica código conhecido no passo esperado',async()=>{
 // Secret ASCII "12345678901234567890" em Base32, RFC 6238, timestamp 59s; 8 dígitos 94287082 -> 6 dígitos 287082
 const step=await verifyTotp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ','287082',59_000);
 assert.equal(step,1);
 assert.equal(await verifyTotp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ','111111',59_000),null);
});

test('códigos MFA de recuperação têm entropia alta, hashes distintos e formatação estável',async()=>{
 const first=await createRecoveryCodes(),second=await createRecoveryCodes();
 assert.equal(first.codes.length,10);
 assert.equal(new Set([...first.digests,...second.digests]).size,20);
 for(let i=0;i<first.codes.length;i++){
  const normalized=normalizeRecoveryCode(first.codes[i]);
  assert.match(normalized!,/^[A-F0-9]{24}$/);
  assert.equal(await digest(normalized!),first.digests[i]);
  assert.equal(normalizeRecoveryCode(first.codes[i].toLowerCase()),normalized);
 }
 assert.equal(normalizeRecoveryCode('ORQ-1234'),null);
 assert.equal(normalizeRecoveryCode('287082'),null);
 await assert.rejects(()=>createRecoveryCodes(0));
});

test('hash gerado obedece ao teto PBKDF2 do Cloudflare Workers',async()=>{
 const hash=await hashPassword('outra-senha-forte-de-teste-2026');
 assert.match(hash,/^pbkdf2-sha256:100000:/);
 assert.equal(await verifyPassword('outra-senha-forte-de-teste-2026',hash),true);
 await assert.rejects(()=>hashPassword('senha-forte-de-teste-2026',310000),/PBKDF2_WORKERS_ITERATION_LIMIT/);
 await assert.rejects(()=>hashPassword('curta'),/Password too short/);
});
test('hash legado 310k falha fechado sem chamar derivacao nao suportada',async()=>{
 const hash='pbkdf2-sha256:310000:AAAAAAAAAAAAAAAAAAAAAA:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
 assert.equal(await verifyPassword('senha-forte-de-teste-2026',hash),false);
});

test('descriptografia MFA valida formato sem expor segredos e tolera whitespace periférico',async()=>{
 const originalKey=crypto.getRandomValues(new Uint8Array(32));
 const keyString=Buffer.from(originalKey).toString('base64url');
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const key=await crypto.subtle.importKey('raw',originalKey,'AES-GCM',false,['encrypt']);
 const totpSecret='A'.repeat(32);
 const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(totpSecret)));
 const encrypted=Buffer.from(iv).toString('base64url')+'.'+Buffer.from(cipher).toString('base64url');
 assert.equal(encrypted.length,81);
 assert.equal(await decryptTotp(encrypted,keyString+'\r\n'),totpSecret);
 await assert.rejects(decryptTotp(encrypted,keyString+'!'),{name:'MfaKeyFormatError'});
 const wrongKey=Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
 await assert.rejects(decryptTotp(encrypted,wrongKey),{name:'MfaKeyMismatchError'});
 await assert.rejects(decryptTotp(encrypted.replace('.', '.*'),keyString),{name:'MfaCiphertextFormatError'});
});
