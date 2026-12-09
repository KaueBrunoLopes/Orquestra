import {useEffect,useRef,useState} from 'react';
import {api,post,ApiError,humanError,makeIdempotency} from '../shared/api';
import {askConfirm} from '../shared/confirmDialog';
type Discount='NONE'|'FIXED'|'PERCENT';
type State={revision:number;discountType:Discount;discountValue:number;feeBp:number;discountCents:number;feeCents:number;baseCents:number;stale:boolean;awaiting:boolean;defaultFeeBp:number};
const money=(v:number)=>(v/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const number=(v:string)=>{const m=v.trim().match(/^(\d{1,10})(?:[,.](\d{1,2}))?$/);return m?Number(m[1])*100+Number((m[2]??'').padEnd(2,'0')):null;};
const format=(v:number)=>(v/100).toFixed(2).replace('.',',');
export function StaffBillAdjustments({checkId,csrfToken,disabled,onUpdated,onPendingChange}:{checkId:string;csrfToken:string;disabled:boolean;onUpdated:()=>void;onPendingChange:(pending:boolean)=>void}){
 const [opened,setOpened]=useState(false),[data,setData]=useState<State|null>(null),[kind,setKind]=useState<Discount>('NONE'),[discount,setDiscount]=useState(''),[fee,setFee]=useState('0,00'),[reason,setReason]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false);
 const lock=useRef(false),alive=useRef(true),pending=useRef<Record<string,unknown>|null>(null);
 const path='/vertice/finance/adjustments/'+encodeURIComponent(checkId);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{onPendingChange(busy||uncertain);return()=>onPendingChange(false);},[busy,uncertain]);
 useEffect(()=>{if(!uncertain)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[uncertain]);
 async function load(){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{const v=await api<State>(path);if(alive.current){setData(v);setKind(v.discountType);setDiscount(v.discountType==='NONE'?'':format(v.discountValue));setFee(format(v.feeBp));setOpened(true);}}catch(e){if(alive.current)setError(humanError(e));}finally{lock.current=false;if(alive.current)setBusy(false);}}
 const value=kind==='NONE'?0:number(discount),bp=number(fee);
 const valid=!!data&&value!==null&&bp!==null&&bp<=10000&&(kind==='NONE'||value>0)&&(kind!=='PERCENT'||value<=10000)&&(kind!=='FIXED'||value<=data.baseCents)&&(!data.awaiting||kind==='NONE'&&bp===0);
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
 {!opened?<button type="button" className="btn secondary small" disabled={disabled||busy} onClick={()=>void load()}>Taxa de serviço e desconto geral</button>:<>
 <h4>Taxa de serviço e desconto geral</h4>{data?.stale&&<p role="alert">Consumo atualizado: revise os ajustes antes de receber.</p>}{data?.awaiting&&<p>Há pedidos aguardando aprovação.</p>}
 {data&&<><p>Base de consumo: {money(data.baseCents)} · desconto registrado {money(data.discountCents)} · taxa registrada {money(data.feeCents)}</p>
 <fieldset disabled={disabled||busy||uncertain}><label>Desconto<select value={kind} onChange={e=>setKind(e.target.value as Discount)}><option value="NONE">Sem desconto</option><option value="FIXED">Valor em reais</option><option value="PERCENT">Porcentagem</option></select></label>{kind!=='NONE'&&<label>{kind==='FIXED'?'Desconto em reais':'Desconto em %'}<input inputMode="decimal" value={discount} onChange={e=>setDiscount(e.target.value)}/></label>}
 <label>Taxa de serviço (%)<input inputMode="decimal" value={fee} onChange={e=>setFee(e.target.value)}/></label><button type="button" className="btn secondary small" onClick={()=>setFee(format(data.defaultFeeBp))}>Sugerir {format(data.defaultFeeBp)}%</button>
 <label>Motivo do ajuste<input maxLength={160} value={reason} onChange={e=>setReason(e.target.value)}/></label>
 {valid&&<p>Desconto: {money(estimatedDiscount)} · taxa: {money(estimatedFee)}. Taxa opcional, calculada após os descontos.</p>}
 <div className="inline-controls"><button type="button" className="btn" disabled={!valid||reason.trim().length<2} onClick={()=>void save()}>Aplicar ajustes</button><button type="button" className="btn secondary small" onClick={()=>void load()}>Atualizar valores</button><button type="button" className="btn secondary small" onClick={()=>setOpened(false)}>Voltar</button></div></fieldset></>}
 {uncertain&&<button type="button" className="btn" disabled={busy} onClick={()=>void save()}>Consultar mesmo ajuste</button>}</>}
 {error&&<p role="alert">{error}</p>}</div>;
}
