import {useEffect,useRef,useState} from 'react';
import {Activity,CheckCircle2,Database,HelpCircle,RefreshCw,ShieldCheck,ShieldQuestion,TriangleAlert} from 'lucide-react';
import {api} from '../shared/api';

/** A verificação ocorre enquanto o Início do Admin permanece aberto/visível.
 * NÃO é monitoramento 24h, não consulta Worker DO/WS nem atesta LGPD/segurança global.
 */
export type AdminSystemStatusData={
 checkedAt:string;
 api:'responding';
 database:'ok'|'error';
 tenantLinks:'ok'|'mismatch'|'unknown';
 adminMfa:'verified';
 lgpdAssessment:'not_assessed';
 scope:'api-d1-and-tenant-links';
};
const INTERVAL_MS=5*60*1000;
type Level='ok'|'warning'|'unknown';
function StatusRow({icon:Icon,label,badge,level,description}:{
 icon:typeof Activity;label:string;badge:string;level:Level;description:string;
}){
 return <div className="admin-system-row">
  <span className="admin-system-row-icon"><Icon size={18}/></span>
  <span className="admin-system-row-label">{label}<span title={description} aria-label={description} className="admin-system-info" tabIndex={0}><HelpCircle size={14}/></span></span>
  <span className={'admin-system-pill '+('is-'+level)}>{badge}</span>
 </div>;
}
export function AdminSystemStatus(){
 const [data,setData]=useState<AdminSystemStatusData|null>(null);
 const [loading,setLoading]=useState(false),[error,setError]=useState('');
 const [reload,setReload]=useState(0);
 const request=useRef(0);
 useEffect(()=>{
  let active=true;
  async function check(){
   if(document.visibilityState==='hidden')return;
   const id=++request.current;
   setLoading(true);setError('');
   try{
    const result=await api<AdminSystemStatusData>('/admin/system-status');
    if(active&&id===request.current)setData(result);
   }catch{
    if(active&&id===request.current){
     setData(null);
     setError('Não foi possível executar as verificações nesta sessão.');
    }
   }finally{if(active&&id===request.current)setLoading(false);}
  }
  void check();
  const interval=window.setInterval(()=>void check(),INTERVAL_MS);
  const visibility=()=>{if(document.visibilityState==='visible')void check();};
  document.addEventListener('visibilitychange',visibility);
  return ()=>{active=false;request.current++;window.clearInterval(interval);document.removeEventListener('visibilitychange',visibility);};
 },[reload]);
 const platformOk=data?.api==='responding'&&data.database==='ok';
 const platformLabel=!data?'Não verificado':platformOk?'Respondendo':'Atenção';
 const platformLevel:Level=!data?'unknown':platformOk?'ok':'warning';
 const linksLabel=data?.tenantLinks==='ok'?'Sem desvios':data?.tenantLinks==='mismatch'?'Divergência':'Não verificado';
 const linksLevel:Level=data?.tenantLinks==='ok'?'ok':data?.tenantLinks==='mismatch'?'warning':'unknown';
 const mfaOk=data?.adminMfa==='verified';
 const checkedDate=data?.checkedAt?new Date(data.checkedAt):null;
 const dateLabel=checkedDate&&Number.isFinite(checkedDate.getTime())?
  checkedDate.toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}):'—';
 return <section className="admin-system-card" aria-labelledby="admin-system-title" aria-busy={loading}>
  <header className="admin-system-heading">
   <div><p className="eyebrow">DIAGNÓSTICO AUTOMÁTICO</p><h2 id="admin-system-title">Verificações da plataforma</h2></div>
   <button type="button" className="admin-system-refresh" onClick={()=>setReload(value=>value+1)}
    disabled={loading} aria-label="Executar verificações agora"><RefreshCw size={16}/></button>
  </header>
  <div className="admin-system-rows" aria-live="polite">
   <StatusRow icon={Activity} label="Status da plataforma" badge={platformLabel} level={platformLevel}
    description="Confere resposta autenticada da API e SELECT 1 no D1. Não verifica WebSocket, Durable Objects, site público ou uptime contínuo."/>
   <StatusRow icon={Database} label="Vínculos entre restaurantes" badge={linksLabel} level={linksLevel}
    description="Consulta vínculos do banco entre restaurantes, mesas, tags, ocupações e chamados. Não demonstra sozinho isolamento de permissões entre contas."/>
   <StatusRow icon={ShieldCheck} label="Acesso administrativo" badge={mfaOk?'MFA validado':'Não verificado'} level={mfaOk?'ok':'unknown'}
    description="A consulta é autenticada no servidor com uma sessão administrativa que concluiu MFA."/>
   <StatusRow icon={ShieldQuestion} label="Conformidade LGPD" badge="Não avaliada" level="unknown"
    description="Conformidade legal demanda avaliação jurídica, procedimentos, contratos e provas técnicas; não é certificada por este diagnóstico."/>
  </div>
  {error&&<p className="admin-system-error" role="alert"><TriangleAlert size={15}/>{error}</p>}
  <footer className="admin-system-footnote">
   <span>{loading?'Verificando…':'Última verificação: '+dateLabel}</span>
   <span>Reconsulta a cada 5 min enquanto o painel está aberto e visível.</span>
   <span>Diagnóstico parcial; não é certificação de segurança nem monitoramento 24h.</span>
  </footer>
 </section>;
}
