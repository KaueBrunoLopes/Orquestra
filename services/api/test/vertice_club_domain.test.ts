/** Clube de Benefícios: regras puras (lotes, vencimento, ordem de consumo, plano de operação). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {addMonths,availableNow,createRedeemCode,expiringSoon,localDay,normalizeClubSettings,normalizeReward,planOperation,pointsForAmount,replayLedger,rulesChanged,whatsappRedeemUrl,type LedgerEntry} from '../src/domain/verticeClub.ts';

const e=(seq:number,kind:LedgerEntry['kind'],points:number,delta:number,occurredAt:string,expiresAt:string|null=null,reversalOf:string|null=null):LedgerEntry=>({id:'vcl_'+seq,seq,kind,points,delta,occurredAt,expiresAt,reversalOf});

test('pontos por valor arredondam para baixo e respeitam limites',()=>{
 assert.equal(pointsForAmount(8000,1),80);
 assert.equal(pointsForAmount(4599,1),45);
 assert.equal(pointsForAmount(1050,2),21);
 assert.equal(pointsForAmount(99,1),0);
 assert.equal(pointsForAmount(0,1),0);
 assert.equal(pointsForAmount(10_000_001,1),0);
});
test('validade por meses de calendário e dia local do restaurante',()=>{
 assert.equal(addMonths('2026-01-31T12:00:00.000Z',1),'2026-02-28T12:00:00.000Z');
 assert.equal(addMonths('2026-12-06T02:00:00.000Z',12),'2027-12-06T02:00:00.000Z');
 assert.equal(localDay('2026-12-06T02:00:00.000Z','America/Sao_Paulo'),'2026-12-05');
});
test('resgate gasta primeiro o lote que vence antes; vencimento baixa só o que sobrou',()=>{
 const ledger=[
  e(1,'EARN',80,80,'2026-01-01T00:00:00.000Z','2026-06-01T00:00:00.000Z'),
  e(2,'EARN',45,45,'2026-02-01T00:00:00.000Z','2026-07-01T00:00:00.000Z'),
  e(3,'REDEEM',50,-50,'2026-03-01T00:00:00.000Z')
 ];
 const state=replayLedger(ledger);
 assert.equal(state.balance,75);
 assert.deepEqual(state.lots.map(l=>[l.id,l.remaining]),[['vcl_1',30],['vcl_2',45]]);
 assert.equal(availableNow(state,'2026-06-02T00:00:00.000Z'),45);
 assert.deepEqual(expiringSoon(state,'2026-05-10T00:00:00.000Z'),{points:30,date:'2026-06-01T00:00:00.000Z'});
 const plan=planOperation(state,'2026-06-02T00:00:00.000Z',{kind:'REDEEM',points:40});
 assert.deepEqual(plan.entries.map(x=>[x.kind,x.points,x.delta,x.seq,x.balanceAfter]),[['EXPIRE',30,-30,4,45],['REDEEM',40,-40,5,5]]);
 assert.throws(()=>planOperation(state,'2026-06-02T00:00:00.000Z',{kind:'REDEEM',points:46}),/CLUB_INSUFFICIENT_POINTS/);
 // O livro com as linhas planejadas reconstrói o mesmo estado.
 const replayed=replayLedger([...ledger,e(4,'EXPIRE',30,-30,'2026-06-02T00:00:00.000Z'),e(5,'REDEEM',40,-40,'2026-06-02T00:00:00.000Z')]);
 assert.equal(replayed.balance,5);
});
test('desfazer crédito só se o lote estiver intacto; desfazer resgate devolve pontos',()=>{
 const ledger=[e(1,'EARN',80,80,'2026-01-01T00:00:00.000Z','2027-01-01T00:00:00.000Z'),e(2,'REDEEM',50,-50,'2026-01-02T00:00:00.000Z')];
 const state=replayLedger(ledger);
 assert.throws(()=>planOperation(state,'2026-01-03T00:00:00.000Z',{kind:'REVERSAL',points:80,reversesEarn:{id:'vcl_1'}}),/CLUB_POINTS_ALREADY_USED/);
 const back=planOperation(state,'2026-01-03T00:00:00.000Z',{kind:'REVERSAL',points:50,expiresAt:'2027-01-03T00:00:00.000Z'});
 assert.equal(back.final.balance,80);
 const after=replayLedger([...ledger,{...e(3,'REVERSAL',50,50,'2026-01-03T00:00:00.000Z','2027-01-03T00:00:00.000Z','vcl_2')}]);
 assert.equal(after.balance,80);
});
test('livro incoerente é recusado (lacuna, saldo negativo, vencimento divergente)',()=>{
 assert.throws(()=>replayLedger([e(2,'EARN',10,10,'2026-01-01T00:00:00.000Z','2027-01-01T00:00:00.000Z')]),/GAP/);
 assert.throws(()=>replayLedger([e(1,'REDEEM',10,-10,'2026-01-01T00:00:00.000Z')]),/NEGATIVE/);
 assert.throws(()=>replayLedger([e(1,'EARN',10,10,'2026-01-01T00:00:00.000Z','2026-02-01T00:00:00.000Z'),e(2,'EXPIRE',5,-5,'2026-03-01T00:00:00.000Z')]),/EXPIRE/);
});
test('validações de regras, recompensa, código e link do WhatsApp',()=>{
 const base={active:true,programName:'Clube Sabor',earnMode:'AMOUNT',pointsPerReal:1,visitPoints:10,validityMonths:12,rulesNote:''};
 assert.ok(normalizeClubSettings(base));
 assert.equal(normalizeClubSettings({...base,pointsPerReal:0}),null);
 assert.equal(normalizeClubSettings({...base,programName:'<b>'}),null);
 assert.equal(rulesChanged(base as any,{...base,active:false} as any),false);
 assert.equal(rulesChanged(base as any,{...base,pointsPerReal:2} as any),true);
 assert.equal(normalizeReward({name:'X',description:'',pointsCost:10,active:true}),null);
 assert.ok(normalizeReward({name:'Café',description:'',pointsCost:10,active:true}));
 for(let i=0;i<50;i++)assert.match(createRedeemCode(),/^\d{6}$/);
 const url=whatsappRedeemUrl('+5511988887777','Clube Sabor','Café','123456');
 assert.match(url,/^https:\/\/wa\.me\/5511988887777\?text=/);
 assert.match(decodeURIComponent(url),/é 123456\./);
});
