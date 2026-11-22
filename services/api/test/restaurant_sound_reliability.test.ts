import test from 'node:test';
import assert from 'node:assert/strict';
import {hasNewPendingRequests,type Dashboard} from '../../../apps/web/src/restaurante/live.ts';
import {RestaurantNotificationSound} from '../../../apps/web/src/restaurante/sound.ts';

function snapshot(version:number,ids:string[]):Dashboard{
 return {
  restaurant:'Restaurante Ficticio',snapshotVersion:version,
  pendingRequests:ids.map(id=>({id,table_id:'mesa_1',table_label:'Mesa 1',type:'WAITER',created_at:'2026-11-21T18:00:00Z'})),
  tables:[],expiresAt:'2026-11-23T18:00:00Z',serverTime:'2026-11-21T18:00:00Z'
 };
}

test('novo chamado recuperado apos queda WS soa uma vez, sem replay de antigos',()=>{
 assert.equal(hasNewPendingRequests(null,snapshot(3,['antigo'])),false,'primeiro carregamento silencioso');
 const before=snapshot(3,['antigo']);
 const after=snapshot(5,['antigo','novo']);
 assert.equal(hasNewPendingRequests(before,after),true,'chamado novo recuperado via HTTP');
 assert.equal(hasNewPendingRequests(after,after),false,'repeticao do mesmo snapshot');
 assert.equal(hasNewPendingRequests(after,snapshot(4,['antigo','novo'])),false,'snapshot atrasado');
 assert.equal(hasNewPendingRequests(after,snapshot(6,['novo'])),false,'atendimento de antigo nao toca');
 assert.equal(hasNewPendingRequests(after,snapshot(7,['novo','conta'])),true,'chamado novo com outro pendente');
});

test('AudioContext reutilizado, retomado apos suspensao e fechado ao desmontar',async()=>{
 const previous=(globalThis as {window?:unknown}).window;
 const instances:FakeContext[]=[];
 class FakeContext {
  state:'suspended'|'running'|'closed'='suspended';
  currentTime=15;
  readonly destination={};
  resumes=0;oscillators=0;
  constructor(){instances.push(this);}
  async resume(){this.resumes++;this.state='running';}
  async close(){this.state='closed';}
  createOscillator(){
   this.oscillators++;
   return {type:'sine',frequency:{value:0},onended:null as (()=>void)|null,
    connect:(target:unknown)=>target,start:(_at:number)=>{},stop:(_at:number)=>{},disconnect:()=>{}};
  }
  createGain(){
   return {gain:{setValueAtTime:(_volume:number,_at:number)=>{},exponentialRampToValueAtTime:(_volume:number,_at:number)=>{}},
    connect:(target:unknown)=>target,disconnect:()=>{}};
  }
 }
 try{
  (globalThis as {window?:unknown}).window={AudioContext:FakeContext};
  const sound=new RestaurantNotificationSound();
  assert.equal(await sound.play('soft'),false,'sem gesto nao tocar');
  assert.equal(await sound.unlock(),true,'gesto ativa AudioContext');
  assert.equal(sound.ready,true);
  assert.equal(await sound.play('soft'),true);
  assert.equal(await sound.play('classic'),true);
  assert.equal(instances.length,1,'nao criar AudioContext por chamado');
  assert.equal(instances[0].oscillators,2);
  instances[0].state='suspended';
  assert.equal(await sound.play('discreet'),true,'retomar som quando aba voltar');
  assert.equal(instances[0].resumes,2,'uma liberacao e uma retomada');
  assert.equal(instances[0].oscillators,3);
  await sound.close();
  assert.equal(instances[0].state,'closed');
  assert.equal(sound.ready,false);
 }finally{
  if(previous===undefined)delete (globalThis as {window?:unknown}).window;
  else (globalThis as {window?:unknown}).window=previous;
 }
});

test('falha de permissao do navegador nao e confundida com audio habilitado',async()=>{
 const previous=(globalThis as {window?:unknown}).window;
 class BlockedContext{
  state:'suspended'|'running'='suspended';
  async resume(){throw Error('autoplay bloqueado');}
 }
 try{
  (globalThis as {window?:unknown}).window={AudioContext:BlockedContext};
  const sound=new RestaurantNotificationSound();
  assert.equal(await sound.unlock(),false);
  assert.equal(sound.ready,false);
  assert.equal(await sound.play('soft'),false);
 }finally{
  if(previous===undefined)delete (globalThis as {window?:unknown}).window;
  else (globalThis as {window?:unknown}).window=previous;
 }
});
