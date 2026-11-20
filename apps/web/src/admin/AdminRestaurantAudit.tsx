import {useEffect,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight,RefreshCw} from 'lucide-react';
import {api} from '../shared/api';
import {displayAdminAuditAction,type AdminAuditEvent} from './AdminSupportPanel';

type ResponseData={logs:AdminAuditEvent[];page:number;hasMore:boolean};
type Props={restaurantId:string;active:boolean;restaurantName:string};
const dateLabel=(stamp:string)=>{
 const value=new Date(stamp);
 return Number.isFinite(value.getTime())?value.toLocaleString('pt-BR'):'Data indisponível';
};
export function AdminRestaurantAudit({restaurantId,restaurantName,active}:Props){
 const [rows,setRows]=useState<AdminAuditEvent[]>([]);
 const [page,setPage]=useState(0);
 const [more,setMore]=useState(false);
 const [loaded,setLoaded]=useState(false);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState('');
 const [reload,setReload]=useState(0);
 const request=useRef(0);
 useEffect(()=>{setPage(0);setRows([]);setLoaded(false);setMore(false);},[restaurantId]);
 useEffect(()=>{
  if(!active||!restaurantId)return;
  const id=++request.current;
  setLoading(true);setError('');
  const params=new URLSearchParams({restaurantId,page:String(page)});
  void api<ResponseData>('/admin/audit-logs?'+params.toString())
   .then(data=>{
    if(id!==request.current)return;
    setRows(data.logs);setMore(data.hasMore);setLoaded(true);
   })
   .catch(()=>{
    if(id!==request.current)return;
    setRows([]);setMore(false);setLoaded(false);setError('Não foi possível consultar a auditoria deste restaurante.');
   })
   .finally(()=>{if(id===request.current)setLoading(false);});
  return ()=>{request.current++;};
 },[active,restaurantId,page,reload]);
 return <section className="panel admin-restaurant-audit" aria-labelledby="admin-rest-audit-heading" aria-busy={loading}>
  <div className="admin-restaurant-audit-header">
   <div><p className="eyebrow">HISTÓRICO DO ESTABELECIMENTO</p>
    <h2 id="admin-rest-audit-heading">Auditoria de {restaurantName}</h2>
    <p>Registros exclusivamente deste restaurante, disponíveis no histórico de auditoria TOORU.</p></div>
   <button type="button" className="btn secondary small" disabled={loading} onClick={()=>setReload(v=>v+1)}>
    <RefreshCw size={16}/> Atualizar
   </button>
  </div>
  {error&&<p className="notice error" role="alert">{error}</p>}
  {loading&&!loaded&&<p className="hint" role="status">Consultando o histórico…</p>}
  {loaded&&rows.length===0&&!loading&&<p className="hint">Nenhum registro encontrado para este restaurante.</p>}
  {rows.length>0&&<div className="admin-restaurant-audit-rows">
   {rows.map(record=><div className="admin-restaurant-audit-row" key={record.id}>
    <div><strong>{displayAdminAuditAction(record.action)}</strong>
     <p>{record.actor_type==='ADMIN'?'Admin TOORU':record.actor_type==='RESTAURANT'?'Restaurante':record.actor_type==='SYSTEM'?'Sistema':record.actor_type} · {record.target_type||'Ação registrada'}</p></div>
    <time dateTime={record.occurred_at}>{dateLabel(record.occurred_at)}</time>
   </div>)}
  </div>}
  <footer className="admin-restaurant-audit-pager">
   <span>Página {page+1} · 50 registros no máximo por página</span>
   <div>
    <button type="button" disabled={loading||page===0} onClick={()=>setPage(v=>v-1)}><ChevronLeft size={15}/> Anterior</button>
    <button type="button" disabled={loading||!more} onClick={()=>setPage(v=>v+1)}>Próxima <ChevronRight size={15}/></button>
   </div>
  </footer>
 </section>;
}
