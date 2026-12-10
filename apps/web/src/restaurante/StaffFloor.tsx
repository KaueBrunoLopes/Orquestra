import {useEffect,useMemo,useRef,useState} from 'react';
import {api,post,ApiError,humanError} from '../shared/api';
import {useStaffStream} from '../shared/useStaffStream';
import {CALL_SECTORS,SECTOR_LABEL,isLate,lateMinutes,routingOf,sortCalls,type CallRouting,type CallSector} from '../shared/calls';
import {useArrivalAlert} from '../shared/staffAlerts';
import './callRouting.css';

/** Mesas e chamados do painel individual (matriz §5: garçom/caixa veem mesas e chamados).
 * A equipe marca "Chamar garçom" e pedidos rápidos como atendidos (decisão de 05/12/2026).
 * Pedido de conta e liberar mesa continuam no painel do restaurante (legado intacto). */
type FloorTable={id:string;label:string;status:'ACTIVE'|'BLOCKED';occupied:boolean;openedAt:string|null;waiterPending:number;billPending:number;quickPending:number};
type FloorRequest={id:string;type:'BILL'|'WAITER'|'QUICK';itemLabel:string|null;quantity?:number;createdAt:string;tableId:string;tableLabel:string}&Partial<CallRouting>;
/** Setor escolhido fica guardado só neste aparelho (cada garçom vê o seu). */
const SECTOR_KEY='orquestra.equipe.setor';
const savedSector=():CallSector|'ALL'=>{try{const v=localStorage.getItem(SECTOR_KEY);return v&&CALL_SECTORS.includes(v as CallSector)?v as CallSector:'ALL';}catch{return 'ALL';}};
type Floor={tables:FloorTable[];requests:FloorRequest[];serverTime:string};

const requestTitle=(r:FloorRequest)=>r.type==='BILL'?'Pediu a conta':r.type==='WAITER'?'Chamou o garçom':'Pedido rápido'+(r.itemLabel?': '+((r.quantity??1)>1?r.quantity+'× ':'')+r.itemLabel:'');
function tableState(t:FloorTable):{key:string;label:string}{
 if(t.status==='BLOCKED')return {key:'blocked',label:'Bloqueada'};
 if(t.billPending)return {key:'bill',label:'Pediu a conta'};
 if(t.waiterPending)return {key:'waiter',label:'Chamou o garçom'};
 if(t.quickPending)return {key:'quick',label:'Pedido rápido'};
 return t.occupied?{key:'occupied',label:'Ocupada'}:{key:'free',label:'Livre'};
}
function elapsed(from:string,nowMs:number){
 const minutes=Math.max(0,Math.floor((nowMs-Date.parse(from))/60000));
 return minutes<1?'agora':minutes<60?`há ${minutes} min`:`há ${Math.floor(minutes/60)} h ${minutes%60} min`;
}

export function StaffFloor({csrfToken,canOpenOrders=false,restaurantSlug='',onOpenOrders}:{csrfToken:string;canOpenOrders?:boolean;restaurantSlug?:string;onOpenOrders?:(id:string)=>void}){
 const [floor,setFloor]=useState<Floor|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[online,setOnline]=useState(navigator.onLine);
 const [attending,setAttending]=useState(''),[sector,setSector]=useState<CallSector|'ALL'>(savedSector);
 const chooseSector=(v:CallSector|'ALL')=>{setSector(v);try{if(v==='ALL')localStorage.removeItem(SECTOR_KEY);else localStorage.setItem(SECTOR_KEY,v);}catch{/* aparelho sem armazenamento */}};
 const attendLock=useRef(false);
 const [clock,setClock]=useState(Date.now());
 const skew=useRef(0),version=useRef(0);
 async function load(){
  const v=++version.current;setBusy(true);
  try{const result=await api<Floor>('/vertice/staff/floor');if(v!==version.current)return;skew.current=Date.parse(result.serverTime)-Date.now();setFloor(result);setError('');setClock(Date.now());}
  catch(e){if(v!==version.current)return;if(e instanceof ApiError&&[403,404].includes(e.status))setFloor(null);else setError(humanError(e));}
  finally{if(v===version.current)setBusy(false);}
 }
 useEffect(()=>{
  void load();
  const update=()=>setOnline(navigator.onLine);
  const tick=window.setInterval(()=>setClock(Date.now()),30000);
  window.addEventListener('online',update);window.addEventListener('offline',update);
  return()=>{version.current++;window.clearInterval(tick);window.removeEventListener('online',update);window.removeEventListener('offline',update);};
 },[]);
 const status=useStaffStream(!!floor,()=>void load());
 // Som/vibração só para chamado novo do setor escolhido neste aparelho.
 const arrivals=useMemo(()=>floor?floor.requests.map(r=>({id:r.id,relevant:sector==='ALL'||routingOf(r).sector===sector})):null,[floor,sector]);
 useArrivalAlert(arrivals,'call');
 async function attend(r:FloorRequest){
  if(attendLock.current||!navigator.onLine)return;attendLock.current=true;setAttending(r.id);setError('');setNotice('');
  try{await post('/vertice/calls/'+encodeURIComponent(r.id)+'/attend',{},{'content-type':'application/json','X-CSRF-Token':csrfToken});setNotice(`Mesa ${r.tableLabel}: chamado marcado como atendido.`);}
  catch(e){if(e instanceof ApiError&&e.code==='REQUEST_STATE_CONFLICT')setNotice('Este chamado já foi atendido ou a mesa foi liberada.');else if(e instanceof ApiError&&e.code==='STAFF_BILL_IN_RESTAURANT_PANEL')setError('Pedido de conta: conclua no painel do restaurante.');else setError(humanError(e));}
  finally{attendLock.current=false;setAttending('');await load();}
 }
 if(!floor&&!error)return null;
 const nowMs=clock+skew.current;
 const tables=floor?.tables??[],requests=floor?.requests??[];
 const shown=sortCalls(sector==='ALL'?requests:requests.filter(r=>routingOf(r).sector===sector),nowMs),late=requests.filter(r=>isLate(r,nowMs)).length;
 const occupied=tables.filter(t=>t.occupied).length,free=tables.filter(t=>!t.occupied&&t.status==='ACTIVE').length;
 return <section className="staff-floor" aria-labelledby="staff-floor-title">
  <header className="staff-section-header">
   <div><h2 id="staff-floor-title">Mesas e chamados</h2><p role="status">{status==='live'?'Atualização em tempo real':!online?'Sem conexão — dados podem estar desatualizados':'Reconectando · conferência a cada minuto'}</p></div>
   <button type="button" className="btn secondary small" disabled={busy||!online} onClick={()=>void load()}>Atualizar mesas</button>
  </header>
  {error&&<p className="notice error" role="alert">{error}</p>}
  {notice&&<p className="notice success" role="status">{notice}</p>}
  {floor&&<>
   <div className="staff-kpis">
    <div className="staff-kpi free"><strong>{free}</strong><span>Livres</span></div>
    <div className="staff-kpi occupied"><strong>{occupied}</strong><span>Ocupadas</span></div>
    <div className="staff-kpi pending"><strong>{requests.length}</strong><span>Chamados</span></div>
    {late>0&&<div className="staff-kpi late"><strong>{late}</strong><span>Atrasados</span></div>}
   </div>
   <h3>Chamados pendentes</h3>
   <div className="staff-sector-filter" role="group" aria-label="Filtrar chamados por setor">
    {(['ALL',...CALL_SECTORS] as const).map(v=>{const count=v==='ALL'?requests.length:requests.filter(r=>routingOf(r).sector===v).length;
     return <button key={v} type="button" className={'staff-sector-chip'+(sector===v?' is-active':'')} aria-pressed={sector===v} onClick={()=>chooseSector(v)}>{v==='ALL'?'Todos':SECTOR_LABEL[v]} <span>{count}</span></button>;})}
   </div>
   {shown.length?<ul className="staff-call-list">{shown.map(r=>{const route=routingOf(r),overdue=isLate(r,nowMs);return <li key={r.id} className={'staff-call '+r.type.toLowerCase()+(overdue?' is-late':'')+(route.urgent?' is-urgent':'')}>
    <span className="staff-call-type">{requestTitle(r)}</span><strong>Mesa {r.tableLabel}</strong><small>{elapsed(r.createdAt,nowMs)}</small>
    <span className="staff-call-tags"><span className="staff-call-sector">{SECTOR_LABEL[route.sector]}</span>{route.urgent&&<span className="staff-call-urgent">Urgente</span>}
     {overdue?<span className="staff-call-late">Atrasado{lateMinutes(r,nowMs)>0?` ${lateMinutes(r,nowMs)} min`:''}</span>:<span className="staff-call-sla">Prazo {route.slaMinutes} min</span>}</span>
    {r.type==='BILL'?<p className="staff-call-note">Concluir a conta no painel do restaurante.</p>:<button type="button" className="btn small" aria-label={`Marcar como atendido: mesa ${r.tableLabel}, ${requestTitle(r).toLowerCase()}`} disabled={!online||!!attending} onClick={()=>void attend(r)}>{attending===r.id?'Enviando…':'Marcar como atendido'}</button>}
   </li>;})}</ul>:<p className="staff-empty">{requests.length?`Nenhum chamado para ${sector==='ALL'?'este filtro':SECTOR_LABEL[sector]}.`:'Nenhum chamado pendente.'}</p>}
   <p className="hint">Pedido de conta e liberação da mesa continuam no painel do restaurante.</p>
   <h3>Mesas</h3>
   {tables.length?<ul className="staff-table-grid">{tables.map(t=>{const s=tableState(t);return <li key={t.id} className={'staff-table '+s.key}>
    <strong>{t.label}</strong><span>{s.label}</span>{t.occupied&&t.openedAt&&<small>Aberta {elapsed(t.openedAt,nowMs)}</small>}{canOpenOrders&&t.occupied&&t.status==='ACTIVE'&&(onOpenOrders?<button className="btn secondary small" type="button" aria-label={'Abrir comanda '+t.label} onClick={()=>onOpenOrders(t.id)}>Abrir comanda</button>:<a className="btn secondary small" href={'/equipe?'+new URLSearchParams({restaurante:restaurantSlug,area:'comandas',mesa:t.id})}>Abrir comanda</a>)}
   </li>;})}</ul>:<p className="staff-empty">Nenhuma mesa cadastrada.</p>}
  </>}
 </section>;
}
