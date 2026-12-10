import {useEffect,useRef,useState} from 'react';
import {api,post,ApiError,humanError,makeIdempotency} from '../shared/api';
import {askConfirm} from '../shared/confirmDialog';
type Table={id:string;label:string;seatCount:number;occupancyId:string|null;checkId:string|null;revision:number;financialLocked?:number};
type Item={id:string;checkId:string;name:string;quantity:number;seatNumber:number|null;origin:'WAITER'|'NFC';state:string};
type Data={tables:Table[];items:Item[]};
type Command={kind:'ITEM'|'SEAT'|'TABLE';sourceCheckId:string;destinationTableId:string;destinationOccupancyId:string|null;sourceRevision:number;destinationRevision:number;sourceSeat:number|null;destinationSeat:number|null;itemId:string|null;idempotencyKey:string;reason:string};
const path='/vertice/orders/transfers';
export function StaffTransfers({csrfToken}:{csrfToken:string}){
 const [data,setData]=useState<Data|null>(null),[kind,setKind]=useState<Command['kind']>('ITEM'),[from,setFrom]=useState(''),[to,setTo]=useState(''),[itemId,setItemId]=useState(''),[fromSeat,setFromSeat]=useState(''),[toSeat,setToSeat]=useState(''),[reason,setReason]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false);
 const command=useRef<Command|null>(null),lock=useRef(false);
 const src=data?.tables.find(t=>t.id===from),dest=data?.tables.find(t=>t.id===to),items=data?.items.filter(i=>i.checkId===src?.checkId&&i.state!=='AWAITING_APPROVAL')??[],item=items.find(i=>i.id===itemId);
 async function load(){try{setData(await api<Data>(path));}catch(e){if(e instanceof ApiError&&[403,404].includes(e.status))setData(null);else setError(humanError(e));}}
 useEffect(()=>{void load();},[]);
 useEffect(()=>{if(!uncertain)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[uncertain]);
 async function execute(){
  if(lock.current||!navigator.onLine)return;
  if(!command.current){
   if(!src?.checkId||!dest||(kind!=='TABLE'&&(src.financialLocked||dest.financialLocked))||reason.trim().length<2||(kind==='ITEM'&&!item)||(kind==='SEAT'&&(!fromSeat||!toSeat)))return;
   if(!await askConfirm(kind==='TABLE'?'Transferir a ocupação inteira? Os clientes devem aproximar o celular da placa da nova mesa.':'Transferir o consumo selecionado sem alterar os preços?'))return;
   command.current={kind,sourceCheckId:src.checkId,destinationTableId:dest.id,destinationOccupancyId:kind==='TABLE'?null:dest.occupancyId,sourceRevision:src.revision,destinationRevision:dest.revision,sourceSeat:kind==='SEAT'?Number(fromSeat):null,destinationSeat:kind==='TABLE'||!toSeat?null:Number(toSeat),itemId:kind==='ITEM'?itemId:null,idempotencyKey:makeIdempotency(),reason:reason.trim()};
  }
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{await post(path,command.current,{'content-type':'application/json','X-CSRF-Token':csrfToken});command.current=null;setUncertain(false);setNotice('Transferência registrada.');setFrom('');setTo('');setItemId('');setReason('');await load();}
  catch(e){if(uncertain||!(e instanceof ApiError)||e.status===0||e.status>=500||e.status===429){setUncertain(true);setError('A conexão falhou antes da confirmação. Toque em “Conferir se foi registrado”.');}else{command.current=null;setUncertain(false);setError(e.code==='TRANSFER_CONFLICT'?'A ocupação, cadeira, pedido ou versão mudou. Confira antes de transferir.':humanError(e));await load();}}
  finally{lock.current=false;setBusy(false);}
 }
 if(!data&&!error)return null;
 return <section><h2>Transferências</h2>{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 <button type="button" className="btn secondary small" disabled={busy||uncertain} onClick={()=>void load()}>Atualizar mesas</button>
 {data&&<form onSubmit={e=>{e.preventDefault();void execute();}}><fieldset disabled={busy||uncertain}><label>Tipo de transferência<select value={kind} onChange={e=>{setKind(e.target.value as Command['kind']);setTo('');setItemId('');setFromSeat('');setToSeat('');}}><option value="ITEM">Item</option><option value="SEAT">Cadeira inteira</option><option value="TABLE">Mesa inteira</option></select></label>
 <label>Mesa de origem<select required value={from} onChange={e=>{setFrom(e.target.value);setItemId('');setFromSeat('');setTo('');}}><option value="">Selecione</option>{data.tables.filter(t=>t.checkId).map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
 {kind==='ITEM'&&<label>Item<select value={itemId} required onChange={e=>{setItemId(e.target.value);setToSeat('');}}><option value="">Selecione</option>{items.map(i=><option key={i.id} value={i.id}>{i.quantity} × {i.name} · {i.seatNumber?'Cadeira '+i.seatNumber:'Coletivo'}</option>)}</select></label>}
 {kind==='SEAT'&&<label>Cadeira de origem<select value={fromSeat} required onChange={e=>setFromSeat(e.target.value)}><option value="">Selecione</option>{Array.from({length:src?.seatCount??0},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}</select></label>}
 <label>Mesa de destino<select required value={to} onChange={e=>{setTo(e.target.value);setToSeat('');}}><option value="">Selecione</option>{data.tables.filter(t=>kind==='TABLE'?t.id!==from&&!t.occupancyId:!!t.occupancyId).map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
 {kind!=='TABLE'&&item?.origin!=='NFC'&&<label>Cadeira de destino<select required={kind==='SEAT'} value={toSeat} onChange={e=>setToSeat(e.target.value)}><option value="">{kind==='SEAT'?'Selecione':'Mesa toda (sem cadeira)'}</option>{Array.from({length:dest?.seatCount??0},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}</select></label>}
 <label>Motivo da transferência<input value={reason} required minLength={2} maxLength={160} onChange={e=>setReason(e.target.value)}/></label>{kind!=='TABLE'&&(src?.financialLocked||dest?.financialLocked)?<p role="status">Há valores financeiros fixos ainda não reconciliados. Caixa/gerência deve conferir os recebimentos e, somente se cabível, registrar estornos externos integrais antes da transferência. Nenhum valor será deslocado automaticamente.</p>:null}<button className="btn" disabled={!from||!to||kind!=='TABLE'&&!!(src?.financialLocked||dest?.financialLocked)}>Confirmar transferência</button></fieldset></form>}
 {uncertain&&<button type="button" className="btn" disabled={busy} onClick={()=>void execute()}>Conferir se foi registrado</button>}</section>;
}
