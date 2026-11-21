import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

// O Worker usa imports TS internos sem extensão e alguns recursos de TS
// compiláveis por esbuild, por isso testamos o MESMO código compilado que o CI.
const compiled=await build({
 entryPoints:[new URL('../src/index.ts',import.meta.url).pathname],
 bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent'
});
assert.equal(compiled.outputFiles?.length,1);
const worker=(await import('data:text/javascript;base64,'+
 Buffer.from(compiled.outputFiles![0].text).toString('base64'))) as {
  drainEvents:(env:Env,restaurantId?:string)=>Promise<void>
 };
const {drainEvents}=worker;
import type {Database,Prepared,Env} from '../src/platform.ts';

type OutboxRow={
 id:string;restaurant_id:string;event_type:string;event_version:number;
 payload:string;created_at:string;delivered_at:string|null;attempts:number;
};
class OutboxFixture implements Database{
 rows:OutboxRow[]=[];
 reads=0;
 prepare(query:string):Prepared{
  const db=this;let args:unknown[]=[];
  const p:Prepared={
   bind(...values){args=values;return p;},
   async all<T>(){
    assert.match(query,/^SELECT \* FROM event_outbox WHERE delivered_at IS NULL/);
    db.reads++;
    const byTenant=query.includes('restaurant_id=?');
    const list=db.rows.filter(r=>!r.delivered_at&&(!byTenant||r.restaurant_id===args[0]))
     .sort((a,b)=>a.created_at.localeCompare(b.created_at)||a.event_version-b.event_version)
     .slice(0,40);
    return {results:list.map(x=>({...x})) as T[]};
   },
   async run(){
    if(query.startsWith('UPDATE event_outbox SET delivered_at=')){
     const row=db.rows.find(r=>r.id===String(args[1])&&!r.delivered_at);
     if(row){row.delivered_at=String(args[0]);row.attempts++;}
     return {meta:{changes:row?1:0}};
    }
    if(query.startsWith('UPDATE event_outbox SET attempts=attempts+1 WHERE id=')){
     const row=db.rows.find(r=>r.id===String(args[0]));
     if(row)row.attempts++;
     return {meta:{changes:row?1:0}};
    }
    throw Error('unexpected SQL write: '+query);
   },
   async first<T>(){throw Error('unexpected first');}
  };
  return p;
 }
 async batch(){throw Error('unexpected batch');}
}
function createEvent(tenant:string,version:number,body?:unknown):OutboxRow{
 return {
  id:'evt_'+tenant+'_'+version,restaurant_id:tenant,event_type:'REQUEST_CREATED',
  event_version:version,
  payload:JSON.stringify(body??{eventId:'evt_'+tenant+'_'+version,restaurantId:tenant,type:'REQUEST_CREATED'}),
  created_at:new Date(Date.UTC(2026,10,21,15,0,version)).toISOString(),
  delivered_at:null,attempts:0
 };
}
function setup(){
 const db=new OutboxFixture();
 const transmissions:Array<{tenant:string;payload:any}>=[];
 const fails=new Set<string>();
 const env:Env={
  DB:db,APP_ORIGIN:'https://orquestra-homolog.test',ENVIRONMENT:'homologation',
  ROOMS:{
   idFromName:tenant=>tenant,
   get:tenant=>({fetch:async (_input,init)=>{
    const payload=JSON.parse(String(init?.body));
    const name=String(tenant);
    if(fails.has(name))return new Response('synthetic outage',{status:503});
    transmissions.push({tenant:name,payload});
    return Response.json({delivered:0}); // sem cliente conectado = aceite pelo Hub, NÃO entrega garantida.
   }})
  }
 };
 return {db,env,transmissions,fails};
}
test('4.2-D outbox: falha de Durable Object fica pendente e reenvio entrega uma vez',async()=>{
 const x=setup();x.db.rows.push(createEvent('rst_a',1));
 x.fails.add('rst_a');
 await drainEvents(x.env,'rst_a');
 assert.equal(x.db.rows[0].delivered_at,null);
 assert.equal(x.db.rows[0].attempts,1);
 assert.equal(x.transmissions.length,0);
 x.fails.delete('rst_a');
 await drainEvents(x.env,'rst_a');
 assert.equal(x.db.rows[0].attempts,2);
 assert.ok(x.db.rows[0].delivered_at);
 assert.equal(x.transmissions.length,1);
 assert.equal(x.transmissions[0].payload.version,1);
 await drainEvents(x.env,'rst_a');
 assert.equal(x.transmissions.length,1,'não reenviar evento já confirmado');
});
test('4.2-D outbox: isolamento por restaurante e versão crescente na fila local',async()=>{
 const x=setup();
 x.db.rows.push(createEvent('rst_a',2),createEvent('rst_b',1),createEvent('rst_a',1));
 await drainEvents(x.env,'rst_a');
 assert.deepEqual(x.transmissions.map(t=>[t.tenant,t.payload.version]),
  [['rst_a',1],['rst_a',2]]);
 assert.equal(x.db.rows.find(r=>r.restaurant_id==='rst_b')?.delivered_at,null);
 await drainEvents(x.env);
 assert.deepEqual(x.transmissions.at(-1)?.tenant,'rst_b');
 for(const tx of x.transmissions)
  assert.equal(tx.tenant,tx.payload.restaurantId,'nunca encaminhar para outro tenant');
});
test('4.2-D outbox: evento malformado fica pendente e número de tentativas é rastreado',async()=>{
 const x=setup();const e=createEvent('rst_a',1);e.payload='{broken';
 x.db.rows.push(e);
 for(let t=1;t<=3;t++){
  await drainEvents(x.env,'rst_a');
  assert.equal(e.attempts,t);
  assert.equal(e.delivered_at,null);
 }
 assert.equal(x.transmissions.length,0);
});
test('4.2-D outbox: dreno limitado a 40 eventos por execução e progresso por ondas',async()=>{
 const x=setup();for(let n=1;n<=46;n++)x.db.rows.push(createEvent('rst_a',n));
 await drainEvents(x.env,'rst_a');
 assert.equal(x.transmissions.length,40);
 assert.equal(x.db.rows.filter(r=>r.delivered_at===null).length,6);
 await drainEvents(x.env,'rst_a');
 assert.equal(x.transmissions.length,46);
 assert.deepEqual(x.transmissions.map(t=>t.payload.version),Array.from({length:46},(_,i)=>i+1));
});
test('4.2-D outbox: aceitar broadcast sem operadores não prova entrega ao navegador',async()=>{
 const x=setup();x.db.rows.push(createEvent('rst_a',1));
 await drainEvents(x.env);
 assert.ok(x.db.rows[0].delivered_at);
 assert.equal(x.transmissions.length,1);
 // Envio internal /broadcast com HTTP 200 delivered:0 garante aceitação pelo Hub,
 // mas exige reconsulta de snapshot do operador após reconexão.
 const page=await import('node:fs/promises').then(m=>m.readFile(
  new URL('../../../apps/web/src/restaurante/Restaurante.tsx',import.meta.url),'utf8'));
 assert.match(page,/socket\.onopen=\(\)=>\{/);
 assert.match(page,/void refresh\(\)/);
 assert.match(page,/socket\.onclose=\(\)=>\{/);
 assert.match(page,/scheduleReconnect\(\)/);
 assert.match(page,/setConnected\(false\)/);
 assert.match(page,/socket\.send\('ping'\)/);
 assert.match(page,/if\(e\.data==='pong'\)/);
});
