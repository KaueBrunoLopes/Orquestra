import {useEffect,useState,type FormEvent} from 'react';
import {api,ApiError,humanError} from '../shared/api';
import {OrderComposer,type OrderProduct} from '../shared/OrderComposer';

type Bootstrap={tables:{id:string;label:string}[];products:OrderProduct[]};
type Settings={orderMode:'WAITER'|'NFC'|'BOTH'|null;nfcNeedsApproval:boolean|null;revision:number;csrfToken:string};
const path='/vertice/orders';
function useOnline(){
 const [online,setOnline]=useState(navigator.onLine);
 useEffect(()=>{const update=()=>setOnline(navigator.onLine);window.addEventListener('online',update);window.addEventListener('offline',update);return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};},[]);
 return online;
}
export function StaffOrders({onPendingChange}:{onPendingChange:(pending:boolean)=>void}){
 const [data,setData]=useState<Bootstrap|null>(null),[tableId,setTableId]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[pending,setPending]=useState(false);
 const online=useOnline();
 async function load(){
  setBusy(true);setError('');
  try{const result=await api<Bootstrap>(path+'/bootstrap');setData(result);setTableId(v=>result.tables.some(t=>t.id===v)?v:'');}
  catch(e){if(e instanceof ApiError&&(e.status===404||e.status===403)){setData(null);setTableId('');}else setError(humanError(e));}
  finally{setBusy(false);}
 }
 useEffect(()=>{void load();},[]);
 if(!data&&!error)return null;
 return <section><h2>Pedidos por mesa</h2>
  {error&&<p role="alert">{error}</p>}
  <button type="button" className="btn secondary small" disabled={busy||pending||!online} onClick={()=>void load()}>Atualizar mesas e cardápio</button>
  {data&&<><label>Mesa<select aria-label="Mesa" value={tableId} disabled={pending||busy} onChange={e=>setTableId(e.target.value)}><option value="">Selecione uma mesa ocupada</option>{data.tables.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
  {tableId&&<OrderComposer key={tableId} endpoint={path+'/tables/'+encodeURIComponent(tableId)} products={data.products} online={online} onRefresh={()=>void load()} onPendingChange={v=>{setPending(v);onPendingChange(v);}}/>}</>}
 </section>;
}
export function StaffOrderSettings(){
 const [data,setData]=useState<Settings|null>(null),[mode,setMode]=useState(''),[approval,setApproval]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const online=useOnline();
 function accept(v:Settings){setData(v);setMode(v.orderMode??'');setApproval(v.nfcNeedsApproval===null?'':v.nfcNeedsApproval?'yes':'no');}
 async function load(){setBusy(true);setError('');try{accept(await api<Settings>(path+'/settings'));}catch(e){if(e instanceof ApiError&&(e.status===403||e.status===404))setData(null);else setError(humanError(e));}finally{setBusy(false);}}
 useEffect(()=>{void load();},[]);
 async function save(e:FormEvent){
  e.preventDefault();if(!data||busy||!online||!mode||!approval)return;setBusy(true);setError('');setNotice('');
  try{accept(await api<Settings>(path+'/settings',{method:'PATCH',headers:{'content-type':'application/json','X-CSRF-Token':data.csrfToken},body:JSON.stringify({revision:data.revision,orderMode:mode,nfcNeedsApproval:approval==='yes'})}));setNotice('Configuração salva. Atualize o cardápio e as mesas para refletir as alterações.');}
  catch(e){setError(e instanceof ApiError&&e.code==='ORDER_SETTINGS_CONFLICT'?'A configuração mudou. Atualize antes de salvar.':humanError(e));}
  finally{setBusy(false);}
 }
 if(!data&&!error)return null;
 return <section><h2>Configuração de pedidos</h2>{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  <button className="btn secondary small" type="button" disabled={busy||!online} onClick={()=>void load()}>Atualizar configuração</button>
  {data&&<form onSubmit={save}><fieldset disabled={busy||!online}><label>Origem dos pedidos<select value={mode} required onChange={e=>setMode(e.target.value)}><option value="">Selecione</option><option value="WAITER">Somente garçom</option><option value="NFC">Somente NFC</option><option value="BOTH">Garçom e NFC</option></select></label>
   <label>Confirmação dos pedidos NFC<select required value={approval} onChange={e=>setApproval(e.target.value)}><option value="">Selecione</option><option value="yes">Exigir aprovação da equipe</option><option value="no">Enviar automaticamente</option></select></label><button type="submit" className="btn" disabled={!mode||!approval}>Salvar configuração</button></fieldset></form>}
 </section>;
}
