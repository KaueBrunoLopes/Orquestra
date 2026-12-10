import {useEffect,useMemo,useRef,useState} from 'react';
import {api,post,ApiError,humanError,makeIdempotency} from '../shared/api';
import {useStaffStream} from '../shared/useStaffStream';
import {useArrivalAlert,useScreenWakeLock} from '../shared/staffAlerts';
type Stage={label:string;state:'RECEIVED'|'IN_PREPARATION'|'READY'};
type Station={id:string;name:string;flow:Stage[]};
type Config={mode:'CENTRAL'|'SECTORS';flow:Stage[];stations:Station[];assignments:Record<string,string>};
type Settings={config:Config;revision:number;products:{id:string;name:string}[]};
type Item={id:string;roundId?:string;createdAt?:string;name:string;quantity:number;note:string;state:string;revision:number;stationId:string|null;stationName:string;flow:Stage[];step:number;tableId:string;tableLabel:string;serviceKind?:'TABLE'|'COUNTER';seatNumber:number|null;deliveryEvidence:string|null};
type Snapshot={items:Item[];truncated:boolean};
const base='/vertice/kitchen/';
const defaultFlow:Stage[]=[{label:'Recebido',state:'RECEIVED'},{label:'Em preparo',state:'IN_PREPARATION'},{label:'Pronto',state:'READY'}];
function FlowEditor({flow,onChange}:{flow:Stage[];onChange:(flow:Stage[])=>void}){
 return <div>{flow.map((s,i)=><div key={i} className="inline-controls"><label>{s.state==='RECEIVED'?'Entrada':s.state==='READY'?'Pronto':'Etapa de preparo'}<input required minLength={2} maxLength={60} value={s.label} onChange={e=>onChange(flow.map((x,j)=>j===i?{...x,label:e.target.value}:x))}/></label>{s.state==='IN_PREPARATION'&&flow.length>3&&<button type="button" className="btn secondary small" onClick={()=>onChange(flow.filter((_,j)=>j!==i))}>Remover etapa</button>}</div>)}<button type="button" className="btn secondary small" disabled={flow.length>=12} onClick={()=>onChange([...flow.slice(0,-1),{label:'Nova etapa',state:'IN_PREPARATION'},flow[flow.length-1]])}>Adicionar etapa de preparo</button></div>;
}
export function StaffKitchenSettings({csrfToken}:{csrfToken:string}){
 const [settings,setSettings]=useState<Settings|null>(null),[config,setConfig]=useState<Config|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 async function load(){try{const result=await api<Settings>(base+'settings');setSettings(result);setConfig(result.config);}catch(e){if(e instanceof ApiError&&[403,404].includes(e.status))setSettings(null);else setError(humanError(e));}}
 useEffect(()=>{void load();},[]);
 async function save(){
  if(!config||!settings||busy||!navigator.onLine)return;setBusy(true);setError('');setNotice('');
  try{await api(base+'settings',{method:'PATCH',headers:{'content-type':'application/json','X-CSRF-Token':csrfToken},body:JSON.stringify({config,revision:settings.revision})});await load();setNotice('Configuração salva para novos pedidos. Itens anteriores mantêm o fluxo original.');}catch(e){setError(e instanceof ApiError&&e.status===409?'A configuração mudou. Atualize antes de salvar.':humanError(e));}finally{setBusy(false);}
 }
 if(!settings||!config)return error?<p role="alert">{error}</p>:null;
 return <section><h2>Configuração de produção</h2>{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 <button className="btn secondary small" type="button" disabled={busy} onClick={()=>void load()}>Atualizar configuração da cozinha</button>
 <form onSubmit={e=>{e.preventDefault();void save();}}><fieldset disabled={busy}>
 <label>Organização<select value={config.mode} onChange={e=>setConfig({...config,mode:e.target.value as Config['mode']})}><option value="CENTRAL">Fila central</option><option value="SECTORS">Por setores</option></select></label>
 <h3>Fluxo da fila central</h3><FlowEditor flow={config.flow} onChange={flow=>setConfig({...config,flow})}/>
 {config.mode==='SECTORS'&&<><h3>Setores</h3>{config.stations.map(s=><article key={s.id}><label>Nome do setor<input required minLength={2} maxLength={80} value={s.name} onChange={e=>setConfig({...config,stations:config.stations.map(x=>x.id===s.id?{...x,name:e.target.value}:x)})}/></label><FlowEditor flow={s.flow} onChange={flow=>setConfig({...config,stations:config.stations.map(x=>x.id===s.id?{...x,flow}:x)})}/><button type="button" className="btn secondary small" onClick={()=>setConfig({...config,stations:config.stations.filter(x=>x.id!==s.id),assignments:Object.fromEntries(Object.entries(config.assignments).filter(([,id])=>id!==s.id))})}>Remover setor de novos pedidos</button></article>)}<button type="button" className="btn secondary small" disabled={config.stations.length>=20} onClick={()=>setConfig({...config,stations:[...config.stations,{id:'vks_'+crypto.randomUUID(),name:'Novo setor',flow:defaultFlow.map(x=>({...x}))}]})}>Adicionar setor</button>
 <h3>Roteamento por produto</h3>{settings.products.map(p=><label key={p.id}>{p.name}<select value={config.assignments[p.id]??''} onChange={e=>{const assignments={...config.assignments};if(e.target.value)assignments[p.id]=e.target.value;else delete assignments[p.id];setConfig({...config,assignments});}}><option value="">Fila central</option>{config.stations.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>)}</>}
 <button className="btn" disabled={config.mode==='SECTORS'&&!config.stations.length}>Salvar configuração da produção</button></fieldset></form></section>;
}
export function StaffKitchen({csrfToken,viewKds,viewSalon,updateKds}:{csrfToken:string;viewKds:boolean;viewSalon:boolean;updateKds:boolean}){
 const [queue,setQueue]=useState<Snapshot|null>(null),[salon,setSalon]=useState<Snapshot|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[station,setStation]=useState('all'),[online,setOnline]=useState(navigator.onLine);
 const [clock,setClock]=useState(Date.now()),[compact,setCompact]=useState(false),[expanded,setExpanded]=useState<Record<string,boolean>>({}),[filter,setFilter]=useState('all');
 const board=useRef<HTMLElement|null>(null),[cardsOnly,setCardsOnly]=useState(false);
 useEffect(()=>{const changed=()=>{if(!document.fullscreenElement)setCardsOnly(false);};const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setCardsOnly(false);};document.addEventListener('fullscreenchange',changed);document.addEventListener('keydown',key);return()=>{document.removeEventListener('fullscreenchange',changed);document.removeEventListener('keydown',key);};},[]);
 useEffect(()=>{const timer=window.setInterval(()=>setClock(Date.now()),15000);return()=>window.clearInterval(timer);},[]);
 const command=useRef<{id:string;body:{expectedRevision:number;idempotencyKey:string}}|null>(null),lock=useRef(false),loadVersion=useRef(0);
 async function load(){
  const version=++loadVersion.current;
  const request=async(path:string)=>{try{return await api<Snapshot>(base+path);}catch(e){if(e instanceof ApiError&&[401,403,404].includes(e.status))return null;throw e;}};
  try{const [q,s]=await Promise.all([viewKds?request('queue'):Promise.resolve(null),viewSalon?request('salon'):Promise.resolve(null)]);if(version===loadVersion.current){setQueue(q);setSalon(s);}}
  catch(e){if(version===loadVersion.current)setError(humanError(e));}
 }
 useEffect(()=>{void load();const update=()=>setOnline(navigator.onLine);window.addEventListener('online',update);window.addEventListener('offline',update);return()=>{loadVersion.current++;window.removeEventListener('online',update);window.removeEventListener('offline',update);};},[viewKds,viewSalon]);
 const status=useStaffStream(!!queue||!!salon,()=>void load());
 // Item novo na fila do setor escolhido toca e vibra; a tela da cozinha fica acesa.
 const arrivals=useMemo(()=>queue?queue.items.map(i=>({id:i.id,relevant:i.state==='RECEIVED'&&(station==='all'||(i.stationId??'central')===station)})):null,[queue,station]);
 useArrivalAlert(arrivals,'kitchen');
 useScreenWakeLock(!!queue);
 useEffect(()=>{if(!uncertain)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[uncertain]);
 async function advance(item?:Item){
  if(lock.current||!online||!navigator.onLine)return;
  if(!command.current&&item)command.current={id:item.id,body:{expectedRevision:item.revision,idempotencyKey:makeIdempotency()}};
  if(!command.current)return;lock.current=true;setBusy(true);setError('');
  try{await post(base+'items/'+command.current.id+'/advance',command.current.body,{'content-type':'application/json','X-CSRF-Token':csrfToken});command.current=null;setUncertain(false);await load();}
  catch(e){if(uncertain||!(e instanceof ApiError)||e.status===0||e.status>=500||e.status===429){setUncertain(true);setError('A conexão falhou antes da confirmação. Toque em “Conferir se foi registrado”.');}else{command.current=null;setUncertain(false);setError(e.code==='KDS_CONFLICT'?'O item mudou. Confira a fila atualizada.':humanError(e));await load();}}
  finally{lock.current=false;setBusy(false);}
 }
 if(!queue&&!salon&&!error)return null;
 const groups=[...new Map((queue?.items??[]).map(i=>[i.stationId??'central',i.stationName])).entries()];
 const visible=(queue?.items??[]).filter(i=>(station==='all'||(i.stationId??'central')===station)&&(filter==='all'||(filter==='active'?['RECEIVED','IN_PREPARATION'].includes(i.state):i.state===filter)));
 const wait=(i:Item)=>i.createdAt&&Number.isFinite(Date.parse(i.createdAt))?Math.max(0,Math.floor((clock-Date.parse(i.createdAt))/60000)):null;
 const grouped=new Map<string,Item[]>();for(const i of visible){const key=(i.roundId??i.id)+':'+(i.stationId??'central');grouped.set(key,[...(grouped.get(key)??[]),i]);}
 const cards=[...grouped.entries()].map(([id,items])=>({id,items,minutes:Math.max(-1,...items.filter(i=>['RECEIVED','IN_PREPARATION'].includes(i.state)).map(i=>wait(i)??-1))})).sort((a,b)=>b.minutes-a.minutes||a.id.localeCompare(b.id));
 const activeItems=(queue?.items??[]).filter(i=>['RECEIVED','IN_PREPARATION'].includes(i.state));
 async function fullscreen(){if(cardsOnly){setCardsOnly(false);if(document.fullscreenElement===board.current)await document.exitFullscreen().catch(()=>{});return;}setCardsOnly(true);try{await board.current?.requestFullscreen?.();}catch{/* fallback: modo imersivo CSS, sem cabeçalho */}}
 return <section ref={board} className={'staff-kds-board'+(cardsOnly?' cards-only':'')}>{cardsOnly&&<button className="btn secondary small staff-kds-exit" type="button" onClick={()=>void fullscreen()} aria-label="Sair da tela cheia">Sair da tela cheia</button>}<h2>Produção e salão</h2><p className={!online?'staff-kds-offline':undefined} role="status">{status==='live'?'Atualização em tempo real':!online?'Sem conexão — alterações bloqueadas':'Reconectando / conferência periódica'}</p>{error&&<p role="alert">{error}</p>}
 <button className="btn secondary small staff-kds-refresh" type="button" disabled={!online||busy} onClick={()=>void load()}>Atualizar produção</button>{uncertain&&<button className="btn" type="button" disabled={!online||busy} onClick={()=>void advance()}>Conferir se foi registrado</button>}
 {queue&&<><div className="staff-kds-controls"><h3>Cozinha digital</h3><label>Setor<select value={station} onChange={e=>setStation(e.target.value)}><option value="all">Todos</option>{groups.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label><label>Exibir<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="active">Em aberto</option><option value="RECEIVED">Recebidos</option><option value="IN_PREPARATION">Em preparo</option><option value="READY">Prontos</option><option value="CANCELLED">Cancelados</option><option value="all">Todos</option></select></label><button className="btn secondary small" type="button" aria-pressed={compact} onClick={()=>setCompact(v=>!v)}>{compact?'Modo operacional':'Modo compacto'}</button><button className="btn secondary small" type="button" onClick={()=>void fullscreen()}>Tela cheia — somente cards</button></div>
 <div className="staff-kds-kpis"><div><strong>{activeItems.length}</strong><span>Itens em aberto</span></div><div><strong>{activeItems.filter(i=>(wait(i)??-1)>=16).length}</strong><span>Itens há 16+ min</span></div><div><strong>{queue.items.filter(i=>i.state==='READY').length}</strong><span>Itens prontos</span></div></div>
 {queue.truncated&&<p role="alert">Fila acima do limite de visualização. Confira os pedidos pendentes antes de continuar.</p>}
 <div className={'staff-kds-grid'+(compact?' compact':'')}>{cards.map(({id,items,minutes})=>{const first=items[0],open=expanded[id]??!compact,tone=minutes<0?'neutral':minutes>=16?'critical':minutes>=11?'late':minutes>=6?'warning':'fresh';return <article key={id} className={'staff-kds-ticket '+tone}><button type="button" className="staff-kds-ticket-head" aria-expanded={open} onClick={()=>setExpanded(v=>({...v,[id]:!open}))}><div><strong>{first.serviceKind==='COUNTER'?first.tableLabel:'Mesa '+first.tableLabel}</strong><span>{first.stationName} · {items.reduce((n,i)=>n+i.quantity,0)} un.</span></div><div><strong>{minutes>=0?minutes+' min':'—'}</strong><span>{minutes>=16?'Urgente':minutes>=11?'Atrasado':minutes>=6?'Atenção':minutes>=0?'Em espera':'Finalizado / sem horário'}</span></div></button>{open&&<div className="staff-kds-ticket-body">{items.map(i=><div key={i.id} className={'staff-kds-item '+(i.state==='CANCELLED'?'cancelled':'')}><strong>{i.quantity} × {i.name}</strong><span>{i.seatNumber?'Cadeira '+i.seatNumber:'Coletivo'} · {i.state==='CANCELLED'?'CANCELADO — não produzir':i.state==='READY'?'Pronto · entrega presumida':i.flow[i.step]?.label??i.state}</span>{i.note&&<p className="staff-kds-note">Obs.: {i.note}</p>}{updateKds&&['RECEIVED','IN_PREPARATION'].includes(i.state)&&i.flow[i.step+1]&&<button className="btn" type="button" disabled={!online||busy||uncertain} onClick={()=>void advance(i)}>Avançar: {i.flow[i.step+1].label}</button>}</div>)}</div>}</article>;})}</div>{!cards.length&&<p role="status">Nenhum item neste filtro.</p>}</>}
 {salon&&!cardsOnly&&<><h3>Itens prontos para o salão</h3>{salon.truncated&&<p role="alert">Há mais itens prontos do que os exibidos.</p>}{salon.items.map(i=><article className="panel" key={i.id}><strong>{i.serviceKind==='COUNTER'?i.tableLabel:'Mesa '+i.tableLabel} — {i.quantity} × {i.name}</strong><p>{i.deliveryEvidence==='AUTO_ASSUMED'?'Pronto · entrega presumida pelo sistema (não confirmação física)':'Pronto · evidência de entrega não disponível'}</p></article>)}{!salon.items.length&&<p>Nenhum item pronto.</p>}</>}
 </section>;
}
