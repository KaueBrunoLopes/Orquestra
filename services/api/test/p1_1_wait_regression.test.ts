import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {clientSessionRevocationCode} from '../src/domain.ts';
import {serverClockOffset,waitTimeLabel} from '../../../apps/web/src/restaurante/waitTime.ts';
import {waiterStatusMessage,serviceStatusMessage} from '../../../apps/web/src/cliente/waiterFeedback.ts';

test('suspensão e bloqueio reversível exigem nova sessão, sem confundir com encerramento',()=>{
 for(const reason of ['TABLE_BLOCKED','TABLE_DISABLED','RESTAURANT_SUSPENDED']){
  assert.equal(clientSessionRevocationCode(reason),'CLIENT_SESSION_TAG_BLOCKED',reason);
 }
 for(const reason of ['TABLE_MANUALLY_RELEASED','BILL_COMPLETED','ACCESS_RESET',null]){
  assert.equal(clientSessionRevocationCode(reason),'CLIENT_SESSION_REVOKED',String(reason));
 }
});

test('mensagem de garçom é partilhada pela ocupação, sem criar outra solicitação',()=>{
 assert.equal(waiterStatusMessage(false,false),'');
 assert.equal(waiterStatusMessage(false,true,'texto antigo'),'');
 assert.equal(waiterStatusMessage(true,false),'Esta mesa já chamou o garçom. Nossa equipe foi avisada e logo irá até vocês.');
 assert.equal(waiterStatusMessage(true,true),'Garçom solicitado! Nossa equipe já foi avisada e logo irá até a mesa.');
 assert.equal(waiterStatusMessage(true,true,'Esta mesa já chamou o garçom.'),'Esta mesa já chamou o garçom.');
});

test('contador de espera usa horário do servidor e nunca fica negativo',()=>{
 const start='2026-11-20T12:00:00.000Z',instant=Date.parse(start);
 assert.equal(waitTimeLabel(start,instant-3000),'Aguardando há 0 s');
 assert.equal(waitTimeLabel(start,instant+45_000),'Aguardando há 45 s');
 assert.equal(waitTimeLabel(start,instant+65_000),'Aguardando há 1 min 05 s');
 assert.equal(waitTimeLabel(start,instant+3_730_000),'Aguardando há 1 h 2 min');
 assert.equal(waitTimeLabel('invalid',instant),'Tempo indisponível');
 assert.equal(waitTimeLabel(start,Number.NaN),'Tempo indisponível');
 assert.equal(serverClockOffset(start,instant-30_000),30_000);
 assert.equal(serverClockOffset('bad',instant),0);
});

test('títulos distintos nas rotas, sem alterar CSS/identidade visual',()=>{
 const main=readFileSync(new URL('../../../apps/web/src/main.tsx',import.meta.url),'utf8');
 assert.match(main,/Orquestra Restaurante \| Administração TOORU/);
 assert.match(main,/Orquestra Restaurante \| Painel do restaurante/);
 assert.match(main,/Orquestra Restaurante \| Atendimento/);
});

test('recuperação NFC não conserva abertura eternamente em andamento',()=>{
 const client=readFileSync(new URL('../../../apps/web/src/cliente/Cliente.tsx',import.meta.url),'utf8');
 assert.match(client,/initialOpened\|\|opening\.current/);
 assert.match(client,/opening\.current=false;/);
 assert.match(client,/sessionGeneration\.current\+\+/);
 assert.match(client,/setUnavailable\(false\);setClosed\(false\)/);
 assert.match(client,/tablePending/);
});

test('garçom e conta têm bloqueio visual independente em toda tag após conhecer estado da mesa',()=>{
 const client=readFileSync(new URL('../../../apps/web/src/cliente/Cliente.tsx',import.meta.url),'utf8');
 const source=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
 assert.match(client,/const interactive=ready&&!initialLoading&&!closed&&!unavailable;/);
 assert.match(client,/disabled=\{!interactive\|\|!online\|\|!!busy\|\|!statusKnown\|\|tablePending\.WAITER\|\|hasPending\('WAITER'\)\}/);
 assert.match(client,/disabled=\{!interactive\|\|!online\|\|!!busy\|\|!statusKnown\|\|tablePending\.BILL\|\|hasPending\('BILL'\)\}/);
 assert.match(client,/if\(!ready\|\|!online\|\|busy\|\|!statusKnown\|\|tablePending\[type\]\)return/);
 assert.match(client,/setInterval\(refresh,10_000\)/);
 assert.match(source,/WHERE restaurant_id=\? AND table_session_id=\? AND status='PENDING' AND type IN \('WAITER','BILL'\)/);
 assert.match(source,/tableWaiterPending:tablePending\.WAITER/);
 assert.match(source,/tablePending,tableWaiterPending/);
});

test('avisos distinguem solicitações pessoais e coletivas para as duas funções',()=>{
 assert.equal(serviceStatusMessage('WAITER',true,true),'Garçom solicitado! Nossa equipe já foi avisada e logo irá até a mesa.');
 assert.equal(serviceStatusMessage('WAITER',true,false),'Esta mesa já chamou o garçom. Nossa equipe foi avisada e logo irá até vocês.');
 assert.equal(serviceStatusMessage('BILL',true,true),'Conta solicitada! Nossa equipe já foi avisada e logo levará a conta.');
 assert.equal(serviceStatusMessage('BILL',true,false),'Esta mesa já pediu a conta. Nossa equipe foi avisada e logo a levará.');
 assert.equal(serviceStatusMessage('BILL',false,true,'mensagem antiga'),'');
 assert.equal(serviceStatusMessage('BILL',true,true,'Conta compartilhada.'),'Conta compartilhada.');
});
