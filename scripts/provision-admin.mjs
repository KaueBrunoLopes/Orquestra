/** Gera SQL local para provisionamento manual de uma conta TOORU com TOTP.
 * Não envia credenciais para nenhuma rede. Não executar com senhas reais em CI.
 */
import {randomBytes,randomUUID,webcrypto} from 'node:crypto';
import {writeFileSync} from 'node:fs';
const enc=new TextEncoder();
const b64=x=>Buffer.from(x).toString('base64url');
const base32=bytes=>{const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits=0,buffer=0,out='';for(const b of bytes){buffer=(buffer<<8)|b;bits+=8;while(bits>=5){bits-=5;out+=alphabet[(buffer>>>bits)&31];}}if(bits)out+=alphabet[(buffer<<(5-bits))&31];return out;};
const quote=s=>"'"+String(s).replaceAll("'","''")+"'";
const email=process.env.TOORU_ADMIN_EMAIL?.trim().toLowerCase();
const password=process.env.TOORU_ADMIN_PASSWORD;
const key=process.env.TOORU_ADMIN_ENCRYPTION_KEY;
if(!email||!/^\S+@\S+\.\S+$/.test(email)||!password||password.length<14||!key||Buffer.from(key,'base64url').length!==32){
 console.error('Defina TOORU_ADMIN_EMAIL, TOORU_ADMIN_PASSWORD (>=14 caracteres) e TOORU_ADMIN_ENCRYPTION_KEY (base64url de 32 bytes).');
 process.exitCode=1;
}else{
 // Workers limita PBKDF2 a 100 mil iteracoes. Nao usar 310 mil em contas provisionadas para Workers.
 const salt=randomBytes(16),iterations=100000;
 const passwordKey=await webcrypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
 const pwdBits=new Uint8Array(await webcrypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations},passwordKey,256));
 const pwdHash=`pbkdf2-sha256:${iterations}:${b64(salt)}:${b64(pwdBits)}`;
 const secret=base32(randomBytes(20));const iv=randomBytes(12);
 const cryptoKey=await webcrypto.subtle.importKey('raw',Buffer.from(key,'base64url'),'AES-GCM',false,['encrypt']);
 const cipher=await webcrypto.subtle.encrypt({name:'AES-GCM',iv},cryptoKey,enc.encode(secret));
 const encrypted=`${b64(iv)}.${b64(Buffer.from(cipher))}`;
 const id=`adm_${randomUUID()}`;
 const codes=Array.from({length:10},()=>randomBytes(12).toString('hex').toUpperCase());
 const recoveryLines=[];
 for(const code of codes){
   const digest=Buffer.from(await webcrypto.subtle.digest('SHA-256',enc.encode(code))).toString('hex');
   recoveryLines.push(`INSERT INTO admin_recovery_codes(admin_id,code_digest) VALUES(${quote(id)},${quote(digest)});`);
 }
 const sql=`-- ARQUIVO PRIVADO: apague depois do provisionamento\nINSERT INTO admin_accounts(id,email_normalized,password_hash,status,totp_secret_enc,created_at) VALUES(${[id,email,pwdHash,'ACTIVE',encrypted,new Date().toISOString()].map(quote).join(',')});\n`+recoveryLines.join('\n')+'\n';
 writeFileSync('bootstrap-admin.local.sql',sql,{mode:0o600,flag:'wx'});
 console.log('SQL confidencial criado: bootstrap-admin.local.sql (NÃO versionar).');
 console.log('Configure o autenticador TOTP usando este segredo uma única vez e guarde-o fora do repositório:');
 console.log(secret);
 console.log('Códigos de recuperação de uso único (guarde offline e NÃO compartilhe):');
 for(const code of codes)console.log('ORQ-'+code.match(/.{1,6}/g).join('-'));
 console.log('A chave TOORU_ADMIN_ENCRYPTION_KEY deve ser salva como segredo do Worker.');
}
