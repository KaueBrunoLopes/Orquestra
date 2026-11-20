import test from 'node:test';
import assert from 'node:assert/strict';
import {BodyReadError,parseBoundedJson} from '../src/body.ts';

function req(payload:string,headers:Record<string,string>={}){
 return new Request('https://orquestra-homolog.invalid/api/v1/restaurant/password',{
  method:'POST',body:payload,headers:{'content-type':'application/json',...headers}
 });
}
const fails=async(r:Request,status:400|413,code:'INVALID_JSON'|'PAYLOAD_TOO_LARGE')=>
 assert.rejects(parseBoundedJson(r),error=>error instanceof BodyReadError&&error.status===status&&error.code===code);

test('corpo JSON simples e objetos válidos preservam contrato dos endpoints',async()=>{
 assert.deepEqual(await parseBoundedJson(req('{"type":"WAITER"}')),{type:'WAITER'});
 assert.deepEqual(await parseBoundedJson(req('{}')),{});
 const exact=JSON.stringify({text:'a'.repeat(8181)}); // 8192 bytes
 assert.equal(new TextEncoder().encode(exact).byteLength,8192);
 assert.equal((await parseBoundedJson(req(exact))).text,'a'.repeat(8181));
});
test('bloqueia corpo acima de 8 KiB sem Content-Length e sem decodificar o corpo',async()=>{
 const payload=JSON.stringify({text:'x'.repeat(8182)});
 assert.equal(new TextEncoder().encode(payload).length,8193);
 await fails(req(payload),413,'PAYLOAD_TOO_LARGE');
 const bytes=new TextEncoder().encode(payload);
 const stream=new ReadableStream<Uint8Array>({
  start(controller){
   controller.enqueue(bytes.subarray(0,50));
   controller.enqueue(bytes.subarray(50));
   controller.close();
  }
 });
 const streamReq=new Request('https://orquestra-homolog.invalid/api/v1/auth/login',
  {method:'POST',body:stream,duplex:'half'} as RequestInit);
 assert.equal(streamReq.headers.get('content-length'),null);
 await fails(streamReq,413,'PAYLOAD_TOO_LARGE');
});
test('ignora Content-Length mentiroso (pequeno) e rejeita declarado excessivo antes de ler',async()=>{
 const big=JSON.stringify({text:'z'.repeat(8192)});
 await fails(req(big,{'content-length':'10'}),413,'PAYLOAD_TOO_LARGE');
 await fails(req('{"ok":true}',{'content-length':'9000'}),413,'PAYLOAD_TOO_LARGE');
});
test('rejeita corpos ausentes, inválidos, array, nulo e UTF-8 malformado com 400',async()=>{
 await fails(new Request('https://orquestra-homolog.invalid/api/v1/auth/login',{method:'POST'}),400,'INVALID_JSON');
 for(const payload of ['garbage','[]','null','42','"str"',''])await fails(req(payload),400,'INVALID_JSON');
 const stream=new ReadableStream<Uint8Array>({start(controller){controller.enqueue(new Uint8Array([0xff,0xfe]));controller.close();}});
 await fails(new Request('https://orquestra-homolog.invalid/api/v1/auth/login',{method:'POST',body:stream,duplex:'half'} as RequestInit),400,'INVALID_JSON');
});
test('preserva caracteres Unicode e contabiliza bytes em vez de caracteres',async()=>{
 assert.deepEqual(await parseBoundedJson(req('{"x":"Café"}')),{x:'Café'});
 const unicode=JSON.stringify({value:'é'.repeat(4091)});
 assert.ok(unicode.length<8192);
 assert.ok(new TextEncoder().encode(unicode).length>8192);
 await fails(req(unicode),413,'PAYLOAD_TOO_LARGE');
});
