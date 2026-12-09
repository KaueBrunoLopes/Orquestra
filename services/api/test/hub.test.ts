import test from 'node:test';
import assert from 'node:assert/strict';
import {RestaurantHub,revalidateRestaurantSockets} from '../src/hub.ts';
import type {Env} from '../src/platform.ts';
function fakeSocket(sessionId:string,restaurantId='rst_1'){
 const record:{sent:string[];closed:Array<{code:number;message:string}>}={sent:[],closed:[]};
 const socket={deserializeAttachment:()=>({sessionId,restaurantId}),send:(s:string)=>record.sent.push(s),close:(code:number,message:string)=>record.closed.push({code,message})};
 return {socket:socket as unknown as WebSocket,...record};
}
test('broadcast valida todos os sockets em UMA consulta, revoga expirados e isola tenant',async()=>{
 const a=fakeSocket('rs_1'),b=fakeSocket('rs_1'),c=fakeSocket('rs_2'),foreign=fakeSocket('rs_3','rst_other');
 let reads=0;let params:unknown[]=[];
 const db={prepare:()=>({bind:(...args:unknown[])=>{params=args;return {all:async()=>{reads++;return {results:[{id:'rs_1'}]};}};}})} as unknown as Env['DB'];
 const state={getWebSockets:()=>[a.socket,b.socket,c.socket,foreign.socket],acceptWebSocket:()=>{}};
 const hub=new RestaurantHub(state, {DB:db} as Env);
 const response=await hub.fetch(new Request('https://internal/broadcast',{method:'POST',body:JSON.stringify({restaurantId:'rst_1',eventId:'e1'})}));
 assert.equal(response.status,200);assert.equal((await response.json() as {delivered:number}).delivered,2);
 assert.equal(reads,1);assert.equal(params[0],'rst_1');assert.deepEqual(params.slice(2),['rs_1','rs_2']);
 assert.equal(a.sent.length,1);assert.equal(b.sent.length,1);assert.equal(c.closed[0].code,1008);assert.equal(foreign.closed[0].code,1008);
});
test('broadcast vazio não consulta D1; payload inválido é rejeitado',async()=>{
 let reads=0;const db={prepare:()=>{reads++;throw Error('should not read');}} as unknown as Env['DB'];
 const hub=new RestaurantHub({getWebSockets:()=>[],acceptWebSocket:()=>{}} ,{DB:db} as Env);
 const response=await hub.fetch(new Request('https://internal/broadcast',{method:'POST',body:'{"restaurantId":"rst_1"}'}));
 assert.equal((await response.json() as {delivered:number}).delivered,0);assert.equal(reads,0);
 assert.equal((await hub.fetch(new Request('https://internal/broadcast',{method:'POST',body:'x'}))).status,400);
 assert.equal((await hub.fetch(new Request('https://internal/broadcast',{method:'POST',body:'null'}))).status,400);
});

test('4.1-A: broadcast confirma tenant e revalida sessão no D1 após revogação',async()=>{
 const own=fakeSocket('rs_a','rst_a');
 const foreign=fakeSocket('rs_b','rst_b');
 let authorized=true,reads=0;
 const db={prepare:(sql:string)=>{
  assert.match(sql,/s\.restaurant_id=\?/);
  assert.match(sql,/s\.revoked_at IS NULL AND s\.expires_at>\?/);
  return {bind:(...params:unknown[])=>{
   assert.equal(params[0],'rst_a');
   assert.deepEqual(params.slice(2),['rs_a']);
   return {all:async()=>{reads++;return {results:authorized?[{id:'rs_a'}]:[]};}};
  }};
 }} as unknown as Env['DB'];
 const state={getWebSockets:()=>[own.socket,foreign.socket],acceptWebSocket:()=>{}};
 const hub=new RestaurantHub(state,{DB:db} as Env);
 const deliver=async(n:number)=>hub.fetch(new Request('https://internal/broadcast',{
  method:'POST',body:JSON.stringify({restaurantId:'rst_a',eventId:'e'+n,version:n})
 }));
 const first=await deliver(1);
 assert.equal(first.status,200);
 assert.deepEqual(await first.json(),{delivered:1});
 assert.equal(own.sent.length,1);
 assert.equal(foreign.sent.length,0);
 assert.equal(foreign.closed[0].code,1008);
 authorized=false; // Revogação feita entre eventos, sem reiniciar Durable Object.
 const second=await deliver(2);
 assert.deepEqual(await second.json(),{delivered:0});
 assert.equal(own.sent.length,1,'socket revogado não deve receber eventos novos');
 assert.equal(own.closed[0].code,1008);
 assert.equal(reads,2,'cada broadcast revalida a sessão no D1');
});

test('P4: staff recebe somente invalidação e perde acesso após revogação; portal mantém payload legado',async()=>{
 const portal=fakeSocket('rs_1'),foreign=fakeSocket('vss_foreign','rst_other');
 const sent:string[]=[],closed:number[]=[];
 const staff={deserializeAttachment:()=>({sessionId:'vss_1',restaurantId:'rst_1',kind:'staff'}),send:(value:string)=>sent.push(value),close:(code:number)=>closed.push(code)} as unknown as WebSocket;
 let enabled=true,reads=0;
 const db={prepare:(sql:string)=>({bind:(...args:unknown[])=>({all:async()=>{
  reads++;assert.equal(args[0],'rst_1');
  if(sql.includes('vertice_staff_sessions')){assert.equal(args[2],JSON.stringify(['vss_1']));return {results:enabled?[{id:'vss_1',role:'KITCHEN',mfa_verified_at:null,grants:'[]',overrides:'[]'}]:[]};}
  return {results:[{id:'rs_1'}]};
 }})})} as unknown as Env['DB'];
 const hub=new RestaurantHub({getWebSockets:()=>[portal.socket,staff,foreign.socket],acceptWebSocket:()=>{}},{DB:db} as Env);
 const event={restaurantId:'rst_1',version:7,type:'sync.required',payload:{customer:'private fixture'}};
 const run=()=>hub.fetch(new Request('https://internal/broadcast',{method:'POST',body:JSON.stringify(event)}));
 assert.equal((await (await run()).json() as any).delivered,2);
 assert.deepEqual(JSON.parse(sent[0]),{type:'sync.required',version:7});
 assert.deepEqual(JSON.parse(portal.sent[0]),event);
 assert.equal(foreign.closed[0].code,1008);
 enabled=false;
 assert.equal((await (await run()).json() as any).delivered,1);
 assert.equal(sent.length,1);assert.equal(closed[0],1008);assert.equal(reads,4);
});

test('REF-02: revalidacao explicita sem evento fecha portal e staff revogados, preserva sessoes validas e nao transmite dados',async()=>{
 const valid=fakeSocket('rs_valid'),expired=fakeSocket('rs_revoked'),other=fakeSocket('rs_other','rst_other');
 const staffSent:string[]=[],staffClosed:number[]=[];
 const staff={deserializeAttachment:()=>({sessionId:'vss_revoked',restaurantId:'rst_1',kind:'staff'}),send:(value:string)=>staffSent.push(value),close:(code:number)=>staffClosed.push(code)} as unknown as WebSocket;
 let reads=0;
 const db={prepare:(sql:string)=>({bind:(...args:unknown[])=>({all:async()=>{
  reads++;assert.equal(args[0],'rst_1');
  assert.match(sql,/s.revoked_at IS NULL/);
  return {results:sql.includes('vertice_staff_sessions')?[]:[{id:'rs_valid'}]};
 }})})} as unknown as Env['DB'];
 const hub=new RestaurantHub({getWebSockets:()=>[valid.socket,expired.socket,other.socket,staff],acceptWebSocket:()=>{}},{DB:db} as Env);
 const result=await hub.fetch(new Request('https://internal/revalidate',{method:'POST',body:JSON.stringify({restaurantId:'rst_1'})}));
 assert.equal(result.status,200);assert.deepEqual(await result.json(),{delivered:0});
 assert.equal(reads,2);assert.equal(valid.closed.length,0);assert.equal(valid.sent.length,0);
 assert.equal(expired.closed[0]?.code,1008);assert.equal(other.closed[0]?.code,1008);
 assert.deepEqual(staffClosed,[1008]);assert.deepEqual(staffSent,[]);
});
test('REF-02: notificacao usa somente o DO do tenant autorizado e POST interno',async()=>{
 const seen:Array<{rid:unknown;url:string;body:unknown}>=[];
 const env={ROOMS:{idFromName:(name:string)=>name,get:(rid:unknown)=>({fetch:async(url:string,init:RequestInit)=>{
  assert.equal(init.method,'POST');seen.push({rid,url,body:JSON.parse(String(init.body))});return Response.json({delivered:0});
 }})}} as unknown as Env;
 await revalidateRestaurantSockets(env,'rst_alpha');
 assert.deepEqual(seen,[{rid:'rst_alpha',url:'https://internal/revalidate',body:{restaurantId:'rst_alpha'}}]);
});
test('REF-02: indisponibilidade do DO nao reverte revogacao confirmada',async()=>{
 const env={ROOMS:{idFromName:(name:string)=>name,get:()=>({fetch:async()=>{throw Error('offline');}})}} as unknown as Env;
 await assert.doesNotReject(revalidateRestaurantSockets(env,'rst_alpha'));
});
