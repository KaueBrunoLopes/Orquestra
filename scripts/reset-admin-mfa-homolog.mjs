/**
 * Recuperacao local excepcional do primeiro MFA em homologacao.
 * Gera novos TOTP + chave AES-256-GCM + codigos de recuperacao,
 * preservando conta e password_hash. NAO usa a chave antiga.
 * Nao rodar em producao. Nao enviar arquivos gerados a terceiros.
 */
import {randomBytes,webcrypto} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

const email=process.env.TOORU_ADMIN_EMAIL?.trim().toLowerCase();
if(!email||!/^[^\s@']+@[^\s@']+\.[^\s@']+$/.test(email)){
  console.error('Informe o e-mail do administrador existente em TOORU_ADMIN_EMAIL.');
  process.exitCode=1;
}else{
  const b64=(buf)=>Buffer.from(buf).toString('base64url');
  const quote=(s)=>"'"+String(s).replaceAll("'","''")+"'";
  const base32=(bytes)=>{
    const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    let buffer=0,bits=0,result='';
    for(const b of bytes){
      buffer=(buffer<<8)|b;bits+=8;
      while(bits>=5){bits-=5;result+=alphabet[(buffer>>>bits)&31];}
    }
    if(bits)result+=alphabet[(buffer<<(5-bits))&31];
    return result;
  };

  const keyBytes=randomBytes(32),keyText=b64(keyBytes);
  const totp=base32(randomBytes(20)); // 32 caracteres RFC4648 Base32, sem padding
  const iv=randomBytes(12);
  const cryptoKey=await webcrypto.subtle.importKey('raw',keyBytes,'AES-GCM',false,['encrypt']);
  const ciphertext=await webcrypto.subtle.encrypt({name:'AES-GCM',iv},cryptoKey,new TextEncoder().encode(totp));
  const totpEncrypted=b64(iv)+'.'+b64(ciphertext);
  if(keyText.length!==43||totp.length!==32||totpEncrypted.length!==81)throw Error('ERRO_INTERNO_FORMATO');

  const recoveryCodes=Array.from({length:10},()=>randomBytes(12).toString('hex').toUpperCase());
  const digest=async(code)=>Buffer.from(await webcrypto.subtle.digest('SHA-256',new TextEncoder().encode(code))).toString('hex');
  const digests=await Promise.all(recoveryCodes.map(digest));
  const match="email_normalized="+quote(email)+" AND status='ACTIVE'";
  const at=new Date().toISOString();
  const sql=[
    '-- CONFIDENCIAL / ORQUESTRA HOMOLOGACAO / NUNCA VERSIONAR',
    'UPDATE admin_accounts SET totp_secret_enc='+quote(totpEncrypted)+',totp_last_step=-1 WHERE '+match+';',
    "DELETE FROM admin_recovery_codes WHERE admin_id IN (SELECT id FROM admin_accounts WHERE "+match+');',
    ...digests.map(d=>"INSERT INTO admin_recovery_codes(admin_id,code_digest) SELECT id,"+quote(d)+" FROM admin_accounts WHERE "+match+';'),
    'UPDATE admin_sessions SET revoked_at='+quote(at)+' WHERE admin_id IN (SELECT id FROM admin_accounts WHERE '+match+") AND revoked_at IS NULL;",
    ''
  ].join('\n');

  const dir=join('.wrangler','mfa-recovery');
  mkdirSync(dir,{recursive:true,mode:0o700});
  const sqlPath=join(dir,'admin-mfa-reset.local.sql');
  const secretPath=join(dir,'admin-mfa-secret.local.json');
  const guidePath=join(dir,'admin-mfa-private.local.txt');
  const humanCode=(hex)=>'ORQ-'+hex.match(/.{1,6}/g).join('-');
  const guide=[
    'ORQUESTRA HOMOLOGACAO - CREDENCIAIS PRIVADAS DO MFA',
    'Guarde no seu gerenciador de senhas; nao envie estas informacoes a chats ou repositorios.',
    'ATENCAO: o reset invalida os codigos MFA anteriores e todas as sessoes administrativas.',
    '',
    'Nome no Google Authenticator: Orquestra TOORU',
    'Chave para Google/Microsoft Authenticator (Base32 de 32 caracteres):',
    totp,
    'Tipo de chave: baseada em tempo, 6 digitos, 30 segundos.',
    '',
    'Chave AES do Worker (NAO colocar no Authenticator):',
    keyText,
    '',
    'Novos codigos de recuperacao de uso unico:',
    ...recoveryCodes.map(humanCode),
    '',
    'Apos salvar no gerenciador, apague os arquivos locais privados.',
    ''
  ].join('\n');
  // Arquivos locais protegidos por .gitignore (.wrangler/), nunca transmitir via chat.
  for(const [path,data] of [
    [sqlPath,sql],
    [secretPath,JSON.stringify({ADMIN_ENCRYPTION_KEY:keyText})+'\n'],
    [guidePath,guide]
  ])writeFileSync(path,data,{flag:'wx',mode:0o600});
  console.log('Preparados 3 arquivos locais privados em .wrangler/mfa-recovery/');
  console.log('Abra SOMENTE no seu computador o arquivo admin-mfa-private.local.txt.');
  console.log('Nenhuma chave ou codigo foi exibido no terminal.');
}
