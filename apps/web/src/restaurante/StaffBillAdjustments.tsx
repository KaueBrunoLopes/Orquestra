import {useEffect,useRef,useState} from 'react';
import {api,post,ApiError,humanError,makeIdempotency} from '../shared/api';
import {askConfirm} from '../shared/confirmDialog';
import {calculateBillAdjustment,type AdjustmentItem,type BillDiscount as Discount} from '../../../../services/api/src/domain/verticeBillAdjustmentMath';
type Payment={id:string;seatNumber:number|null;method:string;remainingCents:number;occurredAt:string};
type Pending={path:string;body:Record<string,unknown>;kind:'adjustment'|'reversal'};
type State={revision:number;discountType:Discount;discountValue:number;feeBp:number;discountCents:number;feeCents:number;baseCents:number;stale:boolean;awaiting:boolean;defaultFeeBp:number;previousBaseCents?:number;paidCents:number;writeOffCents:number;items:AdjustmentItem[];seatPaid:{seatNumber:number;paidCents:number}[];reversiblePayments:Payment[];paymentsTruncated:boolean};
const money=(v:number)=>(v/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const number=(v:string)=>{const m=v.trim().match(/^(\d{1,10})(?:[,.](\d{1,2}))?$/);return m?Number(m[1])*100+Number((m[2]??'').padEnd(2,'0')):null;};
const format=(v:number)=>(v/100).toFixed(2).replace('.',',');
export function StaffBillAdjustments({checkId,csrfToken,disabled,onUpdated,onPendingChange,stale=false,revision,canRefund=false,basic=false}:{checkId:string;csrfToken:string;disabled:boolean;onUpdated:()=>void;onPendingChange:(pending:boolean)=>void;stale?:boolean;revision?:number;canRefund?:boolean;basic?:boolean}){
 const [opened,setOpened]=useState(false),[data,setData]=useState<State|null>(null),[kind,setKind]=useState<Discount>('NONE'),[discount,setDiscount]=useState(''),[fee,setFee]=useState('0,00'),[reason,setReason]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false);
 const [paymentId,setPaymentId]=useState(''),[refund,setRefund]=useState(''),[refundType,setRefundType]=useState<'RETURN'|'CORRECTION'>('RETURN'),[notice,setNotice]=useState('');
 const lock=useRef(false),alive=useRef(true),pending=useRef<Pending|null>(null);
 const path='/vertice/finance/adjustments/'+encodeURIComponent(checkId);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{onPendingChange(busy||uncertain);return()=>onPendingChange(false);},[busy,uncertain]);
 useEffect(()=>{if(!uncertain)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[uncertain]);
 async function refresh(preserve=false){
  const v=await api<State>(path);if(!alive.current)return;
  setData(v);if(!preserve){setKind(v.discountType);setDiscount(v.discountType==='NONE'?'':format(v.discountValue));setFee(format(v.feeBp));setReason(v.stale?'Revisão de taxa e desconto após alteração do consumo':'');}
  setPaymentId('');setRefund('');setOpened(true);
 }
 async function load(preserve=false){if(lock.current||pending.current)return;lock.current=true;setBusy(true);setError('');try{await refresh(preserve);}catch(e){if(alive.current)setError(humanError(e));}finally{lock.current=false;if(alive.current)setBusy(false);}}
 const needsReview=stale||!!data?.stale;
 const changedSinceLoad=!!data&&revision!==undefined&&revision!==data.revision;
 const value=kind==='NONE'?0:number(discount),bp=number(fee);
 let calc:ReturnType<typeof calculateBillAdjustment>|null=null;
 if(data&&value!==null&&bp!==null&&(!data.awaiting||kind==='NONE'&&bp===0)){try{calc=calculateBillAdjustment(data.items,kind,value,bp);}catch{/* Invalid input or unavailable snapshot. */}}
 const valid=!!calc&&!changedSinceLoad;
 const estimatedDiscount=calc?.discountCents??0,estimatedFee=calc?.feeCents??0;
 const total=calc?calc.baseCents-calc.discountCents+calc.feeCents:0;
 const globalExcess=calc&&data?Math.max(0,data.paidCents+data.writeOffCents-total):0;
 const seatExcess=calc&&data?data.seatPaid.map(s=>({seatNumber:s.seatNumber,cents:Math.max(0,s.paidCents-calc!.lines.filter(i=>i.seatNumber===s.seatNumber).reduce((n,i)=>n+i.baseCents-i.discountCents+i.feeCents,0))})).filter(s=>s.cents>0):[];
 const seatTotal=seatExcess.reduce((n,s)=>n+s.cents,0),additional=Math.max(0,globalExcess-seatTotal),required=Math.max(globalExcess,seatTotal);
 const writeOffBlocked=!!calc&&!!data&&data.writeOffCents>total;
 const cap=(p:Payment)=>Math.min(p.remainingCents,(seatExcess.find(s=>s.seatNumber===p.seatNumber)?.cents??0)+additional);
 const eligible=(data?.reversiblePayments??[]).filter(p=>cap(p)>0);
 const selected=eligible.find(p=>p.id===paymentId),refundCents=number(refund);
 async function execute(){
  if(lock.current||disabled||!navigator.onLine||!pending.current)return;
  const cmd=pending.current;lock.current=true;setBusy(true);setError('');setNotice('');
  try{
   await post(cmd.path,cmd.body,{'X-CSRF-Token':csrfToken});
   pending.current=null;setUncertain(false);
   if(cmd.kind==='adjustment'){setOpened(false);setData(null);setReason('');onUpdated();}
   else{
    setNotice('Reversão registrada. Confira a diferença restante e confirme os novos valores da conta.');
    setPaymentId('');setRefund('');onUpdated();
    try{await refresh(true);}catch(e){setData(null);setError('Reversão registrada, mas não foi possível atualizar a conta. Clique em Atualizar valores. '+humanError(e));}
   }
  }catch(e){
   if(uncertain||!(e instanceof ApiError)||e.status===0||e.status>=500||e.status===429){setUncertain(true);setError('A conexão falhou antes da confirmação. Toque em “Conferir se foi registrado” antes de repetir.');}
   else{pending.current=null;setUncertain(false);setError(humanError(e));onUpdated();}
  }finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 async function save(){
  if(lock.current||disabled||!navigator.onLine||pending.current||!valid||!data||required>0||reason.trim().length<2)return;
  if(!await askConfirm('Aplicar desconto geral de '+money(estimatedDiscount)+' e taxa de serviço de '+money(estimatedFee)+'? Confira a concordância do cliente.'))return;
  if(lock.current||pending.current)return;
  pending.current={kind:'adjustment',path,body:{expectedRevision:data.revision,discountType:kind,discountValue:value,feeBp:bp,reason:reason.trim(),idempotencyKey:makeIdempotency()}};
  await execute();
 }
 async function reverse(){
  if(lock.current||disabled||!navigator.onLine||pending.current||!valid||!data||!canRefund||!selected||!refundCents||refundCents>cap(selected)||writeOffBlocked)return;
  const why=refundType==='RETURN'?'Devolução efetuada fora do sistema para conciliar taxa/desconto':'Correção de recebimento registrado por engano para conciliar taxa/desconto';
  if(!await askConfirm((refundType==='RETURN'?'Confirma que já devolveu ao cliente ':'Confirma que foi registrado indevidamente ')+money(refundCents)+' neste recebimento? O sistema apenas registrará a reversão; não movimenta dinheiro nem estorna o cartão/Pix automaticamente.'))return;
  if(lock.current||pending.current)return;
  const body={kind:'PAYMENT_REVERSAL',relatedEntryId:selected.id,amountCents:refundCents,reason:why,expectedRevision:data.revision,idempotencyKey:makeIdempotency(),...(basic?{checkId}:{})};
  pending.current={kind:'reversal',path:basic?'/vertice/finance/basic/adjust':'/vertice/finance/checks/'+encodeURIComponent(checkId)+'/entries',body};
  await execute();
 }
 return <div className="pdv-document-action">
 {needsReview&&!opened?<div className="cash-adjustment-review" role="alert"><strong>Revise a conta antes de receber</strong><p>Já existe taxa de serviço ou desconto geral aplicado, mas os itens ou valores da comanda mudaram. O recebimento e o encerramento estão bloqueados até você confirmar os novos valores.</p><button type="button" className="btn" disabled={disabled||busy} onClick={()=>void load()}>Revisar taxa e desconto</button></div>:!opened?<button type="button" className="btn secondary small" disabled={disabled||busy} onClick={()=>void load()}>Taxa de serviço e desconto geral</button>:<>
 <h4>Taxa de serviço e desconto geral</h4>{needsReview&&<p role="alert">Confira o consumo atual e os novos valores. Mantenha, altere ou retire a taxa e o desconto; confirme para liberar o recebimento.</p>}{changedSinceLoad&&<p role="alert">A conta mudou novamente. Clique em Atualizar valores para recalcular antes de confirmar.</p>}{data?.awaiting&&<p>Há pedidos aguardando aprovação. Resolva os pedidos primeiro para manter ou aplicar taxa/desconto; se necessário, você pode retirar ambos.</p>}
 {data&&<><div className="cash-adjustment-comparison">{needsReview&&data.previousBaseCents!==undefined&&<div><span>Consumo na última revisão</span><strong>{money(data.previousBaseCents)}</strong></div>}<div><span>Consumo atual (após ajustes dos itens)</span><strong>{money(data.baseCents)}</strong></div><div><span>Desconto registrado</span><strong>{money(data.discountCents)}</strong></div><div><span>Taxa registrada</span><strong>{money(data.feeCents)}</strong></div>{calc&&<><div><span>Novo desconto geral</span><strong>{money(estimatedDiscount)}</strong></div><div><span>Nova taxa de serviço</span><strong>{money(estimatedFee)}</strong></div><div><span>Novo total de consumo</span><strong>{money(total)}</strong></div><div><span>Já recebido (líquido)</span><strong>{money(data.paidCents)}</strong></div>{data.writeOffCents>0&&<div><span>Baixa gerencial (não é dinheiro recebido)</span><strong>{money(data.writeOffCents)}</strong></div>}</>}</div>
 <fieldset disabled={disabled||busy||uncertain}><label>Desconto<select value={kind} onChange={e=>setKind(e.target.value as Discount)}><option value="NONE">Sem desconto</option><option value="FIXED">Valor em reais</option><option value="PERCENT">Porcentagem</option></select></label>{kind!=='NONE'&&<label>{kind==='FIXED'?'Desconto em reais':'Desconto em %'}<input inputMode="decimal" value={discount} onChange={e=>setDiscount(e.target.value)}/></label>}
 <label>Taxa de serviço (%)<input inputMode="decimal" value={fee} onChange={e=>setFee(e.target.value)}/></label><button type="button" className="btn secondary small" onClick={()=>setFee(format(data.defaultFeeBp))}>Sugerir {format(data.defaultFeeBp)}%</button>
 <label>Motivo do ajuste<input maxLength={160} value={reason} onChange={e=>setReason(e.target.value)}/></label>
 {valid&&<p>Desconto: {money(estimatedDiscount)} · taxa: {money(estimatedFee)}. Taxa opcional, calculada após os descontos.</p>}
 {needsReview&&<button type="button" className="btn secondary small" onClick={()=>{setKind('NONE');setDiscount('');setFee('0,00');}}>Retirar taxa e desconto</button>}
 {kind==='FIXED'&&value!==null&&value>data.baseCents&&<p role="alert">O desconto em reais é maior que o consumo atual. Reduza o desconto ou retire-o.</p>}
 {required>0&&<div className="cash-adjustment-review" aria-label="Conciliação financeira"><strong>Conciliação necessária: {money(required)}</strong>
 <p>O novo total não comporta todos os recebimentos ou baixas registrados. Revise a proposta ou concilie os pagamentos antes de confirmar.</p>
 {globalExcess>0&&<p>Excedente da conta: {money(globalExcess)}.</p>}{seatExcess.map(s=><p key={s.seatNumber}>Cadeira {s.seatNumber}: {money(s.cents)} recebidos acima do novo consumo.</p>)}{additional>0&&seatTotal>0&&<p>Diferença adicional da conta: {money(additional)}.</p>}
 {writeOffBlocked?<p role="alert">A baixa gerencial sozinha supera o novo total. Não registre devolução fictícia: revise o desconto/taxa ou encaminhe à gerência e ao suporte. A baixa histórica não pode ser apagada por esta operação.</p>:!canRefund?<p>Solicite a um operador com permissão de reversão financeira para conciliar a conta.</p>:eligible.length===0?<p>Não há recebimento elegível nesta seleção. Atualize os valores e consulte a gerência.</p>:<>
 <label>Recebimento a conciliar<select value={selected?.id??''} onChange={e=>{setPaymentId(e.target.value);const p=eligible.find(x=>x.id===e.target.value);setRefund(p?format(cap(p)):'');}}><option value="">Selecione o recebimento</option>{eligible.map(p=><option key={p.id} value={p.id}>{({PIX:'Pix',CARD:'Cartão',CASH:'Dinheiro',OTHER:'Outro'} as Record<string,string>)[p.method]??p.method} · {p.seatNumber?'Cadeira '+p.seatNumber:'Conta geral'} · {money(p.remainingCents)} · {new Date(p.occurredAt).toLocaleString('pt-BR')}</option>)}</select></label>
 {selected&&<><label>Motivo da reversão<select value={refundType} onChange={e=>setRefundType(e.target.value as 'RETURN'|'CORRECTION')}><option value="RETURN">Devolução já efetuada ao cliente</option><option value="CORRECTION">Recebimento registrado por engano</option></select></label><label>Valor a reverter (até {money(cap(selected))})<input inputMode="decimal" value={refund} onChange={e=>setRefund(e.target.value)}/></label><p>Não realiza estorno bancário. Registre somente a devolução feita ou o erro efetivamente confirmado.</p><button type="button" className="btn" disabled={!valid||!refundCents||refundCents>cap(selected)} onClick={()=>void reverse()}>Confirmar reversão do recebimento</button></>}
 </>}{data.paymentsTruncated&&<p>Histórico extenso: consulte os demais recebimentos na operação financeira do caixa.</p>}</div>}
 <div className="inline-controls"><button type="button" className="btn" disabled={!valid||required>0||reason.trim().length<2} onClick={()=>void save()}>{needsReview?'Confirmar novos valores':'Aplicar ajustes'}</button><button type="button" className="btn secondary small" onClick={()=>void load(true)}>Atualizar valores</button><button type="button" className="btn secondary small" onClick={()=>{setOpened(false);setData(null);setNotice('');}}>Voltar</button></div></fieldset></>}
 {!data&&!uncertain&&<button type="button" className="btn secondary small" disabled={busy||disabled} onClick={()=>void load(true)}>Atualizar valores</button>}
 {uncertain&&<button type="button" className="btn" disabled={busy||disabled} onClick={()=>void execute()}>Conferir se foi registrado</button>}</>}
 {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}</div>;
}
