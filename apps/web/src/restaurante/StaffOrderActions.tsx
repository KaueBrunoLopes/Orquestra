import {useEffect,useMemo,useRef,useState} from 'react';
import {api,post,ApiError,humanError,makeIdempotency} from '../shared/api';
import {askConfirm} from '../shared/confirmDialog';
import {useStaffStream} from '../shared/useStaffStream';
import {useArrivalAlert} from '../shared/staffAlerts';
type PendingRound={id:string;tableLabel:string;expectedRevision:number;items:{name:string;quantity:number;note:string}[]};
type CancelItem={id:string;name:string;quantity:number;note:string;state:string;expectedRevision:number;tableLabel:string;seatNumber:number|null};
type Queue={pendingRounds:PendingRound[];cancellableItems:CancelItem[]};
type Command={path:string;body:{idempotencyKey:string;expectedRevision:number;reason?:string}};
const base='/vertice/orders';
const states:Record<string,string>={AWAITING_APPROVAL:'Aguardando aprovação',RECEIVED:'Recebido',IN_PREPARATION:'Em preparo'};
export function StaffOrderActions({csrfToken}:{csrfToken:string}){
 const [queue,setQueue]=useState<Queue|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[pending,setPending]=useState(false);
 const [reason,setReason]=useState<Record<string,string>>({}),[online,setOnline]=useState(navigator.onLine);
 const lock=useRef(false),command=useRef<Command|null>(null);
 useEffect(()=>{const update=()=>setOnline(navigator.onLine);window.addEventListener('online',update);window.addEventListener('offline',update);return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};},[]);
 async function load(){
  try{setQueue(await api<Queue>(base+'/actions/queue'));}
  catch(e){if(e instanceof ApiError&&(e.status===403||e.status===404))setQueue(null);else setError(humanError(e));}
 }
 useEffect(()=>{void load();},[]);
 // Pedido NFC aguardando aprovação aparece sozinho (antes exigia "Atualizar") e toca ao chegar.
 useStaffStream(!!queue,()=>void load());
 const arrivals=useMemo(()=>queue?queue.pendingRounds.map(r=>({id:r.id,relevant:true})):null,[queue]);
 useArrivalAlert(arrivals,'order');
 useEffect(()=>{if(!pending)return;const guard=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',guard);return()=>window.removeEventListener('beforeunload',guard);},[pending]);
 async function execute(next?:Command){
  if(lock.current||!online||!navigator.onLine)return;
  if(next&&!command.current)command.current=next;
  if(!command.current)return;
  const retry=pending;
  lock.current=true;setBusy(true);setPending(true);setError('');setNotice('');
  try{
   await post(command.current.path,command.current.body,{'content-type':'application/json','X-CSRF-Token':csrfToken});
   command.current=null;setPending(false);setReason({});setNotice('Operação registrada.');await load();
  }catch(e){
   if(retry||!(e instanceof ApiError)||e.status===0||e.status>=500||e.status===429)setError('A conexão falhou antes da confirmação. Toque em “Conferir se foi registrado” antes de repetir a ação.');
   else{command.current=null;setPending(false);setError(e.code==='ORDER_STATE_CONFLICT'?'O item ou comanda mudou. Revise o estado atualizado.':humanError(e));await load();}
  }finally{setBusy(false);lock.current=false;}
 }
 if(!queue&&!error)return null;
 return <section><h2>Aprovação e cancelamento</h2>{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  <button type="button" className="btn secondary small" disabled={!online||busy||pending} onClick={()=>void load()}>Atualizar solicitações</button>
  {pending&&<button type="button" className="btn" disabled={!online||busy} onClick={()=>void execute()}>Conferir se foi registrado</button>}
  {queue?.pendingRounds.map(r=><article key={r.id}><h3>Mesa {r.tableLabel} — pedido NFC</h3><ul>{r.items.map((i,j)=><li key={j}>{i.quantity} × {i.name}{i.note?' · '+i.note:''}</li>)}</ul><button className="btn" type="button" disabled={!online||busy||pending} onClick={()=>void execute({path:base+'/rounds/'+r.id+'/approve',body:{idempotencyKey:makeIdempotency(),expectedRevision:r.expectedRevision}})}>Aprovar rodada</button></article>)}
  {queue?.cancellableItems.map(i=><article key={i.id}><h3>{i.quantity} × {i.name}</h3><p>Mesa {i.tableLabel}{i.seatNumber?' · Cadeira '+i.seatNumber:''} · {states[i.state]??i.state}</p>{i.note&&<p>{i.note}</p>}<label>Motivo do cancelamento<input value={reason[i.id]??''} disabled={busy||pending} maxLength={160} onChange={e=>setReason(v=>({...v,[i.id]:e.target.value}))}/></label><button type="button" className="btn secondary small" disabled={!online||busy||pending||(reason[i.id]??'').trim().length<2} onClick={async()=>{if(await askConfirm('Cancelar preparo deste item? A cobrança não será estornada automaticamente.'))void execute({path:base+'/items/'+i.id+'/cancel',body:{idempotencyKey:makeIdempotency(),expectedRevision:i.expectedRevision,reason:reason[i.id].trim()}});}}>Cancelar preparo</button></article>)}
  {queue&&!queue.pendingRounds.length&&!queue.cancellableItems.length&&<p>Nenhum pedido disponível para estas ações.</p>}
 </section>;
}
