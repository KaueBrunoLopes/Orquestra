import test from 'node:test';
import assert from 'node:assert/strict';
import {encryptBackup,decryptBackup,manifestFor,sha256} from './backup-crypto.ts';
const pass='0123456789abcdefghij';
test('TOORUBK1: frase de 20 caracteres, AES-GCM autenticado, scrypt e sal aleatorio',()=>{
 const plain=Buffer.from('INSERT INTO "restaurants" VALUES(1);\n');
 const enc=encryptBackup(plain,pass);
 assert.equal(enc.subarray(0,8).toString(),'TOORUBK1');
 assert.deepEqual(decryptBackup(enc,pass),plain);
 assert.throws(()=>encryptBackup(plain,pass.slice(1)),/20/);
 assert.throws(()=>decryptBackup(enc,pass+'x'));
 for(const i of [0,8,24,36,52,enc.length-1]){const tampered=Buffer.from(enc);tampered[i]^=1;assert.throws(()=>decryptBackup(tampered,pass));}
 assert.notDeepEqual(encryptBackup(plain,pass),enc);
 const m=manifestFor(plain,enc,'d1.enc');assert.equal(m.encryptedSha256,sha256(enc));assert.equal(m.plainSha256,sha256(plain));assert.equal(m.rows.restaurants,1);
});
