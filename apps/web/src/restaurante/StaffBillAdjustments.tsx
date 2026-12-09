import {useEffect,useRef,useState} from 'react';
import {api,post,ApiError,humanError,makeIdempotency} from '../shared/api';
import {askConfirm} from '../shared/confirmDialog';
type Discount='NONE'|'FIXED'|'PERCENT';
type State={revision:number;discountType:Discount;discountValue:number;feeBp:number;discountCents:number;feeCents:number;baseCents:number;stale:boolean;awaiting:boolean;defaultFeeBp:number;previousBaseCents?:number};
const money=(v:number)=>(v/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const number=(v:string)=>{const m=v.trim().match(/^(\d{1,10})(?:[,.](\d{1,2}))?$/);return m?Number(m[1])*100+Number((m[2]??'').padEnd(2,'0')):null;};
const format=(v:number)=>(v/100).toFixed(2).replace('.',',');
export function StaffBillAdjustments({checkId,csrfToken,disabled,onUpdated,onPendingChange,stale=false,revision}:{checkId:string;csrfToken:string;disabled:boolean;onUpdated:()=>void;onPendingChange:(pending:boolean)=>void;stale?:boolean;revision?:number}){
 const [opened,setOpened]=useState(false),[data,setData]=useState<State|null>(null),[kind,setKind]=useState<Discount>('NONE'),[discount,setDiscount]=useState(''),[fee,setFee]=useState('0,00'),[reason,setReason]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false);
 const lock=useRef(false),alive=useRef(true),pending=useRef<Record<string,unknown>|null>(null);
 const path='/vertice/finance/adjustments/'+encodeURIComponent(checkId);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{onPendingChange(busy||uncertain);return()=>onPendingChange(false);},[busy,uncertain]);
 useEffect(()=>{if(!uncertain)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[uncertain]);
 async function load(){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{const v=await api<State>(path);if(alive.current){setData(v);setKind(v.discountType);setDiscount(v.discountType==='NONE'?'':format(v.discountValue));setFee(format(v.feeBp));setReason(v.stale?'Revisão de taxa e desconto após alteração do consumo':'');setOpened(true);}}catch(e){if(alive.current)setError(humanError(e));}finally{lock.current=false;if(alive.current)setBusy(false);}}
 const needsReview=stale||!!data?.stale;
 const changedSinceLoad=!!data&&revision!==undefined&&revision!==data.revision;
 const value=kind==='NONE'?0:number(discount),bp=number(fee);
 const valid=!!data&&!changedSinceLoad&&value!==null&&bp!==null&&bp<=10000&&(kind==='NONE'||value>0)&&(kind!=='PERCENT'||value<=10000)&&(kind!=='FIXED'||value<=data.baseCents)&&(!data.awaiting||kind==='NONE'&&bp===0);
 const estimatedDiscount=valid&&data?kind==='NONE'?0:kind==='FIXED'?value!:Number((BigInt(data.baseCents)*BigInt(value!)+5000n)/10000n):0;
 const estimatedFee=valid&&data?Number((BigInt(data.baseCents-estimatedDiscount)*BigInt(bp!)+5000n)/10000n):0;
 async function save(){
  if(lock.current||disabled||!navigator.onLine)return;
  if(!pending.current){if(!valid||!data||reason.trim().length<2)return;
   if(!await askConfirm('Aplicar desconto geral de '+money(estimatedDiscount)+' e taxa de serviço de '+money(estimatedFee)+'? Confira a concordância do cliente.'))return;
   pending.current={expectedRevision:data.revision,discountType:kind,discountValue:value,feeBp:bp,reason:reason.trim(),idempotencyKey:makeIdempotency()};
  }
  lock.current=true;setBusy(true);setError('');
  try{await post(path,pending.current,{'X-CSRF-Token':csrfToken});pending.current=null;setUncertain(false);setOpened(false);setData(null);setReason('');onUpdated();}
  catch(e){if(uncertain||!(e instanceof ApiError)||e.status===0||e.status>=500||e.status===429){setUncertain(true);setError('Registro não confirmado. Consulte o mesmo ajuste.');}else{pending.current=null;setUncertain(false);setError(humanError(e));onUpdated();}}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 return <div className="pdv-document-action">
 {needsReview&&!opened?<div className="cash-adjustment-review" role="alert"><strong>Revise a conta antes de receber</strong><p>Já existe taxa de serviço ou desconto geral aplicado, mas os itens ou valores da comanda mudaram. O recebimento e o encerramento estão bloqueados até você confirmar os novos valores.</p><button type="button" className="btn" disabled={disabled||busy} onClick={()=>void load()}>Revisar taxa e desconto</button></div>:!opened?<button type="button" className="btn secondary small" disabled={disabled||busy} onClick={()=>void load()}>Taxa de serviço e desconto geral</button>:<>
 <h4>Taxa de serviço e desconto geral</h4>{needsReview&&<p role="alert">Confira o consumo atual e os novos valores. Mantenha, altere ou retire a taxa e o desconto; confirme para liberar o recebimento.</p>}{changedSinceLoad&&<p role="alert">A conta mudou novamente. Clique em Atualizar valores para recalcular antes de confirmar.</p>}{data?.awaiting&&<p>Há pedidos aguardando aprovação. Resolva os pedidos primeiro para manter ou aplicar taxa/desconto; se necessário, você pode retirar ambos.</p>}
 {data&&<><div className="cash-adjustment-comparison">{needsReview&&data.previousBaseCents!==undefined&&<div><span>Consumo na última revisão</span><strong>{money(data.previousBaseCents)}</strong></div>}<div><span>Consumo atual (após ajustes dos itens)</span><strong>{money(data.baseCents)}</strong></div><div><span>Desconto registrado</span><strong>{money(data.discountCents)}</strong></div><div><span>Taxa registrada</span><strong>{money(data.feeCents)}</strong></div>{valid&&<><div><span>Novo desconto geral</span><strong>{money(estimatedDiscount)}</strong></div><div><span>Nova taxa de serviço</span><strong>{money(estimatedFee)}</strong></div><div><span>Novo total de consumo</span><strong>{money(data.baseCents-estimatedDiscount+estimatedFee)}</strong></div></>}</div>
 <fieldset disabled={disabled||busy||uncertain}><label>Desconto<select value={kind} onChange={e=>setKind(e.target.value as Discount)}><option value="NONE">Sem desconto</option><option value="FIXED">Valor em reais</option><option value="PERCENT">Porcentagem</option></select></label>{kind!=='NONE'&&<label>{kind==='FIXED'?'Desconto em reais':'Desconto em %'}<input inputMode="decimal" value={discount} onChange={e=>setDiscount(e.target.value)}/></label>}
 <label>Taxa de serviço (%)<input inputMode="decimal" value={fee} onChange={e=>setFee(e.target.value)}/></label><button type="button" className="btn secondary small" onClick={()=>setFee(format(data.defaultFeeBp))}>Sugerir {format(data.defaultFeeBp)}%</button>
 <label>Motivo do ajuste<input maxLength={160} value={reason} onChange={e=>setReason(e.target.value)}/></label>
 {valid&&<p>Desconto: {money(estimatedDiscount)} · taxa: {money(estimatedFee)}. Taxa opcional, calculada após os descontos.</p>}
 {needsReview&&<button type="button" className="btn secondary small" onClick={()=>{setKind('NONE');setDiscount('');setFee('0,00');}}>Retirar taxa e desconto</button>}
 {kind==='FIXED'&&value!==null&&value>data.baseCents&&<p role="alert">O desconto em reais é maior que o consumo atual. Reduza o desconto ou retire-o.</p>}
 <div className="inline-controls"><button type="button" className="btn" disabled={!valid||reason.trim().length<2} onClick={()=>void save()}>{needsReview?'Confirmar novos valores':'Aplicar ajustes'}</button><button type="button" className="btn secondary small" onClick={()=>void load()}>Atualizar valores</button><button type="button" className="btn secondary small" onClick={()=>setOpened(false)}>Voltar</button></div></fieldset></>}
 {uncertain&&<button type="button" className="btn" disabled={busy} onClick={()=>void save()}>Consultar mesmo ajuste</button>}</>}
 {error&&<p role="alert">{error}</p>}</div>;
}
