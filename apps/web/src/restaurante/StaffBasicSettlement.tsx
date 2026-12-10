import {useEffect,useRef,useState} from 'react';
import {api,post,ApiError,humanError,makeIdempotency} from '../shared/api';
import {askConfirm} from '../shared/confirmDialog';
import {StaffBillDocument} from './StaffBillDocument';
import {StaffBillAdjustments} from './StaffBillAdjustments';
import {StaffManagerRelease} from './StaffManagerRelease';
type Cancelled={id:string;productName:string;quantity:number;chargedCents:number};
type Occupancy={occupancyId:string;tableId:string;tableLabel:string;revision:number;balanceCents:number;pendingItems:number;adjustmentStale?:number|boolean;checkId?:string|null;cancelledItems?:Cancelled[]};
type Queue={billing:boolean;occupancies:Occupancy[]};
const base='/vertice/finance/basic/';
const money=(c:number)=>(c/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export function StaffBasicSettlement({csrfToken,onPendingChange,canAdjust=false,canGeneralAdjust=false,alwaysShow=false}:{csrfToken:string;onPendingChange:(p:boolean)=>void;canAdjust?:boolean;canGeneralAdjust?:boolean;alwaysShow?:boolean}){
 const [data,setData]=useState<Queue|null>(null),[selection,setSelection]=useState(''),[method,setMethod]=useState('');
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false);
 const [adjustmentPending,setAdjustmentPending]=useState(false);
 const [reason,setReason]=useState(''),[lastPaidCheck,setLastPaidCheck]=useState<string|null>(null);
 const lock=useRef(false),pending=useRef<Record<string,unknown>|null>(null);
 const selected=data?.occupancies.find(x=>x.occupancyId===selection);
 async function load(){
  try{const result=await api<Queue>(base+'queue');setData(result);setSelection(id=>result.occupancies.some(x=>x.occupancyId===id)?id:'');}
  catch(e){if(e instanceof ApiError&&[403,404].includes(e.status))setData(null);else setError(humanError(e));}
 }
 useEffect(()=>{void load();},[]);
 useEffect(()=>{onPendingChange(uncertain||adjustmentPending);return()=>onPendingChange(false);},[uncertain,adjustmentPending]);
 useEffect(()=>{if(!uncertain)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[uncertain]);
 // Item cancelado continua cobrado até caixa ou gerente registrar o ajuste (decisão de 02/12/2026; sem MFA de gerente desde 05/12/2026).
 async function adjust(item:Cancelled){
  if(lock.current||adjustmentPending||!navigator.onLine||!selected?.checkId||reason.trim().length<2)return;
  if(!await askConfirm('Descontar '+money(item.chargedCents)+' de '+item.productName+' cancelado?'))return;
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{
   await post(base+'adjust',{checkId:selected.checkId,kind:'CANCEL_ADJUSTMENT',itemId:item.id,amountCents:item.chargedCents,reason:reason.trim(),expectedRevision:selected.revision,idempotencyKey:makeIdempotency()},{'X-CSRF-Token':csrfToken});
   setReason('');setNotice('Desconto do item cancelado registrado.');
  }catch(e){setError(e instanceof ApiError&&e.code==='FINANCE_CONFLICT'?'Saldo ou comanda mudou. Confira novamente.':humanError(e));}
  finally{lock.current=false;setBusy(false);await load();}
 }
 async function settle(){
  if(lock.current||adjustmentPending||!navigator.onLine)return;
  if(!pending.current){
   if(!selected||selected.adjustmentStale||selected.pendingItems||selected.balanceCents<0||selected.balanceCents>0&&!method)return;
   if(!await askConfirm(selected.balanceCents>0?'Confirmar recebimento integral externo de '+money(selected.balanceCents)+' e liberar a mesa?':'Confirmar atendimento sem saldo e liberar a mesa?'))return;
   pending.current={occupancyId:selected.occupancyId,tableId:selected.tableId,expectedRevision:selected.revision,amountCents:selected.balanceCents,paymentMethod:selected.balanceCents?method:null,idempotencyKey:makeIdempotency()};
  }
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{
   const paidCheck=selected?.checkId;const amount=Number(pending.current.amountCents);await post(base+'settle',pending.current,{'X-CSRF-Token':csrfToken});if(paidCheck&&amount>0)setLastPaidCheck(paidCheck);pending.current=null;setUncertain(false);setNotice('Quitação confirmada e mesa liberada.');setSelection('');setMethod('');await load();
  }catch(e){
   if(uncertain||!(e instanceof ApiError)||e.status===0||e.status>=500||e.status===429){setUncertain(true);setError('A conexão falhou antes da confirmação. Toque em “Conferir se foi registrado” antes de repetir.');}
   else{pending.current=null;setUncertain(false);setError(e.code==='FINANCE_PENDING'?'Saldo, mesa ou produção mudou. Confira novamente.':humanError(e));await load();}
  }finally{lock.current=false;setBusy(false);}
 }
 if(!data&&!error&&!alwaysShow)return null;
 if(data?.billing&&!data.occupancies.length&&!uncertain&&!notice&&!error&&!alwaysShow)return null;
 return <section aria-label="Encerramento simplificado"><h2>{data?.billing?'Atendimentos sem consumo':'Consumo e encerramento'}</h2>
 <p>Confirme somente o recebimento já efetuado fora do sistema. Não há processamento bancário nem rateio neste fluxo.</p>
 {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {lastPaidCheck&&<StaffBillDocument key={lastPaidCheck+':receipt'} checkId={lastPaidCheck} kind="receipt" disabled={busy||uncertain||adjustmentPending}/>}
 <button type="button" className="btn secondary small" disabled={busy||uncertain||adjustmentPending} onClick={()=>void load()}>Atualizar atendimentos</button>
 {alwaysShow&&data?.occupancies.length===0&&<p role="status">Nenhum atendimento sem consumo para encerrar.</p>}
 {data&&<label>Mesa para encerramento<select value={selection} disabled={busy||uncertain||adjustmentPending} onChange={e=>{setSelection(e.target.value);setMethod('');}}><option value="">Selecione</option>{data.occupancies.map(x=><option key={x.occupancyId} value={x.occupancyId}>Mesa {x.tableLabel} — {money(x.balanceCents)}</option>)}</select></label>}
 {selected&&<><StaffManagerRelease key={selected.occupancyId} occupancyId={selected.occupancyId} label={'Mesa '+selected.tableLabel} csrfToken={csrfToken} disabled={busy} onReleased={()=>{pending.current=null;setUncertain(false);setAdjustmentPending(false);setSelection('');setNotice('Mesa liberada pela gerência. Pendências registradas no histórico.');void load();}}/><strong>{selected.adjustmentStale?'Saldo antes da revisão':'Saldo a quitar'}: {money(selected.balanceCents)}</strong>{!!selected.adjustmentStale&&!canGeneralAdjust&&<p role="alert">Solicite a revisão de taxa e desconto geral a um operador autorizado antes de quitar esta conta.</p>}{selected.checkId&&!data?.billing&&canGeneralAdjust&&<StaffBillAdjustments key={selected.checkId+':adjustments'} checkId={selected.checkId} csrfToken={csrfToken} canRefund={canAdjust} basic stale={!!selected.adjustmentStale} revision={selected.revision} disabled={busy||uncertain} onUpdated={()=>{setError('');void load();}} onPendingChange={setAdjustmentPending}/>}{selected.checkId&&!data?.billing&&<StaffBillDocument key={selected.checkId+':prebill'} checkId={selected.checkId} kind="prebill" disabled={busy||uncertain||adjustmentPending||!!selected.adjustmentStale}/>}{selected.pendingItems>0&&<p>Produção pendente: {selected.pendingItems} item(ns). Encerre a produção antes de quitar.</p>}
 {canAdjust&&!!selected.cancelledItems?.length&&<div aria-label="Itens cancelados ainda cobrados"><p>Itens cancelados que continuam no saldo. Desconte somente se o cliente não deve pagar por eles.</p>
 <label>Motivo do desconto<input value={reason} maxLength={160} disabled={busy||uncertain||adjustmentPending} onChange={e=>setReason(e.target.value)}/></label>
 <ul>{selected.cancelledItems.map(item=><li key={item.id}>{item.quantity}× {item.productName} — {money(item.chargedCents)} <button type="button" className="btn secondary small" disabled={busy||uncertain||adjustmentPending||reason.trim().length<2} onClick={()=>void adjust(item)}>Descontar</button></li>)}</ul></div>}
 {selected.balanceCents>0&&<label>Forma de pagamento<select value={method} disabled={busy||uncertain||adjustmentPending} onChange={e=>setMethod(e.target.value)}><option value="">Selecione</option><option value="PIX">PIX</option><option value="CASH">Dinheiro</option><option value="CARD">Cartão</option><option value="OTHER">Outro</option></select></label>}
 <button className="btn" disabled={busy||uncertain||adjustmentPending||!!selected.adjustmentStale||selected.pendingItems>0||selected.balanceCents<0||selected.balanceCents>0&&!method} onClick={()=>void settle()}>Confirmar quitação e liberar mesa</button></>}
 {uncertain&&<button className="btn secondary" disabled={busy} onClick={()=>void settle()}>Conferir se foi registrado</button>}
 </section>;
}
