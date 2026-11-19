import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';

test('recuperacao MFA gera arquivos privados e cifra do formato da aplicacao',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'orq-mfa-test-'));
 try{
  const script=resolve('scripts/reset-admin-mfa-homolog.mjs');
  const email='conta-teste@example.org';
  const output=execFileSync(process.execPath,[script],{cwd:dir,env:{...process.env,TOORU_ADMIN_EMAIL:email},encoding:'utf8'});
  assert.match(output,/Nenhuma chave ou codigo foi exibido/);
  const base=join(dir,'.wrangler','mfa-recovery');
  const guide=readFileSync(join(base,'admin-mfa-private.local.txt'),'utf8');
  const sql=readFileSync(join(base,'admin-mfa-reset.local.sql'),'utf8');
  const data=JSON.parse(readFileSync(join(base,'admin-mfa-secret.local.json'),'utf8'));
  const key=data.ADMIN_ENCRYPTION_KEY;
  assert.match(key,/^[A-Za-z0-9_-]{43}$/);
  assert.ok(!output.includes(key));
  assert.ok(!sql.includes(key));
  const match=sql.match(/totp_secret_enc='([A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{64})'/);
  assert.ok(match);
  const encrypted=match[1];
  const [ivString,contentString]=encrypted.split('.');
  const secret=guide.match(/\n([A-Z2-7]{32})\nTipo de chave/);
  assert.ok(secret);
  assert.ok(!sql.includes(secret[1]));
  assert.ok(!output.includes(secret[1]));
  const cryptoKey=await crypto.subtle.importKey('raw',Buffer.from(key,'base64url'),'AES-GCM',false,['decrypt']);
  const plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv:Buffer.from(ivString,'base64url')},cryptoKey,Buffer.from(contentString,'base64url'));
  assert.equal(new TextDecoder().decode(plaintext),secret[1]);
  assert.equal((sql.match(/INSERT INTO admin_recovery_codes/g)||[]).length,10);
  assert.match(sql,/UPDATE admin_accounts SET totp_secret_enc=/);
  assert.match(sql,/UPDATE admin_sessions SET revoked_at=/);
  assert.ok(!sql.includes('password_hash='));
  assert.equal((guide.match(/ORQ-[A-F0-9]{6}-/g)||[]).length,10);
  // Se o usuario ja gerou, nao sobrescrever a chave/acesso local.
  assert.throws(()=>execFileSync(process.execPath,[script],{cwd:dir,env:{...process.env,TOORU_ADMIN_EMAIL:email}}));
 }finally{rmSync(dir,{recursive:true,force:true});}
});
