import test from 'node:test';
import assert from 'node:assert/strict';
import {digest,hashPassword,verifyPassword,randomToken,verifyTotp} from '../src/crypto.ts';

test('tokens são não triviais, variáveis e têm digests determinísticos',async()=>{
 const a=randomToken(),b=randomToken();assert.notEqual(a,b);assert.ok(a.length>=40);assert.equal(await digest(a),await digest(a));
});
test('senha forte pode ser verificada e senha errada é rejeitada',async()=>{
 const hash=await hashPassword('senha-forte-testes-2026',200000);
 assert.equal(await verifyPassword('senha-forte-testes-2026',hash),true);
 assert.equal(await verifyPassword('senha-invalida-testes',hash),false);
});
test('TOTP RFC6238 SHA1 verifica código conhecido no passo esperado',async()=>{
 // Secret ASCII "12345678901234567890" em Base32, RFC 6238, timestamp 59s; 8 dígitos 94287082 -> 6 dígitos 287082
 const step=await verifyTotp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ','287082',59_000);
 assert.equal(step,1);
 assert.equal(await verifyTotp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ','111111',59_000),null);
});
