import {useState} from 'react';
import {Building2,ChevronLeft,ChevronRight,RefreshCw,Search} from 'lucide-react';
import {restaurantActivity,lastRequestLabel} from './restaurantActivity';

export type CatalogRestaurant={
 id:string;name:string;slug:string;status:'ACTIVE'|'SUSPENDED';timezone:string;
 menu_url:string|null;public_menu_mode?:import('../../../../services/api/src/publicMenuMode').PublicMenuMode;native_menu_enabled?:number;logo_url:string|null;cover_url:string|null;
 primary_color:string;accent_color:string;welcome_message:string;welcome_subtitle:string;
 table_count:number;last_request_at:string|null;
};
export type CatalogResult={
 restaurants:CatalogRestaurant[];total:number;page:number;pageSize:number;totalPages:number;
 computedAt:string;
};
type Props={
 data:CatalogResult|null;loading:boolean;error:string;
 query:string;status:'ALL'|'ACTIVE'|'SUSPENDED';
 onQuery:(value:string)=>void;onStatus:(status:'ALL'|'ACTIVE'|'SUSPENDED')=>void;
 onPage:(page:number)=>void;onRefresh:()=>void;onSelect:(restaurant:CatalogRestaurant)=>void;
};
const number=new Intl.NumberFormat('pt-BR');
/** Miniatura com a mesma URL HTTPS usada na edição do restaurante.
 * Usa ícone neutro quando não há logo ou a imagem não carrega.
 * A key por logo_url reinicia o fallback quando a marca muda.
 */
function RestaurantCatalogLogo({logoUrl}:{logoUrl:string|null}){
 const [failed,setFailed]=useState(false);
 const validUrl=typeof logoUrl==='string'&&/^https:\/\//i.test(logoUrl);
 return <span className="admin-catalog-business-icon">
  {validUrl&&!failed
   ?<img className="admin-catalog-business-logo" src={logoUrl} alt="" loading="lazy" decoding="async"
     referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>
   :<Building2 size={18} aria-hidden="true"/>}
 </span>;
}
export function AdminRestaurantCatalog({data,loading,error,query,status,onQuery,onStatus,onPage,onRefresh,onSelect}:Props){
 const page=data?.page??0;
 const totalPages=data?.totalPages??0;
 return <section className="admin-catalog" aria-labelledby="admin-catalog-title" aria-busy={loading}>
  <div className="admin-catalog-head">
   <div><p className="eyebrow">ESTABELECIMENTOS</p><h2 id="admin-catalog-title">Gestão de restaurantes</h2>
    <p>Gerencie estabelecimentos e acompanhe seu movimento recente.</p></div>
  </div>
  <div className="admin-catalog-controls">
   <label className="admin-catalog-search"><span>Buscar restaurante</span>
    <span className="admin-catalog-input"><Search size={17}/><input type="search" value={query} maxLength={80}
     onChange={e=>onQuery(e.target.value)} placeholder="Nome ou identificador"/></span>
   </label>
   <label className="admin-catalog-status"><span>Situação</span>
    <select value={status} onChange={e=>onStatus(e.target.value as Props['status'])}>
     <option value="ALL">Todos</option><option value="ACTIVE">Ativos</option>
     <option value="SUSPENDED">Suspensos</option>
    </select>
   </label>
   <button type="button" className="admin-catalog-reload" onClick={onRefresh} disabled={loading}
    aria-label="Atualizar lista de restaurantes"><RefreshCw size={16}/><span>Atualizar</span></button>
  </div>
  {error&&<p className="admin-catalog-error" role="alert">{error} Use Atualizar para tentar novamente.</p>}
  <div className="admin-catalog-table-wrap">
   <table className="admin-catalog-table">
    <thead><tr><th scope="col">Restaurante</th><th scope="col">Identificador</th>
     <th scope="col">Situação</th><th scope="col">Atividade (3h)</th><th scope="col">Mesas cadastradas</th><th scope="col">Ação</th></tr></thead>
    <tbody>
     {(data?.restaurants??[]).map(restaurant=><tr key={restaurant.id}>
      <td data-label="Restaurante"><span className="admin-catalog-business"><RestaurantCatalogLogo key={restaurant.logo_url??'none'} logoUrl={restaurant.logo_url}/><strong>{restaurant.name}</strong></span></td>
      <td data-label="Identificador"><span className="admin-catalog-slug">{restaurant.slug}</span></td>
      <td data-label="Situação"><span className={'admin-catalog-pill '+(restaurant.status==='ACTIVE'?'is-active':'is-suspended')}>
       {restaurant.status==='ACTIVE'?'Ativo':'Suspenso'}</span></td>
      <td data-label="Atividade"><span className={'admin-catalog-activity is-'+
       restaurantActivity(restaurant.status,restaurant.last_request_at,data?.computedAt??'')}>
       {restaurantActivity(restaurant.status,restaurant.last_request_at,data?.computedAt??'')==='IN_SERVICE'?'Em serviço':
        restaurantActivity(restaurant.status,restaurant.last_request_at,data?.computedAt??'')==='INACTIVE'?'Inativo':
        restaurant.status==='SUSPENDED'?'Suspenso':'Indeterminado'}</span>
       <small className="admin-catalog-last-request">{lastRequestLabel(restaurant.last_request_at)}</small>
      </td>
      <td data-label="Mesas cadastradas">{number.format(restaurant.table_count)}</td>
      <td data-label="Ação"><button type="button" className="admin-catalog-open" onClick={()=>onSelect(restaurant)}>Gerenciar</button></td>
     </tr>)}
    </tbody>
   </table>
   {!loading&&data&&data.total===0&&<p className="admin-catalog-empty">Nenhum restaurante encontrado para os filtros selecionados.</p>}
   {!loading&&data&&data.total>0&&!data.restaurants.length&&<p className="admin-catalog-empty">Esta página não possui resultados. Volte à página anterior.</p>}
   {loading&&!data&&<p className="admin-catalog-empty" role="status">Carregando estabelecimentos…</p>}
  </div>
  <p className="admin-catalog-activity-note">Atividade estimada pelos chamados registrados (garçom, conta e solicitações rápidas).
   Após 3 horas sem novo chamado, aparece “Inativo”. Isso não significa que o restaurante está fechado ou offline.
   O histórico segue a política de retenção; a informação é atualizada na consulta.</p>
  <footer className="admin-catalog-footer">
   <span>{data?number.format(data.total)+' restaurante(s) encontrado(s)':'Dados indisponíveis'}
    {data&&data.total>0?' · '+number.format(page+1)+' de '+number.format(totalPages)+' páginas':''}</span>
   <nav aria-label="Paginação de restaurantes">
    <button type="button" disabled={loading||page===0} onClick={()=>onPage(page-1)}><ChevronLeft size={16}/> Anterior</button>
    <button type="button" disabled={loading||!data||page+1>=totalPages} onClick={()=>onPage(page+1)}>Próxima <ChevronRight size={16}/></button>
   </nav>
  </footer>
 </section>;
}
