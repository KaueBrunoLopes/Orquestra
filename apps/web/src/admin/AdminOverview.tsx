import {BellRing,ChartNoAxesCombined,LayoutGrid,RefreshCw,Store} from 'lucide-react';

export type AdminOverviewData={
 restaurants:number;
 activeTables:number;
 requestsToday:number;
 attendedToday:number;
 attendanceRate:number|null;
 day:string;
 timezone:'America/Sao_Paulo';
 computedAt:string;
 periodStart:string;
 periodEnd:string;
};
type Props={
 data:AdminOverviewData|null;
 loading:boolean;
 error:string;
 onRefresh:()=>void;
};
const integer=new Intl.NumberFormat('pt-BR');
const percent=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});
function displayDate(day:string|undefined){
 if(!day)return '—';
 const [year,month,date]=day.split('-');
 return year&&month&&date?date+'/'+month+'/'+year:'—';
}
export function AdminOverview({data,loading,error,onRefresh}:Props){
 const available=!!data;
 const value=(n:number|undefined)=>n===undefined?'—':integer.format(n);
 const rate=data?.attendanceRate;
 return <section className="admin-overview" aria-labelledby="admin-overview-title" aria-busy={loading}>
  <div className="admin-overview-heading">
   <div>
    <p className="eyebrow">INDICADORES DA PLATAFORMA</p>
    <h2 id="admin-overview-title">Visão geral</h2>
    <p className="admin-overview-subtitle">Todos os restaurantes · Dia {displayDate(data?.day)} (São Paulo)</p>
   </div>
   <button type="button" className="admin-kpi-refresh" onClick={onRefresh} disabled={loading}
    aria-label="Atualizar indicadores administrativos">
    <RefreshCw size={16}/><span>{loading?'Atualizando…':'Atualizar'}</span>
   </button>
  </div>
  {error&&<div className="notice warning" role="alert">{error} Use Atualizar para tentar novamente.</div>}
  <div className="admin-kpi-grid">
   <article className="admin-kpi-card">
    <div className="admin-kpi-icon"><Store size={25} strokeWidth={1.9}/></div>
    <div className="admin-kpi-details"><h3>Restaurantes</h3>
     <strong>{value(data?.restaurants)}</strong>
     <p>Todos os cadastrados</p>
    </div>
   </article>
   <article className="admin-kpi-card">
    <div className="admin-kpi-icon"><LayoutGrid size={25} strokeWidth={1.9}/></div>
    <div className="admin-kpi-details"><h3>Mesas ativas</h3>
     <strong>{value(data?.activeTables)}</strong>
     <p>De restaurantes ativos</p>
    </div>
   </article>
   <article className="admin-kpi-card">
    <div className="admin-kpi-icon"><BellRing size={25} strokeWidth={1.9}/></div>
    <div className="admin-kpi-details"><h3>Chamados hoje</h3>
     <strong>{value(data?.requestsToday)}</strong>
     <p>Solicitações criadas no dia</p>
    </div>
   </article>
   <article className="admin-kpi-card">
    <div className="admin-kpi-icon"><ChartNoAxesCombined size={25} strokeWidth={1.9}/></div>
    <div className="admin-kpi-details"><h3>Taxa de atendimento</h3>
     <strong>{available&&rate!==null&&rate!==undefined?percent.format(rate)+'%':'—'}</strong>
     <p>{available&&data.requestsToday>0
       ?value(data.attendedToday)+' atendidos de '+value(data.requestsToday)+' chamados'
       :available?'Sem chamados hoje':'Aguardando dados'}</p>
    </div>
   </article>
  </div>
  <p className="admin-kpi-footnote">
   Taxa = chamados criados hoje com status <strong>Atendido</strong> ÷ total de chamados criados hoje.
   Contagens globais da plataforma, não do restaurante selecionado.
  </p>
 </section>;
}
