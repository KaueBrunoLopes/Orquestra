import {useEffect,useState} from 'react';
import {Check,RefreshCcw,ShieldCheck,Users} from 'lucide-react';
import {api,ApiError,humanError} from '../shared/api';
import './RestaurantCustomers.css';
import {CustomerRecordDialog,type CustomerRecord} from './CustomerRecordDialog';

type Config={enabled:boolean;version:number;configured:boolean;keyConfigured?:boolean;privacyApproved?:boolean};
type Customer=CustomerRecord;
type Page={customers:Customer[];page:number;hasMore:boolean};
const dateLabel=(value:string)=>new Date(value).toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric'});

export function RestaurantCustomers(){
 const [config,setConfig]=useState<Config|null>(null),[page,setPage]=useState<Page|null>(null);
 const [currentPage,setCurrentPage]=useState(0),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false);
 const [error,setError]=useState(''),[notice,setNotice]=useState('');
 const [selectedCustomer,setSelectedCustomer]=useState<Customer|null>(null);
 const load=async(n=0)=>{
  setLoading(true);setError('');
  try{
   const settings=await api<Config>('/restaurant/customer-identification');
   setConfig(settings);
   if(settings.configured)setPage(await api<Page>('/restaurant/customers?page='+n));
   else setPage({customers:[],page:0,hasMore:false});
   setCurrentPage(n);
  }catch(e){setError(humanError(e));}
  finally{setLoading(false);}
 };
 useEffect(()=>{
  let alive=true;
  void api<Config>('/restaurant/customer-identification')
   .then(async setting=>{
    if(!alive)return;
    setConfig(setting);
    const customers=setting.configured?await api<Page>('/restaurant/customers?page=0'):{customers:[],page:0,hasMore:false};
    if(alive)setPage(customers);
   }).catch(e=>{if(alive)setError(humanError(e));})
   .finally(()=>{if(alive)setLoading(false);});
  return()=>{alive=false;};
 },[]);
 const toggle=async(enabled:boolean)=>{
  if(!config||saving||(enabled&&!config.configured))return;
  setSaving(true);setError('');setNotice('');
  try{
   const result=await api<Config>('/restaurant/customer-identification',{method:'PUT',body:JSON.stringify({enabled,version:config.version})});
   setConfig(result);
   setNotice(enabled?'Identificação ativada. A tela NFC solicitará os dados de forma opcional.':'Identificação desativada. O NFC segue sem solicitar cadastro.');
   if(result.configured)await load(0);
  }catch(e){
   if(e instanceof ApiError&&e.code==='CUSTOMER_SETTINGS_CONFLICT')setError('A configuração foi alterada em outra sessão. Recarregue e confira o estado atual.');
   else setError(humanError(e));
  }finally{setSaving(false);}
 };
 return <section className="restaurant-customers-panel" aria-labelledby="restaurant-customers-title">
  <div className="restaurant-customers-heading">
   <div><div className="restaurant-eyebrow">RELACIONAMENTO COM O CLIENTE</div><h2 id="restaurant-customers-title"><Users size={20}/> Clientes</h2><p>Identificação voluntária por NFC, vinculada à visita e isolada para o seu restaurante.</p></div>
   <button className="btn secondary small" type="button" disabled={loading||saving} onClick={()=>void load(0)}><RefreshCcw size={15}/> Atualizar</button>
  </div>
  {error&&<div className="notice error" role="alert">{error}</div>}
  {notice&&<div className="notice success" role="status"><Check size={18}/>{notice}</div>}
  <div className="restaurant-customers-config">
   <div><strong>Solicitar identificação na abertura do NFC</strong><p>Quando ativado, o cliente poderá informar nome e celular ou continuar sem se identificar. O atendimento não depende desse cadastro.</p></div>
   <label className="toggle"><input type="checkbox" checked={!!config?.enabled} disabled={!config||saving||loading||(!config.configured&&!config.enabled)} onChange={e=>void toggle(e.target.checked)}/> {config?.enabled?'Ativado':'Desativado'}</label>
  </div>
  {config&&!config.configured&&<div className="restaurant-customers-warning" role="status"><ShieldCheck size={18}/> {!config.keyConfigured?'A chave de proteção de clientes ainda não foi configurada.':!config.privacyApproved?'A coleta permanece bloqueada até aprovação jurídica específica da identificação de clientes.':'O módulo ainda não está habilitado pela TOORU.'} A identificação por NFC permanece desativada por segurança.</div>}
  <div className="restaurant-customers-note"><ShieldCheck size={17}/> Nome e telefone são dados pessoais protegidos. Não utilize esta lista para marketing sem finalidade e base legal próprias. O encerramento da mesa não é exclusão automática do cadastro.</div>
  <div className="restaurant-customers-tablebox">
   <div className="restaurant-customers-tablehead"><h3>Base de clientes</h3><span>{loading?'Carregando…':page?.customers.length? 'Exibindo '+page.customers.length+' registros':'Sem registros nesta página'}</span></div>
   <div className="restaurant-customers-scroll"><table><thead><tr><th>Nome</th><th>Celular</th><th>Visitas</th><th>Última visita</th><th>Ações</th></tr></thead><tbody>
    {(page?.customers||[]).map(item=><tr key={item.id}><td><strong>{item.name}</strong></td><td>{item.phone}</td><td>{item.visitCount}</td><td>{dateLabel(item.lastSeenAt)}</td><td className="restaurant-customer-scroll-actions"><button type="button" className="btn secondary small" onClick={()=>setSelectedCustomer(item)} aria-label={'Editar ou excluir cadastro de '+item.name}>Gerenciar</button></td></tr>)}
   </tbody></table></div>
   {!loading&&!page?.customers.length&&<p className="restaurant-customers-empty">Nenhum cliente identificado ainda.</p>}
   <div className="restaurant-customers-pagination">
    <button type="button" className="btn secondary small" disabled={loading||currentPage===0} onClick={()=>void load(currentPage-1)}>Anterior</button>
    <span>Página {currentPage+1}</span>
    <button type="button" className="btn secondary small" disabled={loading||!page?.hasMore} onClick={()=>void load(currentPage+1)}>Próxima</button>
   </div>
  </div>
  {selectedCustomer&&<CustomerRecordDialog customer={selectedCustomer} onClose={()=>setSelectedCustomer(null)} onSaved={()=>load(0)}/>}
 </section>;
}
