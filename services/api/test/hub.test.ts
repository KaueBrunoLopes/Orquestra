import test from 'node:test';
import assert from 'node:assert/strict';
import {RestaurantHub} from '../src/hub.ts';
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
