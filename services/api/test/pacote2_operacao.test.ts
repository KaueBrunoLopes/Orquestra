import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validOperatorPassword} from '../src/operatorPassword.ts';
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
