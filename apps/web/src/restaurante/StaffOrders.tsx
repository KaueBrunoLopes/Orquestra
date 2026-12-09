import {useEffect,useRef,useState,type FormEvent} from 'react';
import {ArrowLeft,RefreshCw,Search} from 'lucide-react';
import {api,ApiError,humanError} from '../shared/api';
import {OrderComposer,type OrderProduct,type StaffConsumption} from '../shared/OrderComposer';
import {useStaffStream} from '../shared/useStaffStream';

type OrderTable={id:string;label:string;status?:'ACTIVE'|'BLOCKED';occupied?:number;seatCount?:number;grossCents?:number};
type Bootstrap={tables:OrderTable[];allTables?:OrderTable[];products:OrderProduct[]};
const money=(c:number)=>(c/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const launchError=(e:unknown)=>e instanceof ApiError?({ORDER_NOT_AUTHORIZED:'Seu funcionário não tem permissão Criar pedido. Peça à gerência para liberar o acesso.',ORDER_ORIGIN_DISABLED:'A origem está configurada como somente NFC. Na Gerência, em Configuração de pedidos, selecione Somente garçom ou Garçom e NFC.',ORDERS_UNAVAILABLE:'Pedidos indisponíveis. Confira se Cardápio, Equipe, Pedidos e KDS estão ativos e se a Gerência salvou a origem dos pedidos.'} as Record<string,string>)[e.code]??humanError(e):humanError(e);
type Settings={orderMode:'WAITER'|'NFC'|'BOTH'|null;nfcNeedsApproval:boolean|null;revision:number;csrfToken:string};
const path='/vertice/orders';
function useOnline(){
 const [online,setOnline]=useState(navigator.onLine);
 useEffect(()=>{const update=()=>setOnline(navigator.onLine);window.addEventListener('online',update);window.addEventListener('offline',update);return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};},[]);
 return online;
}
export function StaffOrders({onPendingChange,requestedTable}:{onPendingChange:(pending:boolean)=>void;requestedTable?:{id:string}|null}){
 const [data,setData]=useState<Bootstrap|null>(null),[tableId,setTableId]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[pending,setPending]=useState(false),[draft,setDraft]=useState(false);
 const [detail,setDetail]=useState<{tableId:string;data:StaffConsumption}|null>(null),[detailError,setDetailError]=useState('');
 const initial=useRef(new URLSearchParams(window.location.search).get('mesa')??'');
 const version=useRef(0),detailVersion=useRef(0),locked=useRef(false);
 locked.current=pending||draft;
 const online=useOnline();
 const [navigationNotice,setNavigationNotice]=useState(''),[tableSearch,setTableSearch]=useState(''),[onlyOccupied,setOnlyOccupied]=useState(false);
 const handledRequest=useRef<{id:string}|null>(null);
 useEffect(()=>{if(!requestedTable||!data||handledRequest.current===requestedTable)return;handledRequest.current=requestedTable;
  if(locked.current&&requestedTable.id!==tableId){setNavigationNotice('Finalize ou remova os itens do pedido em edição antes de trocar de mesa.');return;}
  if(!data.tables.some(t=>t.id===requestedTable.id)){setNavigationNotice('Esta mesa não está mais disponível para lançamentos. Atualize as mesas.');return;}
  setNavigationNotice('');setTableId(requestedTable.id);
 },[requestedTable,data,tableId]);
 async function load(){
  const v=++version.current;setBusy(true);setError('');
  try{const result=await api<Bootstrap>(path+'/bootstrap');if(v!==version.current)return;
   const wantedInitial=initial.current;initial.current='';setData(result);setTableId(prev=>{const wanted=prev||wantedInitial;return locked.current?prev:result.tables.some(t=>t.id===wanted)?wanted:'';});
  }catch(e){if(v!==version.current)return;setError(launchError(e));if(!locked.current)setData(null);}
  finally{if(v===version.current)setBusy(false);}
 }
 async function loadDetail(id:string){
  const v=++detailVersion.current;if(!id)return;
  try{const result=await api<StaffConsumption>(path+'/tables/'+encodeURIComponent(id)+'/consumption');if(v===detailVersion.current){setDetail({tableId:id,data:result});setDetailError('');}}
  catch(e){if(v===detailVersion.current){setDetail(null);setDetailError(launchError(e));}}
 }
 useEffect(()=>{void load();return()=>{version.current++;};},[]);
 useEffect(()=>{setDetail(null);setDetailError('');void loadDetail(tableId);return()=>{detailVersion.current++;};},[tableId]);
 const stream=useStaffStream(!!data&&online,()=>{if(!locked.current)void load();if(tableId)void loadDetail(tableId);});
 const refresh=()=>{void load();if(tableId)void loadDetail(tableId);};
 const tables=data?.allTables??data?.tables.map(t=>({...t,occupied:1}))??[];
 const activeIds=new Set(data?.tables.map(t=>t.id)??[]),selected=tables.find(t=>t.id===tableId);
 const shown=tables.filter(t=>(!onlyOccupied||activeIds.has(t.id))&&t.label.toLocaleLowerCase('pt-BR').includes(tableSearch.trim().toLocaleLowerCase('pt-BR')));
 return <section className="staff-comandas waiter-workstation">
  <header className="waiter-table-header">
   {tableId&&<button type="button" className="waiter-icon-button" aria-label="Trocar mesa" disabled={pending||draft||busy} onClick={()=>{setTableId('');setNavigationNotice('');}}><ArrowLeft size={22}/></button>}
   <div><h2>{tableId?selected?.label??'Mesa selecionada':'Pedidos por mesa'}</h2><small>{tableId?'Nova rodada de pedidos':(data?.tables.length??0)+' mesa(s) ocupada(s)'} · {stream==='live'?'Ao vivo':'Atualização automática'}</small></div>
   <button type="button" className="waiter-icon-button" aria-label="Atualizar mesas e cardápio" disabled={busy||pending||draft||!online} onClick={refresh}><RefreshCw size={20}/></button>
  </header>
  {error&&<p role="alert">{error}</p>}{navigationNotice&&<p role="status">{navigationNotice}</p>}
  {busy&&!data&&<p role="status">Carregando comandas…</p>}{!online&&<p role="status">Sem conexão. Confira os dados antes de lançar.</p>}
  {data&&<>
   {!tableId&&<><label className="waiter-search"><Search size={18}/><input type="search" aria-label="Buscar mesa" placeholder="Buscar mesa" value={tableSearch} onChange={e=>setTableSearch(e.target.value)}/></label>
    <div className="waiter-category-strip" role="group" aria-label="Filtrar mesas"><button type="button" aria-pressed={!onlyOccupied} onClick={()=>setOnlyOccupied(false)}>Todas</button><button type="button" aria-pressed={onlyOccupied} onClick={()=>setOnlyOccupied(true)}>Ocupadas</button></div>
    {!data.tables.length&&<p role="status">Nenhuma mesa ocupada. Inicie o atendimento pela placa NFC da mesa antes de lançar pedidos.</p>}
    <div className="staff-comanda-table-grid waiter-table-grid">{shown.map(t=>{const active=activeIds.has(t.id);return <button key={t.id} type="button" className="staff-comanda-tile" aria-pressed={false} disabled={!active||pending||draft||busy||!online} onClick={()=>{setNavigationNotice('');setTableId(t.id);window.scrollTo({top:0});}}><strong>{t.label}</strong><span>{t.status==='BLOCKED'?'Bloqueada':active?'Ocupada':'Livre'}</span>{active&&typeof t.grossCents==='number'&&<small>{money(t.grossCents)}</small>}</button>;})}</div>
    {!!tables.length&&!shown.length&&<p role="status">Nenhuma mesa neste filtro.</p>}
   </>}
   {tableId&&<>{draft&&<p className="waiter-draft-lock">Pedido em edição. Revise ou remova os itens antes de trocar de mesa.</p>}{detailError&&<p role="status">Consumo não atualizado: {detailError}</p>}<OrderComposer key={tableId} endpoint={path+'/tables/'+encodeURIComponent(tableId)} products={data.products} online={online} onRefresh={refresh} staffView staffConsumption={detail?.tableId===tableId?detail.data:null} onDraftChange={setDraft} onPendingChange={v=>{setPending(v);onPendingChange(v);}}/></>}
  </>}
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
   <p className="hint">O cliente sempre revisa a sacola e confirma o envio. A aprovação abaixo é uma etapa operacional adicional: sem aprovação, a cozinha recebe o pedido diretamente. Links NFC salvos podem ser usados remotamente; mantenha aprovação da equipe enquanto não houver autorização presencial.</p><label>Confirmação dos pedidos NFC<select required value={approval} onChange={e=>setApproval(e.target.value)}><option value="">Selecione</option><option value="yes">Exigir aprovação da equipe</option><option value="no">Enviar automaticamente</option></select></label><button type="submit" className="btn" disabled={!mode||!approval}>Salvar configuração</button></fieldset></form>}
 </section>;
}
