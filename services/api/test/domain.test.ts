import test from 'node:test';
import assert from 'node:assert/strict';
import {canPurge,clientSessionRevocationCode,monthKey,purgeCutoff,sortPending,csvRows,immutableTagUrl,safeMonth} from '../src/domain.ts';

test('NFC mantém exatamente a mesma URL pública para o mesmo identificador',()=>{
 const id='XyZo1324567890_token_2026';
 assert.equal(immutableTagUrl('https://nfc.tooru.example',id),immutableTagUrl('https://nfc.tooru.example/',id));
});
test('mês é calculado no fuso do restaurante, não no servidor UTC',()=>{
 const instant=new Date('2027-02-01T01:00:00Z');
 assert.equal(monthKey(instant,'America/Sao_Paulo'),'2027-01');
 assert.equal(monthKey(instant,'UTC'),'2027-02');
});
test('antes do dia 5 mantém janeiro; em 5 às 03h local torna janeiro elegível',()=>{
 assert.equal(purgeCutoff(new Date('2027-02-05T05:59:59Z'),'America/Sao_Paulo'),'2027-01');
 assert.equal(purgeCutoff(new Date('2027-02-05T06:00:00Z'),'America/Sao_Paulo'),'2027-02');
 assert.equal(canPurge('2027-01','ATTENDED','2027-02'),true);
 assert.equal(canPurge('2027-01','CLOSED','2027-02'),true);
 assert.equal(canPurge('2027-01','PENDING','2027-02'),false);
 assert.equal(canPurge('2027-02','ATTENDED','2027-02'),false);
});
test('expurgo após ano novo e fevereiro bissexto',()=>{
 assert.equal(purgeCutoff(new Date('2028-01-05T06:00:00Z'),'America/Sao_Paulo'),'2028-01');
 assert.equal(purgeCutoff(new Date('2028-03-05T06:00:00Z'),'America/Sao_Paulo'),'2028-03');
 assert.equal(monthKey(new Date('2028-02-29T12:00:00Z'),'America/Sao_Paulo'),'2028-02');
});
test('conta tem prioridade e respeita FIFO dentro de cada categoria',()=>{
 const input=[{id:'w1',type:'WAITER' as const,created_at:'2027-01-01T11:00:00Z'},{id:'b2',type:'BILL' as const,created_at:'2027-01-01T12:00:00Z'},{id:'b1',type:'BILL' as const,created_at:'2027-01-01T10:00:00Z'}];
 assert.deepEqual(sortPending(input).map(x=>x.id),['b1','b2','w1']);
});
test('CSV protege fórmulas, aspas e linhas suspeitas',()=>{
 const csv=csvRows([{mesa:'=1+1',tipo:'WAITER',note:'"teste"'},{mesa:'\t+CMD',tipo:'BILL',note:'ok'}],['mesa','tipo','note']);
 assert.match(csv,/"'=1\+1"/);assert.match(csv,/"'\t\+CMD"/);assert.match(csv,/"""teste"""/);
 assert.ok(csv.startsWith('\ufeff'));
});
test('formato de mês é estrito',()=>{
 assert.equal(safeMonth('2027-02'),true);assert.equal(safeMonth('2027-13'),false);assert.equal(safeMonth('2027-2'),false);
});

test('bloqueio temporário da tag permite reabrir sessão; liberação manual exige novo NFC',()=>{
 assert.equal(clientSessionRevocationCode('TABLE_BLOCKED'),'CLIENT_SESSION_TAG_BLOCKED');
 assert.equal(clientSessionRevocationCode('TABLE_MANUALLY_RELEASED'),'CLIENT_SESSION_REVOKED');
 assert.equal(clientSessionRevocationCode('BILL_COMPLETED'),'CLIENT_SESSION_REVOKED');
 assert.equal(clientSessionRevocationCode('ACCESS_RESET'),'CLIENT_SESSION_REVOKED');
 assert.equal(clientSessionRevocationCode(null),'CLIENT_SESSION_REVOKED');
});
