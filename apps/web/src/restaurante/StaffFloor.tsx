import {useEffect,useRef,useState} from 'react';
import {api,ApiError,humanError} from '../shared/api';
import {useStaffStream} from '../shared/useStaffStream';

/** Mesas e chamados do painel individual (matriz §5: garçom/caixa veem mesas e chamados).
 * Somente leitura: atender, liberar mesa e conta continuam no painel do restaurante (legado intacto). */
type FloorTable={id:string;label:string;status:'ACTIVE'|'BLOCKED';occupied:boolean;openedAt:string|null;waiterPending:number;billPending:number;quickPending:number};
type FloorRequest={id:string;type:'BILL'|'WAITER'|'QUICK';itemLabel:string|null;createdAt:string;tableId:string;tableLabel:string};
type Floor={tables:FloorTable[];requests:FloorRequest[];serverTime:string};

const requestTitle=(r:FloorRequest)=>r.type==='BILL'?'Pediu a conta':r.type==='WAITER'?'Chamou o garçom':'Pedido rápido'+(r.itemLabel?': '+r.itemLabel:'');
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

export function StaffFloor(){
 const [floor,setFloor]=useState<Floor|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[online,setOnline]=useState(navigator.onLine);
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
 if(!floor&&!error)return null;
 const nowMs=clock+skew.current;
 const tables=floor?.tables??[],requests=floor?.requests??[];
 const occupied=tables.filter(t=>t.occupied).length,free=tables.filter(t=>!t.occupied&&t.status==='ACTIVE').length;
 return <section className="staff-floor" aria-labelledby="staff-floor-title">
  <header className="staff-section-header">
   <div><h2 id="staff-floor-title">Mesas e chamados</h2><p role="status">{status==='live'?'Atualização em tempo real':!online?'Sem conexão — dados podem estar desatualizados':'Reconectando · conferência a cada minuto'}</p></div>
   <button type="button" className="btn secondary small" disabled={busy||!online} onClick={()=>void load()}>Atualizar mesas</button>
  </header>
  {error&&<p className="notice error" role="alert">{error}</p>}
  {floor&&<>
   <div className="staff-kpis">
    <div className="staff-kpi free"><strong>{free}</strong><span>Livres</span></div>
    <div className="staff-kpi occupied"><strong>{occupied}</strong><span>Ocupadas</span></div>
    <div className="staff-kpi pending"><strong>{requests.length}</strong><span>Chamados</span></div>
   </div>
   <h3>Chamados pendentes</h3>
   {requests.length?<ul className="staff-call-list">{requests.map(r=><li key={r.id} className={'staff-call '+r.type.toLowerCase()}>
    <span className="staff-call-type">{requestTitle(r)}</span><strong>Mesa {r.tableLabel}</strong><small>{elapsed(r.createdAt,nowMs)}</small>
   </li>)}</ul>:<p className="staff-empty">Nenhum chamado pendente.</p>}
   <p className="hint">Para atender um chamado ou liberar a mesa, use o painel do restaurante.</p>
   <h3>Mesas</h3>
   {tables.length?<ul className="staff-table-grid">{tables.map(t=>{const s=tableState(t);return <li key={t.id} className={'staff-table '+s.key}>
    <strong>{t.label}</strong><span>{s.label}</span>{t.occupied&&t.openedAt&&<small>Aberta {elapsed(t.openedAt,nowMs)}</small>}
   </li>;})}</ul>:<p className="staff-empty">Nenhuma mesa cadastrada.</p>}
  </>}
 </section>;
}
