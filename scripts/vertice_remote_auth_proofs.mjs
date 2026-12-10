/**
 * Provas remotas AUTENTICADAS da homologação (pendência REF-02).
 *
 * Usa somente a credencial do painel de UM restaurante fictício de teste, guardada
 * como secret do GitHub. Não usa Admin, MFA, D1, Wrangler nem produção, não cria
 * nem altera dados de negócio: abre e encerra apenas as próprias sessões de teste.
 *
 * Prova: login, CSRF/Origin em mutação, WebSocket autenticado (recusa sem cookie e
 * com origem errada), fechamento imediato do WebSocket de uma sessão revogada sem
 * derrubar a outra, sessão revogada recusada no HTTP, carga controlada com orçamento
 * fixo e logout. Nunca imprime cookies, senha ou slug.
 */
import http from 'node:http';
import https from 'node:https';
import {randomBytes} from 'node:crypto';
import {performance} from 'node:perf_hooks';

export const HOMOLOG_ORIGIN='https://orquestra-homolog.kauenegeko.workers.dev';
export const LOAD_LIMITS=Object.freeze({maxRequests:300,maxConcurrency:6,maxSeconds:25});
const LOCAL_ORIGINS=/^http:\/\/(127\.0\.0\.1|localhost):\d+$/;

/** Só homologação; local apenas com opt-in explícito (prova do próprio script). */
export function allowedTarget(origin,{allowLocal=false}={}){
 if(origin===HOMOLOG_ORIGIN)return true;
 return allowLocal&&LOCAL_ORIGINS.test(origin);
}

/** Lê frames de servidor (sem máscara). Devolve frames completos e o resto do buffer. */
export function parseServerFrames(buffer){
 const frames=[];let offset=0;
 while(buffer.length-offset>=2){
  const b0=buffer[offset],b1=buffer[offset+1];
  if(b1&0x80)throw Error('server frame must not be masked');
  let length=b1&0x7f,header=2;
  if(length===126){if(buffer.length-offset<4)break;length=buffer.readUInt16BE(offset+2);header=4;}
  else if(length===127){if(buffer.length-offset<10)break;const big=buffer.readBigUInt64BE(offset+2);if(big>1048576n)throw Error('frame too large');length=Number(big);header=10;}
  if(buffer.length-offset<header+length)break;
  const payload=buffer.subarray(offset+header,offset+header+length);
  const frame={fin:Boolean(b0&0x80),opcode:b0&0x0f,length};
  if(frame.opcode===0x8){frame.closeCode=payload.length>=2?payload.readUInt16BE(0):null;}
  frames.push(frame);offset+=header+length;
 }
 return {frames,rest:buffer.subarray(offset)};
}

export function percentile(sorted,p){
 if(!sorted.length)return null;
 const index=Math.min(sorted.length-1,Math.max(0,Math.ceil(p/100*sorted.length)-1));
 return Math.round(sorted[index]);
}

export function sessionCookie(setCookie){
 const list=Array.isArray(setCookie)?setCookie:setCookie?[setCookie]:[];
 for(const item of list){const match=/^tooru_rest=([^;]+)/.exec(item);if(match&&match[1])return 'tooru_rest='+match[1];}
 return null;
}

function client(origin){return origin.startsWith('https:')?https:http;}

/** Requisição HTTP simples; status, corpo e cookies, sem seguir redirecionamentos. */
export function request(origin,path,{method='GET',cookie,headers={},body,timeoutMs=10000}={}){
 return new Promise((resolve,reject)=>{
  const url=new URL(path,origin),payload=body===undefined?undefined:JSON.stringify(body);
  const all={accept:'application/json',...headers};
  if(cookie)all.cookie=cookie;
  if(payload!==undefined){all['content-type']='application/json';all['content-length']=Buffer.byteLength(payload);}
  const started=performance.now();
  const req=client(origin).request(url,{method,headers:all,timeout:timeoutMs},res=>{
   const chunks=[];
   res.on('data',c=>{if(chunks.length<64)chunks.push(c);});
   res.on('end',()=>{
    const text=Buffer.concat(chunks).toString('utf8');let json=null;
    try{json=text?JSON.parse(text):null;}catch{}
    resolve({status:res.statusCode,json,setCookie:res.headers['set-cookie'],ms:performance.now()-started});
   });
  });
  req.on('timeout',()=>req.destroy(Error('timeout')));
  req.on('error',reject);
  if(payload!==undefined)req.write(payload);
  req.end();
 });
}

/** Handshake WebSocket manual: permite enviar cookie e Origin e ler o status de recusa. */
export function openSocket(origin,path,{cookie,wsOrigin,timeoutMs=10000}={}){
 return new Promise((resolve,reject)=>{
  const url=new URL(path,origin);
  const headers={connection:'Upgrade',upgrade:'websocket','sec-websocket-version':'13','sec-websocket-key':randomBytes(16).toString('base64')};
  if(cookie)headers.cookie=cookie;
  if(wsOrigin)headers.origin=wsOrigin;
  const req=client(origin).request(url,{method:'GET',headers,timeout:timeoutMs});
  req.on('timeout',()=>req.destroy(Error('timeout')));
  req.on('error',reject);
  req.on('response',res=>{res.resume();resolve({status:res.statusCode});});
  req.on('upgrade',(res,socket)=>{
   const state={status:res.statusCode,closed:false,closeCode:null,closedAt:null,messages:0};
   let buffer=Buffer.alloc(0);
   const waiters=[];
   const finish=code=>{
    if(state.closed)return;
    state.closed=true;state.closeCode=code;state.closedAt=performance.now();
    while(waiters.length)waiters.shift()();
   };
   socket.on('data',chunk=>{
    buffer=Buffer.concat([buffer,chunk]);
    try{
     const parsed=parseServerFrames(buffer);buffer=parsed.rest;
     for(const frame of parsed.frames){
      if(frame.opcode===0x8)finish(frame.closeCode);
      else if(frame.opcode===0x1||frame.opcode===0x2)state.messages++;
     }
    }catch{finish('PROTOCOL');socket.destroy();}
   });
   socket.on('end',()=>finish(state.closeCode??'EOF'));
   socket.on('close',()=>finish(state.closeCode??'EOF'));
   socket.on('error',()=>finish('ERROR'));
   state.waitClosed=ms=>state.closed?Promise.resolve(true):new Promise(done=>{
    const timer=setTimeout(()=>done(false),ms);
    waiters.push(()=>{clearTimeout(timer);done(true);});
   });
   state.destroy=()=>{try{socket.destroy();}catch{}};
   resolve(state);
  });
  req.end();
 });
}

const pause=ms=>new Promise(r=>setTimeout(r,ms));

export async function controlledLoad(origin,cookie,{maxRequests=LOAD_LIMITS.maxRequests,concurrency=LOAD_LIMITS.maxConcurrency,seconds=20}={}){
 if(maxRequests>LOAD_LIMITS.maxRequests||concurrency>LOAD_LIMITS.maxConcurrency||seconds>LOAD_LIMITS.maxSeconds)throw Error('BLOCKED: load budget exceeded');
 const deadline=performance.now()+seconds*1000,latencies=[],statuses={};let issued=0,errors=0;
 const paths=['/api/v1/restaurant/dashboard','/api/v1/health'];
 async function worker(){
  while(issued<maxRequests&&performance.now()<deadline){
   const path=paths[issued++%paths.length];
   try{
    const res=await request(origin,path,{cookie:path.includes('restaurant')?cookie:undefined});
    statuses[res.status]=(statuses[res.status]||0)+1;
    if(res.status===200)latencies.push(res.ms);else errors++;
   }catch{errors++;statuses.network=(statuses.network||0)+1;}
  }
 }
 const started=performance.now();
 await Promise.all(Array.from({length:concurrency},worker));
 const elapsed=(performance.now()-started)/1000;
 latencies.sort((a,b)=>a-b);
 return {requests:issued,elapsedSeconds:Number(elapsed.toFixed(1)),requestsPerSecond:Number((issued/elapsed).toFixed(1)),errors,statuses,
  p50Ms:percentile(latencies,50),p95Ms:percentile(latencies,95),p99Ms:percentile(latencies,99),maxMs:latencies.length?Math.round(latencies.at(-1)):null};
}

export async function runProofs({origin,slug,password,allowLocal=false,loadSeconds=20,log=console.log}){
 if(!allowedTarget(origin,{allowLocal}))throw Error('BLOCKED: target is not homologation');
 if(!slug||!password)throw Error('BLOCKED: test restaurant credentials missing');
 const results=[];const sockets=[];const cookies=[];
 const check=(name,ok,detail={})=>{results.push({name,ok:Boolean(ok),...detail});log(`${ok?'OK  ':'FALHA'} ${name}${Object.keys(detail).length?' '+JSON.stringify(detail):''}`);return ok;};
 const login=async()=>{
  const res=await request(origin,'/api/v1/auth/login',{method:'POST',headers:{origin},body:{restaurantSlug:slug,password}});
  const cookie=sessionCookie(res.setCookie);if(cookie)cookies.push(cookie);
  return {status:res.status,error:res.json?.error,cookie};
 };
 let load=null;
 try{
  const a=await login();
  if(!check('login da sessao A',a.status===200&&a.cookie,{status:a.status,error:a.error}))return {ok:false,results,load};
  const b=await login();
  if(!check('login da sessao B',b.status===200&&b.cookie,{status:b.status,error:b.error,hint:b.error==='DEVICE_LIMIT_REACHED'?'restaurante de teste com 3 sessoes ativas: encerre-as no painel':undefined}))return {ok:false,results,load};
  const dash=await request(origin,'/api/v1/restaurant/dashboard',{cookie:a.cookie});
  check('painel autenticado responde 200',dash.status===200,{status:dash.status});
  const sessionsB=await request(origin,'/api/v1/restaurant/sessions',{cookie:b.cookie});
  const bId=sessionsB.json?.currentSessionId;
  check('sessao B identificada',sessionsB.status===200&&/^rs_/.test(bId||''),{status:sessionsB.status});
  if(!bId)return {ok:false,results,load};
  const noOrigin=await request(origin,'/api/v1/restaurant/sessions/'+bId,{method:'DELETE',cookie:a.cookie});
  check('mutacao sem Origin recusada (403)',noOrigin.status===403,{status:noOrigin.status,error:noOrigin.json?.error});
  const badOrigin=await request(origin,'/api/v1/restaurant/sessions/'+bId,{method:'DELETE',cookie:a.cookie,headers:{origin:'https://atacante.example'}});
  check('mutacao com Origin de outro site recusada (403)',badOrigin.status===403,{status:badOrigin.status,error:badOrigin.json?.error});
  const stillB=await request(origin,'/api/v1/restaurant/dashboard',{cookie:b.cookie});
  check('sessao B intacta depois das tentativas recusadas',stillB.status===200,{status:stillB.status});
  const wsAnon=await openSocket(origin,'/api/v1/restaurant/stream',{wsOrigin:origin});
  if(wsAnon.destroy)sockets.push(wsAnon);
  check('WebSocket sem login recusado (401)',wsAnon.status===401,{status:wsAnon.status});
  const wsBad=await openSocket(origin,'/api/v1/restaurant/stream',{cookie:b.cookie,wsOrigin:'https://atacante.example'});
  if(wsBad.destroy)sockets.push(wsBad);
  check('WebSocket com Origin de outro site recusado (403)',wsBad.status===403,{status:wsBad.status});
  const wsA=await openSocket(origin,'/api/v1/restaurant/stream',{cookie:a.cookie,wsOrigin:origin});
  if(wsA.destroy)sockets.push(wsA);
  const wsB=await openSocket(origin,'/api/v1/restaurant/stream',{cookie:b.cookie,wsOrigin:origin});
  if(wsB.destroy)sockets.push(wsB);
  check('WebSocket autenticado da sessao A aberto (101)',wsA.status===101,{status:wsA.status});
  if(!check('WebSocket autenticado da sessao B aberto (101)',wsB.status===101,{status:wsB.status}))return {ok:false,results,load};
  await pause(1500);
  check('WebSocket B continua aberto antes da revogacao',!wsB.closed,{closeCode:wsB.closeCode});
  const revokeStart=performance.now();
  const revoke=await request(origin,'/api/v1/restaurant/sessions/'+bId,{method:'DELETE',cookie:a.cookie,headers:{origin}});
  check('revogacao da sessao B pela sessao A (204)',revoke.status===204,{status:revoke.status,error:revoke.json?.error});
  const closed=await wsB.waitClosed(10000);
  const closeMs=closed?Math.round(wsB.closedAt-revokeStart):null;
  check('WebSocket da sessao revogada fechado em ate 10 s',closed,{closeMs,closeCode:wsB.closeCode});
  await pause(2000);
  check('WebSocket da sessao A continua aberto',wsA.status===101&&!wsA.closed,{closeCode:wsA.closeCode});
  const revokedHttp=await request(origin,'/api/v1/restaurant/dashboard',{cookie:b.cookie});
  check('sessao revogada recusada no HTTP (401)',revokedHttp.status===401,{status:revokedHttp.status,error:revokedHttp.json?.error});
  const wsAgain=await openSocket(origin,'/api/v1/restaurant/stream',{cookie:b.cookie,wsOrigin:origin});
  if(wsAgain.destroy)sockets.push(wsAgain);
  check('sessao revogada nao reabre WebSocket (401)',wsAgain.status===401,{status:wsAgain.status});
  load=await controlledLoad(origin,a.cookie,{seconds:loadSeconds});
  const errorRate=load.requests?load.errors/load.requests:1;
  check('carga controlada sem erros acima de 1%',errorRate<=0.01,{requests:load.requests,errors:load.errors,p95Ms:load.p95Ms});
  const logout=await request(origin,'/api/v1/auth/logout',{method:'POST',cookie:a.cookie,headers:{origin},body:{}});
  check('logout da sessao A (204)',logout.status===204,{status:logout.status});
  const afterLogout=await request(origin,'/api/v1/restaurant/dashboard',{cookie:a.cookie});
  check('sessao A recusada depois do logout (401)',afterLogout.status===401,{status:afterLogout.status});
  return {ok:results.every(r=>r.ok),results,load};
 }finally{
  for(const s of sockets)s.destroy?.();
  // Garante que nenhuma sessão de teste fique ativa, mesmo em falha no meio.
  for(const cookie of cookies){try{await request(origin,'/api/v1/auth/logout',{method:'POST',cookie,headers:{origin},body:{}});}catch{}}
 }
}

if(import.meta.url===`file://${process.argv[1]}`){
 const origin=process.env.VERTICE_PROOF_ORIGIN||HOMOLOG_ORIGIN;
 const allowLocal=process.env.VERTICE_PROOF_ALLOW_LOCAL==='1';
 const report=await runProofs({origin,slug:process.env.VERTICE_PROOF_SLUG,password:process.env.VERTICE_PROOF_PASSWORD,allowLocal,
  loadSeconds:Number(process.env.VERTICE_PROOF_LOAD_SECONDS||20)}).catch(error=>({ok:false,error:String(error.message||error).slice(0,200),results:[]}));
 const summary={ok:report.ok,target:origin===HOMOLOG_ORIGIN?'homologation':'local',at:new Date().toISOString(),results:report.results,load:report.load??null,error:report.error};
 if(process.env.VERTICE_PROOF_REPORT){(await import('node:fs')).writeFileSync(process.env.VERTICE_PROOF_REPORT,JSON.stringify(summary,null,2));}
 console.log(JSON.stringify({ok:summary.ok,checks:summary.results.length,failed:summary.results.filter(r=>!r.ok).map(r=>r.name),load:summary.load,error:summary.error}));
 process.exit(summary.ok?0:1);
}
