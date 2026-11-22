import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {
 applyRestaurantEvent,parseStreamEvent,shouldRefreshSnapshot,type Dashboard
} from '../../../apps/web/src/restaurante/live.ts';

/**
 * 4.2-D R02 — Executa a função useEffect original do Restaurante.tsx
 * com WebSocket e relógio de rede sintéticos. Não é só regex nem modelo
 * reescrito: compilamos e executamos o corpo real da função do frontend.
 * Sem navegação real, cookies, chamadas externas ou D1 remoto.
 */
const source=readFileSync(new URL('../../../apps/web/src/restaurante/Restaurante.tsx',import.meta.url),'utf8');
const begin=source.indexOf("useEffect(()=>{\n  if(!auth)return;\n  const socketUrl=");
const ending="},[auth,refresh,scheduleSync,notifyNewRequest]);";
const end=source.indexOf(ending,begin);
assert.ok(begin>=0&&end>begin,'bloco real de reconexão do frontend não encontrado');
const callback=source.slice(begin+'useEffect('.length,end+1);
assert.ok(callback.startsWith('()=>{'));
const compiled=ts.transpileModule('const hook='+callback+'; hook();',{
 compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}
}).outputText;

function baseSnapshot(version:number,requestCount:number):Dashboard{
 const pendingRequests=Array.from({length:requestCount},(_,i)=>({
  id:'req_ficticio_'+(i+1),table_id:'tbl_ficticia',table_label:'Mesa de teste',
  type:'WAITER' as const,created_at:'2026-11-21T21:00:00Z'
 }));
 return {
  restaurant:'Estabelecimento Sintético',
  tables:[{id:'tbl_ficticia',label:'Mesa de teste',status:'ACTIVE',
   occupancy_id:'visit_ficticia',opened_at:'2026-11-21T20:50:00Z',
   pending_count:requestCount}],
  pendingRequests,snapshotVersion:version,
  serverTime:'2026-11-21T21:00:00Z',expiresAt:'2026-11-22T21:00:00Z'
 };
}
function harness(){
 let now=0,nextTimer=1;
 const timers=new Map<number,{due:number,fn:()=>void}>();
 const intervals=new Map<number,{delay:number,fn:()=>void}>();
 const setTimeoutMock=(fn:()=>void,delay=0)=>{
  const id=nextTimer++;timers.set(id,{fn,due:now+delay});return id;
 };
 const setIntervalMock=(fn:()=>void,delay=0)=>{
  const id=nextTimer++;intervals.set(id,{fn,delay});return id;
 };
 const clearTimeoutMock=(id?:number)=>{if(id!==undefined)timers.delete(id);};
 const clearIntervalMock=(id?:number)=>{if(id!==undefined)intervals.delete(id);};
 const advance=(milliseconds:number)=>{
  const endAt=now+milliseconds;
  for(let count=0;count<100;count++){
   const next=[...timers.entries()].filter(([,t])=>t.due<=endAt)
    .sort((a,b)=>a[1].due-b[1].due)[0];
   if(!next)break;
   now=next[1].due;timers.delete(next[0]);next[1].fn();
  }
  now=endAt;
 };
 class FakeSocket{
  static readonly OPEN=1;
  static readonly CLOSED=3;
  static readonly CLOSING=2;
  static readonly CONNECTING=0;
  readyState=0;
  sent:string[]=[];
  onopen:(()=>void)|null=null;
  onmessage:((event:{data:string})=>void)|null=null;
  onclose:(()=>void)|null=null;
  onerror:(()=>void)|null=null;
  readonly url:string;
  constructor(url:string){this.url=url;sockets.push(this);}
  open(){this.readyState=1;this.onopen?.();}
  receive(data:string){if(this.readyState===1)this.onmessage?.({data});}
  send(payload:string){assert.equal(this.readyState,1);this.sent.push(payload);}
  close(){if(this.readyState===3)return;this.readyState=3;this.onclose?.();}
 }
 const sockets:FakeSocket[]=[];
 const nav={onLine:true};
 const documentListeners=new Map<string,Set<()=>void>>();
 const windowListeners=new Map<string,Set<()=>void>>();
 function add(store:Map<string,Set<()=>void>>,event:string,fn:()=>void){
  if(!store.has(event))store.set(event,new Set());
  store.get(event)!.add(fn);
 }
 function remove(store:Map<string,Set<()=>void>>,event:string,fn:()=>void){
  store.get(event)?.delete(fn);
 }
 const emit=(target:'window'|'document',event:string)=>{
  const listeners=target==='window'?windowListeners:documentListeners;
  for(const fn of listeners.get(event)??[])fn();
 };
 const page={visibilityState:'visible',
  addEventListener:(name:string,fn:()=>void)=>add(documentListeners,name,fn),
  removeEventListener:(name:string,fn:()=>void)=>remove(documentListeners,name,fn)};
 const browser={addEventListener:(name:string,fn:()=>void)=>add(windowListeners,name,fn),
  removeEventListener:(name:string,fn:()=>void)=>remove(windowListeners,name,fn)};
 let server=baseSnapshot(1,0);
 let rendered=baseSnapshot(1,0);
 let connected=false;
 let refreshes=0;
 let alerted=0;
 let disposed:()=>void;
 let syncTimerValue:number|null=null;
 const state={current:baseSnapshot(1,0)};
 const ws:{current:FakeSocket|null}={current:null};
 const lastSnapshotAt={current:0};
 const context={
  auth:true,location:{protocol:'https:',host:'orquestra-homolog.test'},
  navigator:nav,document:page,window:browser,
  WebSocket:FakeSocket,
  setTimeout:setTimeoutMock,clearTimeout:clearTimeoutMock,
  setInterval:setIntervalMock,clearInterval:clearIntervalMock,
  ws,snapshot:state,lastSnapshotAt,
  audioPrefs:{current:{enabled:false,unlocked:false,soundId:'soft'}},
  setConnected:(value:boolean)=>{connected=value;},
  setData:(value:Dashboard)=>{rendered=value;},
  refresh:()=>{
   refreshes++;
   // Em modo offline a requisição HTTP real falharia; a fixture não pode
   // conceder ao B acesso ao snapshot enquanto a rede estiver desligada.
   if(!nav.onLine)return Promise.resolve();
   const copy=structuredClone(server);
   state.current=copy;rendered=copy;lastSnapshotAt.current=now;
   return Promise.resolve();
  },
  syncTimer:{
   get current(){return syncTimerValue;},
   set current(value:number|null){syncTimerValue=value;}
  },
  scheduleSync:()=>{
   if(syncTimerValue!==null)return;
   syncTimerValue=setTimeoutMock(()=>{
    syncTimerValue=null;context.refresh();
   },180);
  },
  parseStreamEvent,applyRestaurantEvent,shouldRefreshSnapshot,
  notifyNewRequest:()=>{alerted++;},
  Date,Math,JSON
 };
 const sandbox=vm.createContext(context);
 const effectCode=compiled.replace('hook();','globalThis.__dispose=hook();');
 vm.runInContext(effectCode,sandbox,{timeout:3000});
 disposed=(sandbox as unknown as {__dispose:()=>void}).__dispose;
 return {
  sockets,nav,ws,emit,advance,context,
  setServer:(version:number,pending:number)=>{server=baseSnapshot(version,pending);},
  get rendered(){return rendered;},
  get connected(){return connected;},
  get refreshes(){return refreshes;},
  get alerted(){return alerted;},
  get timers(){return [...timers.values()].map(x=>x.due-now);},
  get intervals(){return [...intervals.values()].map(x=>x.delay);},
  dispose:()=>disposed()
 };
}

test('R02 direto: desconectar B, chamado perdido, religar sem reload e recuperar via snapshot',()=>{
 const h=harness();
 assert.equal(h.sockets.length,1);
 const original=h.sockets[0];
 assert.match(original.url,/^wss:\/\/orquestra-homolog\.test\/api\/v1\/restaurant\/stream$/);
 original.open();
 assert.equal(h.refreshes,1);
 assert.deepEqual(original.sent,['ping']);
 assert.equal(h.connected,false,'não marcar conectado antes do pong');
 original.receive('pong');
 assert.equal(h.connected,true);
 assert.equal(h.rendered.pendingRequests.length,0);

 // Só B fica sem rede; um chamado é criado em A e confirmado no banco.
 h.nav.onLine=false;
 h.emit('window','offline');
 assert.equal(h.connected,false);
 assert.equal(h.ws.current,null);
 assert.equal(original.readyState,3);
 h.setServer(2,1);
 h.advance(3000);
 assert.equal(h.sockets.length,1,'nenhuma tentativa de reconexão enquanto offline');
 assert.equal(h.rendered.pendingRequests.length,0,'B não recebeu evento enquanto offline');

 // Sem reload de página: evento online dispara refresh com fonte da verdade.
 h.nav.onLine=true;
 h.emit('window','online');
 assert.equal(h.sockets.length,2,'reconexão automática sem recarregar');
 assert.equal(h.rendered.snapshotVersion,2);
 assert.equal(h.rendered.pendingRequests.length,1,'recuperou chamado perdido pelo snapshot');
 const reconnected=h.sockets[1];
 reconnected.open();
 reconnected.receive('pong');
 assert.equal(h.connected,true);
 assert.equal(h.rendered.pendingRequests.length,1);

 // A conclui chamado; evento com versão seguinte solicita reconsulta D1.
 h.setServer(3,0);
 reconnected.receive(JSON.stringify({
  eventId:'evt_ficticio_3',restaurantId:'rst_ficticio',type:'request.completed',
  version:3,payload:{requestId:'req_ficticio_1'}
 }));
 h.advance(200);
 assert.equal(h.rendered.snapshotVersion,3);
 assert.equal(h.rendered.pendingRequests.length,0,'conclusão sincroniza após reconexão');
 // Evento atrasado antigo não ressuscita chamado.
 reconnected.receive(JSON.stringify({
  eventId:'evt_ficticio_2',restaurantId:'rst_ficticio',type:'request.created',
  version:2,payload:{requestId:'req_ficticio_1',tableId:'tbl_ficticia',
   tableLabel:'Mesa de teste',createdAt:'2026-11-21T21:00:00Z',type:'WAITER'}
 }));
 assert.equal(h.rendered.pendingRequests.length,0);
 h.dispose();
 assert.equal(h.ws.current,null,'fechou a conexão ao desmontar componente');
});

test('R02 direto: fechamento inesperado reconnect com backoff, reconsulta e pong',()=>{
 const h=harness(),first=h.sockets[0];
 first.open();first.receive('pong');
 h.setServer(2,1);
 first.close();
 assert.equal(h.connected,false);
 assert.equal(h.sockets.length,1);
 h.advance(181); // snapshot periódico após close
 assert.equal(h.rendered.pendingRequests.length,1);
 h.advance(820); // backoff inicial de 1000ms
 assert.equal(h.sockets.length,2);
 assert.equal(h.connected,false);
 h.sockets[1].open();h.sockets[1].receive('pong');
 assert.equal(h.connected,true);
 assert.ok(h.refreshes>=3);
 h.dispose();
});

test('R02 direto: conexão aparentemente viva sem pong é fechada e reconectada',()=>{
 const h=harness(),first=h.sockets[0];
 first.open(); // envia ping mas servidor não responde
 assert.equal(h.connected,false);
 h.advance(10_001);
 assert.equal(first.readyState,3,'timeout de 10s fecha socket zumbi');
 assert.equal(h.connected,false);
 h.advance(1001);
 assert.equal(h.sockets.length,2);
 h.sockets[1].open();h.sockets[1].receive('pong');
 assert.equal(h.connected,true);
 h.dispose();
});

test('R02 direto: desmontagem cancela reconexão agendada (sem conexões órfãs)',()=>{
 const h=harness(),first=h.sockets[0];
 first.open();first.receive('pong');
 first.close();
 h.dispose();
 const count=h.sockets.length;
 h.advance(30_000);
 assert.equal(h.sockets.length,count);
 assert.equal(h.connected,false);
});


test('R02 direto: evento WebSocket de novo chamado toca uma vez, duplicado nao toca',()=>{
 const h=harness(),socket=h.sockets[0];
 socket.open();socket.receive('pong');
 const created=JSON.stringify({
  eventId:'evt_som_2',restaurantId:'rst_ficticio',type:'request.created',version:2,
  payload:{requestId:'req_som_2',tableId:'tbl_ficticia',
   tableLabel:'Mesa de teste',createdAt:'2026-11-21T21:00:00Z',type:'WAITER'}
 });
 socket.receive(created);
 assert.equal(h.rendered.pendingRequests.length,1);
 assert.equal(h.alerted,1,'primeiro WS avisa');
 socket.receive(created);
 assert.equal(h.alerted,1,'WS duplicado nao repete');
 h.dispose();
});
