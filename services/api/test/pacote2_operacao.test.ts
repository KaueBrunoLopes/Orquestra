import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validOperatorPassword,MIN_OPERATOR_PASSWORD_LENGTH} from '../src/operatorPassword.ts';
import {hashPassword,verifyPassword} from '../src/crypto.ts';
import {pendingForTable} from '../../../apps/web/src/restaurante/tableWaits.ts';
import {waitTimeLabel} from '../../../apps/web/src/restaurante/waitTime.ts';

test('senha forte aceita Unicode e limita tamanho; rejeita segredos fracos e controle',()=>{
 assert.equal(validOperatorPassword('SenhaNova2026Segura'),true);
 assert.equal(validOperatorPassword('MinhaSenha-999987'),true);
 assert.equal(validOperatorPassword('CaféComLeite2026'),true);
 for(const candidate of ['senha123','semnumerolongaporfavor','123456789012345','Senha\nNova1234','S3nha',123,null,'A9'.repeat(70)]){
  assert.equal(validOperatorPassword(candidate),false,String(candidate).slice(0,25));
 }
});

test('regressão: senha com 12/13 caracteres deve falhar com erro de validação, nunca com 503 de criptografia',async()=>{
 assert.equal(MIN_OPERATOR_PASSWORD_LENGTH,14);
 const server=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
 const app=readFileSync(new URL('../../../apps/web/src/restaurante/Restaurante.tsx',import.meta.url),'utf8');
 const api=readFileSync(new URL('../../../apps/web/src/shared/api.ts',import.meta.url),'utf8');
 const weakIndex=server.indexOf("if(!validOperatorPassword(next))fail(422,'WEAK_NEW_PASSWORD')");
 const hashIndex=server.indexOf("const newHash=await hashPassword(next)");
 assert.ok(weakIndex>0&&hashIndex>weakIndex,'validar antes de gerar hash');
 assert.match(app,/Use ao menos 14 caracteres/);
 assert.equal((app.match(/minLength=\{14\} maxLength=\{128\}/g)||[]).length,2);
 assert.match(app,/newPassword\.length<14/);
 assert.match(api,/WEAK_NEW_PASSWORD:'Use uma senha de 14 a 128 caracteres/);
 for(const length of [12,13]){
  const password='A'+'1'.repeat(length-1);
  assert.equal(validOperatorPassword(password),false,'senha de '+length+' letras');
  await assert.rejects(hashPassword(password),/Password too short/);
 }
 const valid='A'+'1'.repeat(13);
 assert.equal(valid.length,14);
 assert.equal(validOperatorPassword(valid),true);
 const hashed=await hashPassword(valid);
 assert.match(hashed,/^pbkdf2-sha256:100000:/);
 assert.equal(await verifyPassword(valid,hashed),true);
 assert.equal(await verifyPassword('senha-incorreta',hashed),false);
});
 
test('segredos da alteração de senha são limpos em todos os caminhos, sem persistência no navegador',()=>{
 const app=readFileSync(new URL('../../../apps/web/src/restaurante/Restaurante.tsx',import.meta.url),'utf8');
 const clear=app.match(/function clearPasswordFields\(\)\{([^}]+)\}/)?.[1]||'';
 assert.match(clear,/setCurrentPassword\(''\)/);
 assert.match(clear,/setNewPassword\(''\)/);
 assert.match(clear,/setConfirmPassword\(''\)/);
 const handler=app.slice(app.indexOf('async function changePassword(e:React.FormEvent)'),app.indexOf('async function saveSettings('));
 assert.match(handler,/if\(newPassword!==confirmPassword\)\{\s*clearPasswordFields\(\);/);
 assert.match(handler,/if\(!await askConfirm\([^\n]+\)\)\{\s*clearPasswordFields\(\);return;/);
 assert.match(handler,/finally\{\s*[\s\S]*?clearPasswordFields\(\);setBusy\(false\);/);
 assert.match(app,/if\(key!=='settings'\)clearPasswordFields\(\)/);
 assert.match(app,/async function logout\(\)\{[\s\S]*?finally\{clearPasswordFields\(\)/);
 assert.match(app,/useEffect\(\(\)=>\{if\(auth===false\)clearPasswordFields\(\);\},\[auth\]\)/);
 assert.match(app,/<form autoComplete="off" onSubmit=\{e=>void changePassword\(e\)\}>/);
 assert.match(app,/<label>Senha atual<input type="password" autoComplete="off" value=\{currentPassword\}/);
 assert.doesNotMatch(app,/(?:localStorage|sessionStorage|indexedDB)\.setItem\([^)]*Password/);
});

test('formulário de alteração de senha só monta sob pedido e rejeita autofill inicial',()=>{
 const app=readFileSync(new URL('../../../apps/web/src/restaurante/Restaurante.tsx',import.meta.url),'utf8');
 assert.match(app,/const \[passwordFormOpen,setPasswordFormOpen\]=useState\(false\)/);
 assert.match(app,/const \[currentPasswordUnlocked,setCurrentPasswordUnlocked\]=useState\(false\)/);
 assert.match(app,/function openPasswordForm\(\)\{[\s\S]*?clearPasswordFields\(\);[\s\S]*?setPasswordFormOpen\(true\);/);
 assert.match(app,/\{!passwordFormOpen\?<button type="button"[\s\S]*?onClick=\{openPasswordForm\}>Iniciar alteração de senha<\/button>:/);
 assert.match(app,/value=\{currentPassword\} readOnly=\{!currentPasswordUnlocked\}/);
 assert.match(app,/onFocus=\{e=>\{if\(!currentPasswordUnlocked\)\{e\.currentTarget\.value='';setCurrentPassword\(''\);setCurrentPasswordUnlocked\(true\);\}\}\}/);
 assert.match(app,/onChange=\{e=>\{if\(currentPasswordUnlocked\)setCurrentPassword\(e\.target\.value\);else e\.currentTarget\.value='';\}\}/);
 assert.match(app,/onClick=\{clearPasswordFields\}>Cancelar alteração<\/button>/);
 assert.match(app,/setCurrentPasswordUnlocked\(false\);setPasswordFormOpen\(false\);/);
 assert.match(app,/disabled=\{busy\|\|!currentPasswordUnlocked\|\|!currentPassword/);
 // O login de acesso operacional deve continuar compatível com gerenciadores de senhas.
 assert.match(app,/Senha<input type="password" autoComplete="current-password" value=\{password\}/);
});

test('contadores dos cards consideram somente chamadas pendentes da mesa correta por tipo',()=>{
 const start='2026-11-20T12:00:00.000Z',now=Date.parse(start)+81_000;
 const requests=[
  {id:'req1',table_id:'tbl_a',table_label:'A',type:'WAITER' as const,created_at:start},
  {id:'req2',table_id:'tbl_a',table_label:'A',type:'BILL' as const,created_at:'2026-11-20T12:00:20.000Z'},
  {id:'req3',table_id:'tbl_b',table_label:'B',type:'WAITER' as const,created_at:'2026-11-20T12:00:40.000Z'}
 ];
 const a=pendingForTable('tbl_a',requests),b=pendingForTable('tbl_b',requests);
 assert.deepEqual(a.map(r=>r.id),['req2','req1']);
 assert.deepEqual(b.map(r=>r.id),['req3']);
 assert.deepEqual(pendingForTable('tbl_c',requests),[]);
 assert.equal(waitTimeLabel(a[0].created_at,now),'Aguardando há 1 min 01 s');
 assert.equal(waitTimeLabel(a[1].created_at,now),'Aguardando há 1 min 21 s');
 assert.equal(waitTimeLabel(b[0].created_at,now),'Aguardando há 41 s');
});

test('painéis e API do pacote 2 mantêm segurança e reuso do estado existente',()=>{
 const app=readFileSync(new URL('../../../apps/web/src/restaurante/Restaurante.tsx',import.meta.url),'utf8');
 const admin=readFileSync(new URL('../../../apps/web/src/admin/Admin.tsx',import.meta.url),'utf8');
 const server=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
 assert.match(app,/pendingForTable\(t\.id,data\.pendingRequests\)/);
 assert.match(app,/waitTimeLabel\(r\.created_at,clockMs\+serverOffsetMs\.current\)/);
 assert.match(app,/currentPassword,newPassword,confirmPassword/);
 assert.match(app,/restaurant\/sessions\/revoke-others/);
 assert.match(admin,/Auditoria administrativa/);
 assert.match(admin,/admin\/audit-logs/);
 assert.match(server,/validOperatorPassword\(next\)/);
 assert.match(server,/PASSWORD_UPDATE_CONFLICT/);
 assert.match(server,/OPERATOR_PASSWORD_CHANGED/);
 assert.match(server,/OTHER_SESSIONS_REVOKED/);
 assert.match(server,/const admin=await adminAuth\(req,db\)/);
 assert.doesNotMatch(server.slice(server.indexOf("if(m==='GET'&&p==='/api/v1/admin/audit-logs')")),/SELECT \* FROM audit_logs/);
});
