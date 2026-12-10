import {useEffect,useRef,useState} from 'react';
import {api,post,ApiError,humanError,makeIdempotency} from '../shared/api';
import './StaffPrint.css';
type Line={id:string;name:string;quantity:number;note:string;tableLabel:string;seatNumber:number|null;cancelled:number;stationName:string};
type Profile={preferred:string|null;backup:string|null};
type Profiles=Record<string,Profile>;
type Job={id:string;roundId:string;stationKey:string;ticketVersion:number;ticket:Line[];stale:boolean;attemptCount:number;lastAttemptId:string|null;events:{eventType:string}[]};
type Queue={jobs:Job[];profiles:Profiles;truncated:boolean};
type Preview={attemptId:string;action:'PRINT'|'REPRINT';printerSlot:string;printerLabel:string|null;ticket:Line[];ticketVersion:number};
const base='/vertice/print/';
const statuses:Record<string,string>={PRINT_UI_OPENED:'Prévia aberta — resultado não confirmado',PRINT_MANUAL_CONFIRMED:'Confirmada manualmente pelo operador',PRINT_FAILED:'Falha relatada',PRINT_UNKNOWN:'Resultado desconhecido'};
export function StaffPrintSettings({csrfToken}:{csrfToken:string}){
 const [data,setData]=useState<{revision:number;profiles:Profiles}|null>(null),[stations,setStations]=useState<{id:string;name:string}[]>([]),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 async function load(){try{const result=await api<{revision:number;profiles:Profiles}>(base+'settings');const cfg=await api<{config:{stations:{id:string;name:string}[]}}>('/vertice/kitchen/settings');setData(result);setStations([{id:'central',name:'Fila central'},...cfg.config.stations]);}catch(e){if(e instanceof ApiError&&[403,404].includes(e.status))setData(null);else setError(humanError(e));}}
 useEffect(()=>{void load();},[]);
 async function save(){if(!data||busy||!navigator.onLine)return;setBusy(true);setError('');try{setData(await api(base+'settings',{method:'PATCH',headers:{'content-type':'application/json','X-CSRF-Token':csrfToken},body:JSON.stringify(data)}));setNotice('Identificadores salvos. A seleção física da impressora é feita no navegador.');}catch(e){setError(humanError(e));}finally{setBusy(false);}}
 if(!data)return error?<p role="alert">{error}</p>:null;
 return <section><h2>Impressoras manuais por setor</h2><p>Cadastre a identificação da impressora principal e reserva. Não conecta equipamentos automaticamente.</p>{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}<form onSubmit={e=>{e.preventDefault();void save();}}><fieldset disabled={busy}>{stations.map(s=><article key={s.id}><h3>{s.name}</h3>{(['preferred','backup'] as const).map(slot=><label key={slot}>{slot==='preferred'?'Preferencial':'Reserva'}<input maxLength={80} value={data.profiles[s.id]?.[slot]??''} onChange={e=>setData({...data,profiles:{...data.profiles,[s.id]:{...(data.profiles[s.id]??{preferred:null,backup:null}),[slot]:e.target.value.trim()?e.target.value:null}}})}/></label>)}</article>)}<button className="btn">Salvar identificadores</button></fieldset></form></section>;
}
export function StaffPrint({csrfToken,canPrint,canReprint}:{csrfToken:string;canPrint:boolean;canReprint:boolean}){
 const [queue,setQueue]=useState<Queue|null>(null),[preview,setPreview]=useState<Preview|null>(null),[slot,setSlot]=useState<Record<string,string>>({}),[error,setError]=useState(''),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[opened,setOpened]=useState(false),[reason,setReason]=useState('');
 const pending=useRef<{path:string;body:unknown;type:'attempt'|'refresh'|'event'|'sync'}|null>(null),lock=useRef(false);
 async function load(){try{setQueue(await api<Queue>(base+'jobs'));}catch(e){if(e instanceof ApiError&&[403,404].includes(e.status))setQueue(null);else setError(humanError(e));}}
 useEffect(()=>{void load();const timer=window.setInterval(()=>{if(!document.hidden&&navigator.onLine&&!lock.current)void load();},60000);return()=>window.clearInterval(timer);},[]);
 useEffect(()=>{if(!uncertain&&!preview)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[uncertain,preview]);
 async function execute(cmd?:NonNullable<typeof pending.current>){
  if(lock.current||!navigator.onLine)return;
  if(cmd&&!pending.current)pending.current=cmd;if(!pending.current)return;
  lock.current=true;setBusy(true);setError('');
  try{
   const {path,body,type}=pending.current;const result=await post<any>(path,body,{'content-type':'application/json','X-CSRF-Token':csrfToken});
   pending.current=null;setUncertain(false);
   if(type==='attempt'){setPreview(result);setOpened(false);setReason('');}
   if(type==='event'){if((body as any).eventType==='PRINT_UI_OPENED')setOpened(true);else{setPreview(null);setOpened(false);setReason('');}}
   await load();
  }catch(e){if(uncertain||!(e instanceof ApiError)||e.status===0||e.status>=500||e.status===429){setUncertain(true);setError('A conexão falhou antes da confirmação. Toque em “Conferir se foi registrado”; não imprima de novo.');}else{pending.current=null;setUncertain(false);setError(e.code==='PRINT_CONFLICT'?'O ticket, configuração ou tentativa mudou. Atualize a fila.':humanError(e));await load();}}
  finally{lock.current=false;setBusy(false);}
 }
 if(!queue&&!error&&!preview)return null;
 const report=(eventType:string)=>{if(preview)void execute({path:base+'attempts/'+preview.attemptId+'/events',body:{eventType,reason:eventType==='PRINT_FAILED'?reason:''},type:'event'});};
 return <section className="staff-print"><h2>Impressão manual</h2><p>O sistema registra tentativas, não confirma impressão física automaticamente.</p>{error&&<p role="alert">{error}</p>}
 <div className="inline-controls"><button className="btn secondary small" type="button" disabled={busy||uncertain} onClick={()=>void load()}>Atualizar fila</button>{canPrint&&<button className="btn secondary small" type="button" disabled={busy||uncertain||!!preview} onClick={()=>void execute({path:base+'jobs/sync',body:{},type:'sync'})}>Preparar tickets pendentes</button>}</div>
 {uncertain&&<button className="btn" type="button" disabled={busy} onClick={()=>void execute()}>Conferir se foi registrado</button>}
 {preview&&<div className="vertice-print-preview"><div className="vertice-print-ticket"><h3>{preview.action==='REPRINT'?'2ª VIA — REIMPRESSÃO':'PEDIDO'}</h3><p>Tentativa {preview.attemptId} · versão {preview.ticketVersion}</p>{preview.ticket.map(l=><article key={l.id}><strong>{l.cancelled?'CANCELADO — NÃO PRODUZIR: ':''}{l.quantity} × {l.name}</strong><p>{l.tableLabel.startsWith('Balcão ')?l.tableLabel:'Mesa '+l.tableLabel}{l.seatNumber?' · Cadeira '+l.seatNumber:''} · {l.stationName}</p>{l.note&&<p>{l.note}</p>}</article>)}</div>
 <p>Escolha manualmente {preview.printerLabel??'a impressora do navegador'}. Se o diálogo falhar, registre a falha.</p>
 {!opened?<button className="btn" type="button" disabled={busy||uncertain} onClick={()=>report('PRINT_UI_OPENED')}>Registrar abertura da prévia</button>:<button className="btn" type="button" disabled={busy||uncertain} onClick={()=>window.print()}>Abrir diálogo de impressão</button>}
 <label>Motivo da falha (opcional)<input maxLength={160} value={reason} onChange={e=>setReason(e.target.value)}/></label><div className="inline-controls"><button className="btn" type="button" disabled={!opened||busy||uncertain} onClick={()=>report('PRINT_MANUAL_CONFIRMED')}>Confirmar impressão manualmente</button><button className="btn secondary" type="button" disabled={busy||uncertain} onClick={()=>report('PRINT_FAILED')}>Relatar falha</button><button className="btn secondary" type="button" disabled={busy||uncertain} onClick={()=>report('PRINT_UNKNOWN')}>Resultado desconhecido</button></div></div>}
 {queue?.truncated&&<p role="alert">Há mais tickets do que os exibidos. Confira a fila.</p>}
 {queue?.jobs.map(j=>{const profile=queue.profiles[j.stationKey],attempted=j.attemptCount>0,last=j.events.find(e=>e.eventType!=='PRINT_UI_OPENED')??j.events.at(-1);
 const authorized=attempted?canReprint:canPrint;return <article className="panel" key={j.id}><h3>{j.ticket[0]?.stationName??'Fila central'} · ticket v{j.ticketVersion}</h3><p>{j.ticket.map(l=>l.quantity+' × '+l.name+' ('+(l.tableLabel.startsWith('Balcão ')?l.tableLabel:'Mesa '+l.tableLabel)+')').join(' · ')}</p><p>{j.stale?'Ticket desatualizado — gere nova versão':last?statuses[last.eventType]:attempted?'Tentativa registrada — resultado desconhecido':'Sem tentativa'}</p>
 {j.stale?<button className="btn secondary" type="button" disabled={!authorized||busy||uncertain||!!preview} onClick={()=>void execute({path:base+'jobs/'+j.id+'/refresh',body:{expectedVersion:j.ticketVersion,idempotencyKey:makeIdempotency()},type:'refresh'})}>Atualizar ticket</button>:<><label>Impressora<select value={slot[j.id]??'BROWSER'} onChange={e=>setSlot(v=>({...v,[j.id]:e.target.value}))}><option value="BROWSER">Selecionar no navegador</option>{profile?.preferred&&<option value="PREFERRED">{profile.preferred}</option>}{profile?.backup&&<option value="BACKUP">{profile.backup}</option>}</select></label><button className="btn" type="button" disabled={!authorized||busy||uncertain||!!preview} onClick={()=>void execute({path:base+'jobs/'+j.id+'/attempts',body:{action:attempted?'REPRINT':'PRINT',printerSlot:slot[j.id]??'BROWSER',idempotencyKey:makeIdempotency()},type:'attempt'})}>{attempted?'Reimprimir (2ª via)':'Preparar impressão'}</button></>}
 </article>;})}
 {queue&&!queue.jobs.length&&<p>Nenhum ticket disponível.</p>}</section>;
}
