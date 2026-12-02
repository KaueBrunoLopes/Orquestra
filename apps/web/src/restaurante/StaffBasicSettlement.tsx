import {useEffect,useRef,useState} from 'react';
import {api,post,ApiError,humanError,makeIdempotency} from '../shared/api';
type Occupancy={occupancyId:string;tableId:string;tableLabel:string;revision:number;balanceCents:number;pendingItems:number};
type Queue={billing:boolean;occupancies:Occupancy[]};
const base='/vertice/finance/basic/';
const money=(c:number)=>(c/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export function StaffBasicSettlement({csrfToken,onPendingChange}:{csrfToken:string;onPendingChange:(p:boolean)=>void}){
 const [data,setData]=useState<Queue|null>(null),[selection,setSelection]=useState(''),[method,setMethod]=useState('');
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false);
 const lock=useRef(false),pending=useRef<Record<string,unknown>|null>(null);
 const selected=data?.occupancies.find(x=>x.occupancyId===selection);
 async function load(){
  try{const result=await api<Queue>(base+'queue');setData(result);setSelection(id=>result.occupancies.some(x=>x.occupancyId===id)?id:'');}
  catch(e){if(e instanceof ApiError&&[403,404].includes(e.status))setData(null);else setError(humanError(e));}
 }
 useEffect(()=>{void load();},[]);
 useEffect(()=>{onPendingChange(uncertain);return()=>onPendingChange(false);},[uncertain]);
 useEffect(()=>{if(!uncertain)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[uncertain]);
 async function settle(){
  if(lock.current||!navigator.onLine)return;
  if(!pending.current){
   if(!selected||selected.pendingItems||selected.balanceCents<0||selected.balanceCents>0&&!method)return;
   if(!window.confirm(selected.balanceCents>0?'Confirmar recebimento integral externo de '+money(selected.balanceCents)+' e liberar a mesa?':'Confirmar atendimento sem saldo e liberar a mesa?'))return;
   pending.current={occupancyId:selected.occupancyId,tableId:selected.tableId,expectedRevision:selected.revision,amountCents:selected.balanceCents,paymentMethod:selected.balanceCents?method:null,idempotencyKey:makeIdempotency()};
  }
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{
   await post(base+'settle',pending.current,{'X-CSRF-Token':csrfToken});pending.current=null;setUncertain(false);setNotice('Quitação confirmada e mesa liberada.');setSelection('');setMethod('');await load();
  }catch(e){
   if(uncertain||!(e instanceof ApiError)||e.status===0||e.status>=500||e.status===429){setUncertain(true);setError('Envio não confirmado. Consulte o mesmo fechamento antes de repetir.');}
   else{pending.current=null;setUncertain(false);setError(e.code==='FINANCE_PENDING'?'Saldo, mesa ou produção mudou. Confira novamente.':humanError(e));await load();}
  }finally{lock.current=false;setBusy(false);}
 }
 if(!data&&!error)return null;
 if(data?.billing&&!data.occupancies.length&&!uncertain&&!notice&&!error)return null;
 return <section aria-label="Encerramento simplificado"><h2>{data?.billing?'Atendimentos sem consumo':'Consumo e encerramento'}</h2>
 <p>Confirme somente o recebimento já efetuado fora do sistema. Não há processamento bancário nem rateio neste fluxo.</p>
 {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 <button type="button" className="btn secondary small" disabled={busy||uncertain} onClick={()=>void load()}>Atualizar atendimentos</button>
 {data&&<label>Mesa para encerramento<select value={selection} disabled={busy||uncertain} onChange={e=>{setSelection(e.target.value);setMethod('');}}><option value="">Selecione</option>{data.occupancies.map(x=><option key={x.occupancyId} value={x.occupancyId}>Mesa {x.tableLabel} — {money(x.balanceCents)}</option>)}</select></label>}
 {selected&&<><strong>Saldo a quitar: {money(selected.balanceCents)}</strong>{selected.pendingItems>0&&<p>Produção pendente: {selected.pendingItems} item(ns). Encerre a produção antes de quitar.</p>}
 {selected.balanceCents>0&&<label>Meio externo<select value={method} disabled={busy||uncertain} onChange={e=>setMethod(e.target.value)}><option value="">Selecione</option><option value="PIX">PIX</option><option value="CASH">Dinheiro</option><option value="CARD">Cartão</option><option value="OTHER">Outro</option></select></label>}
 <button className="btn" disabled={busy||uncertain||selected.pendingItems>0||selected.balanceCents<0||selected.balanceCents>0&&!method} onClick={()=>void settle()}>Confirmar quitação e liberar mesa</button></>}
 {uncertain&&<button className="btn secondary" disabled={busy} onClick={()=>void settle()}>Consultar mesmo fechamento</button>}
 </section>;
}
