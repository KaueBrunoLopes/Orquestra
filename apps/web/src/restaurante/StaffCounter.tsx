import {useEffect,useRef,useState} from 'react';
import {api,post,ApiError,humanError,makeIdempotency} from '../shared/api';
import {askConfirm} from '../shared/confirmDialog';
import {OrderComposer,type OrderProduct} from '../shared/OrderComposer';
type Sale={occupancyId:string;tableId:string;label:string;checkId:string;revision:number;balanceCents:number};
type State={enabled:boolean;revision:number;sales:Sale[];products:OrderProduct[];truncated?:boolean};
const base='/vertice/finance/counter';
const money=(c:number)=>(c/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export function StaffCounter({csrfToken,canConfigure,active,onReceive,onPendingChange}:{csrfToken:string;canConfigure:boolean;active:boolean;onReceive:(id:string)=>void;onPendingChange:(v:boolean)=>void}){
 const [data,setData]=useState<State|null>(null),[selected,setSelected]=useState<Sale|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[draft,setDraft]=useState(false),[orderPending,setOrderPending]=useState(false),[online,setOnline]=useState(navigator.onLine);
 const lock=useRef(false),pending=useRef<{action:string;body:Record<string,unknown>}|null>(null),mounted=useRef(true),draftRef=useRef(false);
 draftRef.current=draft||orderPending;
 useEffect(()=>{mounted.current=true;const change=()=>setOnline(navigator.onLine);window.addEventListener('online',change);window.addEventListener('offline',change);return()=>{mounted.current=false;window.removeEventListener('online',change);window.removeEventListener('offline',change);};},[]);
 useEffect(()=>{onPendingChange(uncertain||orderPending||draft);return()=>onPendingChange(false);},[uncertain,orderPending,draft]);
 useEffect(()=>{if(!uncertain&&!orderPending&&!draft)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[uncertain,orderPending,draft]);
 async function load(keepError=false){
  if(lock.current)return;lock.current=true;setBusy(true);if(!keepError)setError('');
  try{const v=await api<State>(base);if(mounted.current){setData(v);setSelected(old=>old?v.sales.find(s=>s.occupancyId===old.occupancyId)??(draftRef.current?old:null):null);}}
  catch(e){if(mounted.current)setError(humanError(e));}finally{lock.current=false;if(mounted.current)setBusy(false);}
 }
 useEffect(()=>{if(active&&!uncertain&&!draftRef.current)void load();},[active]);
 async function execute(action?:string,body?:Record<string,unknown>){
  if(lock.current||!navigator.onLine||draftRef.current)return;
  if(action&&body&&!pending.current)pending.current={action,body:{...body,idempotencyKey:makeIdempotency()}};
  if(!pending.current)return;
  lock.current=true;setBusy(true);setNotice('');setError('');
  try{const action=pending.current.action,result=await post<Sale&{closedAt?:string|null}>(base+'/'+action,pending.current.body,{'X-CSRF-Token':csrfToken});pending.current=null;setUncertain(false);
   if(action==='open'){if(result.closedAt)setNotice('Esta venda já foi encerrada. Consulte o histórico.');else{setSelected(result);setNotice('Venda aberta. Adicione os produtos e confirme o pedido.');}}
   else setNotice('Configuração de balcão atualizada.');
  }catch(e){if(uncertain||!(e instanceof ApiError)||e.status===0||e.status>=500||e.status===429){setUncertain(true);setError('A conexão falhou antes da confirmação. Toque em “Conferir se foi registrado”.');}else{pending.current=null;setUncertain(false);setError(humanError(e));}}
  finally{lock.current=false;setBusy(false);if(!pending.current)await load(true);}
 }
 const blocked=busy||uncertain||draft||orderPending||!online;
 return <section className="staff-cashier" aria-label="Venda de balcão"><h2>Venda de balcão</h2><p>Venda sem mesa física. Os pedidos usam a cozinha e a mesma comanda financeira do restaurante.</p>
 {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}{!online&&<p role="status">Sem conexão. Nenhum lançamento será enviado.</p>}
 {uncertain?<button type="button" className="btn" disabled={busy||!online} onClick={()=>void execute()}>Conferir se foi registrado</button>:<button type="button" className="btn secondary small" disabled={blocked} onClick={()=>void load()}>Atualizar vendas e cardápio</button>}
 {data&&canConfigure&&<button type="button" className="btn secondary small" disabled={blocked||data.enabled&&data.sales.length>0} onClick={async()=>{if(await askConfirm(data.enabled?'Desativar vendas de balcão?':'Ativar vendas de balcão neste restaurante?'))void execute('configure',{enabled:!data.enabled,expectedRevision:data.revision});}}>{data.enabled?'Desativar balcão':'Ativar balcão'}</button>}
 {data&&!data.enabled&&<p>Balcão desativado. A gerência pode ativá-lo sem alterar as mesas ou o NFC.</p>}
 {data?.enabled&&<><button type="button" className="btn" disabled={blocked||data.sales.length>=100} onClick={()=>void execute('open',{})}>{busy?'Carregando…':'Nova venda'}</button>
 {!data.sales.length&&!selected&&<p role="status">Nenhuma venda em atendimento. Clique em Nova venda para iniciar um pedido de balcão.</p>}
 {data.sales.length>0||selected?<label>Venda em atendimento<select value={selected?.occupancyId??''} disabled={blocked} onChange={e=>setSelected(data.sales.find(s=>s.occupancyId===e.target.value)??null)}><option value="">Selecione</option>{data.sales.map(s=><option key={s.occupancyId} value={s.occupancyId}>{s.label} — {money(s.balanceCents)}</option>)}{selected&&!data.sales.some(s=>s.occupancyId===selected.occupancyId)&&<option value={selected.occupancyId}>Atendimento alterado — confira</option>}</select></label>:null}
 {selected&&<><h3>{selected.label}</h3><OrderComposer key={selected.occupancyId} endpoint={base+'/'+encodeURIComponent(selected.tableId)} products={data.products} online={online&&!uncertain} staffView onRefresh={()=>void load()} onDraftChange={setDraft} onPendingChange={setOrderPending}/>
 <p>Receba ou encerre a venda no caixa. Se houver produção pendente, o encerramento aguarda a cozinha.</p><button className="btn" type="button" disabled={blocked} onClick={()=>onReceive(selected.checkId)}>Ir para recebimento</button></>}
 </>}
 </section>;
}
