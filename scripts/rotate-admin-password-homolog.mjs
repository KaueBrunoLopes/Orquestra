/** Atualiza SOMENTE o hash da senha do administrador de homologacao,
 * mantendo o MFA, codigos de recuperacao e outros registros intactos.
 * Gere e importe o arquivo somente no D1 ORQUESTRA de homologacao.
 * NUNCA envie este SQL ao GitHub ou ao chat.
 */
import {randomBytes,webcrypto} from 'node:crypto';
import {writeFileSync} from 'node:fs';

const email=process.env.TOORU_ADMIN_EMAIL?.trim().toLowerCase();
const password=process.env.TOORU_ADMIN_PASSWORD;
if(!email||!/^\S+@\S+\.\S+$/.test(email)||!password||password.length<14){
  console.error('Informe TOORU_ADMIN_EMAIL e TOORU_ADMIN_PASSWORD com no minimo 14 caracteres.');
  process.exitCode=1;
}else{
  const salt=randomBytes(16);
  const key=await webcrypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
  const bits=new Uint8Array(await webcrypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:100000},key,256));
  const hash=['pbkdf2-sha256','100000',salt.toString('base64url'),Buffer.from(bits).toString('base64url')].join(':');
  const quote=(x)=>"'"+String(x).replaceAll("'","''")+"'";
  // O WHERE restringe a operacao a UMA conta ativa com o antigo esquema de 310k.
  const sql=`-- ARQUIVO PRIVADO: APAGAR APOS IMPORTACAO NA HOMOLOGACAO\nUPDATE admin_accounts SET password_hash=${quote(hash)} WHERE email_normalized=${quote(email)} AND status='ACTIVE' AND password_hash LIKE 'pbkdf2-sha256:310000:%';\n`;
  const output='rotate-admin-password.homolog.local.sql';
  writeFileSync(output,sql,{mode:0o600,flag:'wx'});
  console.log('SQL local criado para atualizacao de senha do administrador de homologacao.');
  console.log('Nao compartilhe nem versione o arquivo. Importe apenas no D1 de homologacao.');
}
