import test from 'node:test';
import assert from 'node:assert/strict';
import {RestaurantHub} from '../src/hub.ts';
import type {Database,Prepared,HubState,Env} from '../src/platform.ts';

/** Testa o Durable Object real em memória; sem conexão Cloudflare ou D1 remoto. */
type Attachment={restaurantId:string;sessionId:string};
class SocketFixture {
 sent:string[]=[];
 closed:Array<{code:number;reason:string}>=[];
 failSend=false;
 attachment:unknown;
 constructor(attachment:unknown){this.attachment=attachment;}
 deserializeAttachment(){return this.attachment;}
 send(text:string){if(this.failSend)throw Error('offline');this.sent.push(text);}
 close(code:number,reason:string){this.closed.push({code,reason});}
}
class StateFixture implements HubState{
 sockets:SocketFixture[]=[];
 acceptWebSocket(socket:WebSocket){this.sockets.push(socket as unknown as SocketFixture);}
 getWebSockets(){return this.sockets as unknown as WebSocket[];}
}
class DbFixture implements Database{
 allowed=new Map<string,Set<string>>();
 reads=0;
 lastQuery='';
 lastArgs:unknown[]=[];
 prepare(query:string):Prepared{
  const self=this;
  let args:unknown[]=[];
  const p:Prepared={
   bind(...values){args=values;return p;},
   async all<T>(){
    self.reads++;self.lastQuery=query;self.lastArgs=[...args];
    assert.match(query,/JOIN restaurants r ON r.id=s.restaurant_id AND r.status='ACTIVE'/);
    assert.match(query,/s.revoked_at IS NULL AND s.expires_at>/);
    const rid=String(args[0]),allowed=self.allowed.get(rid)??new Set<string>();
    return {results:args.slice(2).filter(id=>allowed.has(String(id))).map(id=>({id})) as T[]};
   },
   async first<T>(){throw Error('unexpected first');},
   async run(){throw Error('unexpected write');}
  };
  return p;
 }
 async batch(){throw Error('unexpected batch');}
}
function fixture(){
 const db=new DbFixture();
 const state=new StateFixture();
 const env:Env={DB:db,ROOMS:{idFromName:s=>s,get:()=>({fetch:async()=>Response.json({ok:true})})},
  APP_ORIGIN:'https://orquestra-homolog.test',ENVIRONMENT:'homologation'};
 const hub=new RestaurantHub(state,env);
 const emit=(body:unknown)=>hub.fetch(new Request('https://internal/broadcast',{
  method:'POST',body:typeof body==='string'?body:JSON.stringify(body)}));
 const add=(restaurantId:string,sessionId:string,authorized=true)=>{
  const socket=new SocketFixture({restaurantId,sessionId} satisfies Attachment);
  state.sockets.push(socket);
  if(authorized){
   if(!db.allowed.has(restaurantId))db.allowed.set(restaurantId,new Set());
   db.allowed.get(restaurantId)!.add(sessionId);
  }
  return socket;
 };
 return {db,state,hub,emit,add};
}
async function delivered(r:Response){
 assert.equal(r.status,200);
 return (await r.json() as {delivered:number}).delivered;
}

test('4.2-D WS: dois operadores e múltiplas abas recebem o evento uma vez por socket',async()=>{
 const f=fixture();
 const a=f.add('rst_alpha','sess_a1');
 const aTab=f.add('rst_alpha','sess_a1');
 const b=f.add('rst_alpha','sess_a2');
 const payload={restaurantId:'rst_alpha',version:9,type:'REQUEST_CREATED',eventId:'evt_synthetic_9'};
 assert.equal(await delivered(await f.emit(payload)),3);
 assert.deepEqual([a.sent.length,aTab.sent.length,b.sent.length],[1,1,1]);
 assert.equal(JSON.parse(a.sent[0]).version,9);
 assert.equal(f.db.reads,1,'auth deve consultar D1 uma vez por broadcast, não por aba');
 assert.deepEqual(f.db.lastArgs.slice(2).sort(),['sess_a1','sess_a2']);
});
test('4.2-D WS: outro tenant jamais recebe evento, sessão cruzada fecha com 1008',async()=>{
 const f=fixture();
 const alpha=f.add('rst_alpha','sess_alpha');
 const beta=f.add('rst_beta','sess_beta');
 assert.equal(await delivered(await f.emit({restaurantId:'rst_alpha',version:1})),1);
 assert.equal(alpha.sent.length,1);
 assert.equal(beta.sent.length,0);
 assert.equal(beta.closed[0]?.code,1008);
 assert.deepEqual(f.db.lastArgs.slice(2),['sess_alpha']);
});
test('4.2-D WS: revogação de sessão impede entrega seguinte e nova sessão reconecta',async()=>{
 const f=fixture();
 const old=f.add('rst_alpha','sess_old');
 assert.equal(await delivered(await f.emit({restaurantId:'rst_alpha',version:1})),1);
 f.db.allowed.get('rst_alpha')!.delete('sess_old');
 assert.equal(await delivered(await f.emit({restaurantId:'rst_alpha',version:2})),0);
 assert.equal(old.sent.length,1);
 assert.equal(old.closed[0]?.code,1008);
 f.state.sockets=f.state.sockets.filter(s=>s!==old); // runtime remove socket encerrado
 const fresh=f.add('rst_alpha','sess_new');
 assert.equal(await delivered(await f.emit({restaurantId:'rst_alpha',version:3})),1);
 assert.deepEqual(fresh.sent.map(item=>JSON.parse(item).version),[3]);
});
test('4.2-D WS: desconexão durante send não derruba outro operador',async()=>{
 const f=fixture();
 const broken=f.add('rst_alpha','sess_bad');
 const healthy=f.add('rst_alpha','sess_good');
 broken.failSend=true;
 assert.equal(await delivered(await f.emit({restaurantId:'rst_alpha',version:10})),1);
 assert.equal(broken.closed[0]?.code,1011);
 assert.equal(healthy.sent.length,1);
});
test('4.2-D WS: attachment inválido e sessionId ausente fecham sem entrega',async()=>{
 const f=fixture();
 const malformed=new SocketFixture(null);
 const missing=new SocketFixture({restaurantId:'rst_alpha'});
 f.state.sockets.push(malformed,missing);
 assert.equal(await delivered(await f.emit({restaurantId:'rst_alpha',version:2})),0);
 assert.deepEqual([malformed.closed[0]?.code,missing.closed[0]?.code],[1008,1008]);
 assert.equal(f.db.reads,0);
});
test('4.2-D WS: payload inválido e ausência de sockets não criam consultas D1',async()=>{
 const f=fixture();
 assert.equal((await f.emit('{broken')).status,400);
 assert.equal((await f.emit({type:'REQUEST_CREATED'})).status,400);
 assert.equal(await delivered(await f.emit({restaurantId:'rst_alpha',version:1})),0);
 assert.equal(f.db.reads,0);
});
test('4.2-D WS: heartbeat responde pong, erro exige encerramento e reconexão',()=>{
 const f=fixture();const socket=f.add('rst_alpha','sess_a');
 f.hub.webSocketMessage(socket as unknown as WebSocket,'ping');
 assert.deepEqual(socket.sent,['pong']);
 f.hub.webSocketError(socket as unknown as WebSocket);
 assert.equal(socket.closed[0]?.code,1011);
});
test('4.2-D WS: fanout limitado de 8 restaurantes, 48 abas, 12 ondas (sem rede)',async()=>{
 const groups=Array.from({length:8},(_,t)=>{
  const f=fixture();const rid='rst_load_'+t;
  const sockets=Array.from({length:6},(_,i)=>f.add(rid,'sess_'+t+'_'+i));
  return {f,rid,sockets};
 });
 let total=0;
 for(let wave=1;wave<=12;wave++){
  for(const {f,rid,sockets} of groups){
   const result=await f.emit({restaurantId:rid,eventId:'evt_'+rid+'_'+wave,version:wave});
   total+=await delivered(result);
   for(const socket of sockets)assert.equal(socket.sent.length,wave);
  }
 }
 assert.equal(total,576);
 assert.equal(groups.reduce((sum,x)=>sum+x.f.db.reads,0),96);
 for(const {sockets} of groups)
  for(const socket of sockets)
   assert.deepEqual(socket.sent.map(x=>JSON.parse(x).version),Array.from({length:12},(_,i)=>i+1));
});
