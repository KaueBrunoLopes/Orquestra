import {useEffect,useRef,useState} from 'react';
import {api,post,ApiError,humanError,makeIdempotency} from '../shared/api';
import {askConfirm} from '../shared/confirmDialog';
type Check={id:string;revision:number;tableLabel:string;balanceCents:number};
type Entry={id:string;kind:string;amountCents:number;paymentMethod:string|null;reason:string;occurredAt:string;relatedEntryId:string|null};
type Item={id:string;name:string;state:string;quantity:number;seatNumber:number|null;netCents:number};
type Bill=Check&{grossCents:number;adjustmentsCents:number;paidCents:number;collectiveCents:number;closedAt:string|null;seats:{seatNumber:number;consumptionCents:number;paidCents:number}[];items:Item[];entries:Entry[];closure:{participants:number;shares:number[];settlementMode?:'SINGLE'|'SPLIT'}|null};
type Kind='PAYMENT'|'ITEM_DISCOUNT'|'CANCEL_ADJUSTMENT'|'PAYMENT_REVERSAL'|'WRITE_OFF';
const labels:Record<string,string>={PAYMENT:'Pagamento externo',ITEM_DISCOUNT:'Desconto no item',CANCEL_ADJUSTMENT:'Ajuste de item cancelado',PAYMENT_REVERSAL:'Reversão do registro de pagamento',WRITE_OFF:'Baixa gerencial'};
const money=(n:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(n/100);
const cents=(s:string)=>{const match=s.trim().match(/^(\d{1,10})(?:[,.](\d{1,2}))?$/);return match?Number(match[1])*100+Number((match[2]??'').padEnd(2,'0')):null;};
const base='/vertice/finance/';
export function StaffFinance({csrfToken,permissions,managerVerified,onPendingChange}:{csrfToken:string;permissions:string[];managerVerified:boolean;onPendingChange:(pending:boolean)=>void}){
 const [checks,setChecks]=useState<Check[]|null>(null),[selected,setSelected]=useState(''),[bill,setBill]=useState<Bill|null>(null);
 const [kind,setKind]=useState<Kind>('PAYMENT'),[amount,setAmount]=useState(''),[item,setItem]=useState(''),[seat,setSeat]=useState(''),[method,setMethod]=useState('PIX'),[related,setRelated]=useState(''),[reason,setReason]=useState(''),[participants,setParticipants]=useState('');
 const [busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const lock=useRef(false),pending=useRef<{path:string;body:Record<string,unknown>}|null>(null),loadVersion=useRef(0);
 const may=(p:string)=>permissions.includes(p),canPay=may('REGISTER_PAYMENT'),canDiscount=may('APPLY_DISCOUNT'),canRefund=may('APPLY_REFUND');
 const options:Kind[]=[...(canPay?['PAYMENT'] as const:[]),...(canDiscount?['ITEM_DISCOUNT'] as const:[]),...(canRefund?['CANCEL_ADJUSTMENT','PAYMENT_REVERSAL'] as const:[]),...(canRefund&&managerVerified?['WRITE_OFF'] as const:[])];
 useEffect(()=>{if(options.length&&!options.includes(kind))setKind(options[0]);},[permissions.join(','),managerVerified]);
 async function load(id=selected){
  const version=++loadVersion.current;
  try{const next=await api<{checks:Check[]}>(base+'queue');const target=id?await api<Bill>(base+'checks/'+id):null;if(version===loadVersion.current){setChecks(next.checks);setBill(target);}}
  catch(e){if(version!==loadVersion.current)return;if(e instanceof ApiError&&[403,404].includes(e.status)){setChecks(null);setBill(null);}else setError(humanError(e));}
 }
 useEffect(()=>{void load();return()=>{loadVersion.current++;};},[]);
 useEffect(()=>{onPendingChange(uncertain);return()=>onPendingChange(false);},[uncertain]);
 useEffect(()=>{if(!uncertain)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[uncertain]);
 async function execute(close=false){
  if(lock.current||!navigator.onLine||!bill)return;
  if(!pending.current){
   const key=makeIdempotency(),n=Number(participants);
   if(close){if(!canPay||bill.balanceCents!==0||bill.items.some(i=>!['READY','CANCELLED'].includes(i.state))||!Number.isSafeInteger(n)||n<1||n>1000)return;if(!await askConfirm('Confirmar quitação e liberar a mesa? Esta operação encerra a ocupação.'))return;
    pending.current={path:base+'checks/'+bill.id+'/close',body:{expectedRevision:bill.revision,participants:n,idempotencyKey:key}};
   }else{
    const value=cents(amount);if(!value||reason.trim().length<2||!options.includes(kind))return;
    if(!await askConfirm('Registrar '+labels[kind].toLowerCase()+' de '+money(value)+'? O histórico será preservado.'))return;
    pending.current={path:base+'checks/'+bill.id+'/entries',body:{kind,amountCents:value,reason:reason.trim(),expectedRevision:bill.revision,idempotencyKey:key,...(kind==='PAYMENT'?{paymentMethod:method,seatNumber:seat?Number(seat):null}:{}),...(['ITEM_DISCOUNT','CANCEL_ADJUSTMENT'].includes(kind)?{itemId:item}:{}),...(kind==='PAYMENT_REVERSAL'?{relatedEntryId:related}:{})}};
   }
  }
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{await post(pending.current.path,pending.current.body,{'content-type':'application/json','X-CSRF-Token':csrfToken});pending.current=null;setUncertain(false);setNotice('Operação registrada.');setAmount('');setReason('');await load(bill.id);}
  catch(e){if(uncertain||!(e instanceof ApiError)||e.status===0||e.status>=500||e.status===429){setUncertain(true);setError('Envio não confirmado. Consulte o mesmo lançamento, sem registrar outro pagamento.');}else{pending.current=null;setUncertain(false);setError(e.code==='FINANCE_PENDING'?'Há saldo ou produção pendente.':e.code==='FINANCE_CONFLICT'?'Confira o saldo e a versão antes de tentar novamente.':humanError(e));await load(bill.id);}}
  finally{lock.current=false;setBusy(false);}
 }
 if(!checks&&!error)return null;
 const n=Number(participants),validN=Number.isSafeInteger(n)&&n>=1&&n<=1000,preview=bill&&validN?Array.from({length:n},(_,i)=>Math.floor(bill.collectiveCents/n)+(i<bill.collectiveCents%n?1:0)):[];
 return <section><h2>Contas e caixa</h2><p>Registros de pagamentos externos. O sistema não processa transações bancárias.</p>
 {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 <button className="btn secondary small" disabled={busy||uncertain} onClick={()=>void load()}>Atualizar contas</button>
 {checks&&<label>Comanda<select aria-label="Comanda" value={selected} disabled={busy||uncertain} onChange={e=>{const id=e.target.value;setSelected(id);setBill(null);setItem('');setRelated('');setSeat('');void load(id);}}><option value="">Selecione</option>{checks.map(c=><option key={c.id} value={c.id}>Mesa {c.tableLabel} — {money(c.balanceCents)}</option>)}{bill?.closedAt&&!checks.some(c=>c.id===bill.id)&&<option value={bill.id}>Mesa {bill.tableLabel} — encerrada</option>}</select></label>}
 {bill&&<><h3>Mesa {bill.tableLabel}</h3><p>Consumo: {money(bill.grossCents)} · Ajustes: {money(bill.adjustmentsCents)} · Pagamentos: {money(bill.paidCents)}</p><strong>Saldo: {money(bill.balanceCents)}</strong><p>Consumo coletivo: {money(bill.collectiveCents)}</p>
 {bill.seats.map(s=><p key={s.seatNumber}>Cadeira {s.seatNumber}: consumo {money(s.consumptionCents)} · pago {money(s.paidCents)}</p>)}
 <h4>Itens</h4><ul>{bill.items.map(i=><li key={i.id}>{i.quantity} × {i.name} · {i.seatNumber?'Cadeira '+i.seatNumber:'Coletivo'} · {money(i.netCents)} · {i.state==='CANCELLED'?'Cancelado (cobrança mantida até ajuste)':i.state}</li>)}</ul>
 <h4>Histórico financeiro</h4><ul>{bill.entries.map(e=><li key={e.id}>{labels[e.kind]} · {money(e.amountCents)} · {e.reason}</li>)}</ul>
 {!bill.closedAt&&options.length>0&&<form onSubmit={e=>{e.preventDefault();void execute();}}><fieldset disabled={busy||uncertain}>
 <label>Operação<select value={kind} onChange={e=>{setKind(e.target.value as Kind);setItem('');setRelated('');}}>{options.map(k=><option value={k} key={k}>{labels[k]}</option>)}</select></label>
 <label>Valor em reais<input inputMode="decimal" required value={amount} onChange={e=>setAmount(e.target.value)}/></label>
 {kind==='PAYMENT'&&<><label>Meio externo<select value={method} onChange={e=>setMethod(e.target.value)}><option value="PIX">PIX</option><option value="CASH">Dinheiro</option><option value="CARD">Cartão</option><option value="OTHER">Outro</option></select></label><label>Alocação<select value={seat} onChange={e=>setSeat(e.target.value)}><option value="">Conta geral</option>{bill.seats.map(s=><option value={s.seatNumber} key={s.seatNumber}>Cadeira {s.seatNumber}</option>)}</select></label></>}
 {['ITEM_DISCOUNT','CANCEL_ADJUSTMENT'].includes(kind)&&<label>Item<select required value={item} onChange={e=>setItem(e.target.value)}><option value="">Selecione</option>{bill.items.filter(i=>kind!=='CANCEL_ADJUSTMENT'||i.state==='CANCELLED').map(i=><option key={i.id} value={i.id}>{i.name} — {money(i.netCents)}</option>)}</select></label>}
 {kind==='PAYMENT_REVERSAL'&&<label>Registro a reverter<select required value={related} onChange={e=>setRelated(e.target.value)}><option value="">Selecione</option>{bill.entries.filter(e=>e.kind==='PAYMENT').map(e=><option key={e.id} value={e.id}>{money(e.amountCents)} · {e.paymentMethod} · {new Date(e.occurredAt).toLocaleString('pt-BR')}</option>)}</select></label>}
 <label>Justificativa<input required minLength={2} maxLength={160} value={reason} onChange={e=>setReason(e.target.value)}/></label><button className="btn" disabled={!cents(amount)}>Registrar lançamento</button>
 </fieldset></form>}
 {!bill.closedAt&&canPay&&<><h4>Rateio e encerramento</h4><label>Participantes no consumo coletivo<input type="number" min={1} max={1000} value={participants} disabled={busy||uncertain} onChange={e=>setParticipants(e.target.value)}/></label>
 {validN&&preview.length>0&&<p>{preview.length} participante(s): {money(Math.min(...preview))}{Math.min(...preview)!==Math.max(...preview)?' a '+money(Math.max(...preview)):''} por pessoa. A diferença de centavos vai para os primeiros participantes.</p>}
 <button className="btn" disabled={busy||uncertain||!validN||bill.balanceCents!==0||bill.items.some(i=>!['READY','CANCELLED'].includes(i.state))} onClick={()=>void execute(true)}>Fechar conta e liberar mesa</button></>}
 {uncertain&&<button className="btn secondary" disabled={busy} onClick={()=>void execute()}>Consultar mesmo lançamento</button>}
 {bill.closure&&<p>{bill.closure.settlementMode==='SINGLE'?'Encerrada · quitação integral sem rateio.':'Encerrada · rateio registrado para '+bill.closure.participants+' participantes.'}</p>}</>}
 </section>;
}
