import {useEffect,useRef,useState} from 'react';
import {api,post,ApiError,humanError,makeIdempotency} from '../shared/api';
type Pref={serviceFeeBp:number;revision:number};
const path='/vertice/finance/preferences';
const format=(bp:number)=>(bp/100).toFixed(2).replace('.',',');
export function StaffPdvPreferences({csrfToken,active,disabled,onPendingChange}:{csrfToken:string;active:boolean;disabled:boolean;onPendingChange:(v:boolean)=>void}){
 const [data,setData]=useState<Pref|null>(null),[fee,setFee]=useState(''),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const lock=useRef(false),pending=useRef<Record<string,unknown>|null>(null);
 function accept(v:Pref){setData(v);setFee(format(v.serviceFeeBp));}
 async function load(){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{accept(await api<Pref>(path));}catch(e){setError(humanError(e));}finally{lock.current=false;setBusy(false);}}
 useEffect(()=>{if(active&&!uncertain)void load();},[active]);
 useEffect(()=>{onPendingChange(uncertain||busy);return()=>onPendingChange(false);},[uncertain,busy]);
 useEffect(()=>{if(!uncertain)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[uncertain]);
 const m=fee.trim().match(/^(\d{1,3})(?:[,.](\d{1,2}))?$/),bp=m?Number(m[1])*100+Number((m[2]??'').padEnd(2,'0')):null;
 async function save(){
  if(lock.current||disabled||!navigator.onLine)return;
  if(!pending.current){if(!data||bp===null||bp>10000)return;pending.current={serviceFeeBp:bp,expectedRevision:data.revision,idempotencyKey:makeIdempotency()};}
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{accept(await post<Pref>(path,pending.current,{'X-CSRF-Token':csrfToken}));pending.current=null;setUncertain(false);setNotice('Sugestão atualizada. Nenhuma conta foi alterada.');}
  catch(e){if(uncertain||!(e instanceof ApiError)||e.status===0||e.status>=500||e.status===429){setUncertain(true);setError('A conexão falhou antes da confirmação. Toque em “Conferir se foi registrado”.');}else{pending.current=null;setUncertain(false);setError(humanError(e));}}
  finally{lock.current=false;setBusy(false);}
 }
 return <section aria-label="Preferências do caixa"><h3>Taxa de serviço sugerida</h3><p>Percentual oferecido ao operador. A cobrança continua opcional e depende de confirmação por conta.</p>{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {data&&<form onSubmit={e=>{e.preventDefault();void save();}}><fieldset disabled={disabled||busy||uncertain}><label>Percentual padrão (%)<input inputMode="decimal" value={fee} onChange={e=>setFee(e.target.value)}/></label><button className="btn secondary" disabled={bp===null||bp>10000}>Salvar sugestão</button></fieldset></form>}
 {uncertain?<button type="button" className="btn secondary" disabled={disabled||busy} onClick={()=>void save()}>Conferir se foi registrado</button>:<button type="button" className="btn secondary small" disabled={disabled||busy} onClick={()=>void load()}>Atualizar preferência</button>}</section>;
}
