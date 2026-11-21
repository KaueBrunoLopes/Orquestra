import {useEffect,useMemo,useRef,useState} from 'react';
import {Activity,Bell,BellOff,Clock3,Database,HelpCircle,ListChecks,RefreshCw,ShieldCheck,ShieldQuestion,TriangleAlert} from 'lucide-react';
import {api} from '../shared/api';
import {newlyActiveAlertIds,operationalAlerts} from './operationalAlertRules';
import {AdminCapacityUsage} from './AdminCapacityUsage';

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
 operationalScope?:'db-job-heartbeat-and-event-outbox';
 operations?:{
  maintenance:{state:'ok'|'warning'|'unknown';reason:'recent'|'failed'|'running'|'overdue'|'not_observed'|'unavailable';lastSucceededAt:string|null;lastStartedAt:string|null};
  outbox:{state:'ok'|'warning'|'unknown';reason:'empty'|'processing'|'stalled'|'unavailable';pending:number|null;oldestPendingAt:string|null};
 };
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
 const [notifications,setNotifications]=useState<'off'|'enabled'|'blocked'|'unsupported'>(
  ()=>typeof window==='undefined'||!('Notification' in window)?'unsupported':'off'
 );
 const notified=useRef<Set<string>>(new Set());
 const alerts=useMemo(()=>operationalAlerts(data,error),[data,error]);
 useEffect(()=>{
  const activeIds=new Set<string>(alerts.map(a=>a.id));
  // Quando a ocorrência é resolvida, uma futura ocorrência deve poder notificar.
  for(const id of notified.current)if(!activeIds.has(id))notified.current.delete(id);
  if(notifications!=='enabled'||typeof Notification==='undefined'||
     Notification.permission!=='granted'||document.visibilityState==='hidden')return;
  const unseen=newlyActiveAlertIds(alerts,notified.current);
  for(const id of unseen){
   const alert=alerts.find(a=>a.id===id);
   if(!alert)continue;
   try{
    const notice=new Notification('ORQUESTRA · '+alert.title,{
     body:alert.action,tag:'orquestra-ops-'+id
    });
    notice.onclick=()=>window.focus();
    notified.current.add(id);
   }catch{
    // Permissões/suporte variam por navegador; o aviso visível permanece.
    setNotifications('blocked');
    break;
   }
  }
 },[alerts,notifications]);
 async function toggleNotifications(){
  if(notifications==='enabled'){setNotifications('off');return;}
  if(typeof Notification==='undefined'){setNotifications('unsupported');return;}
  try{
   const permission=await Notification.requestPermission();
   setNotifications(permission==='granted'?'enabled':'blocked');
  }catch{setNotifications('blocked');}
 }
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
 const cron=data?.operations?.maintenance;
 const queue=data?.operations?.outbox;
 const cronLabel=cron?.reason==='recent'?'Em dia':cron?.reason==='failed'?'Falhou':
  cron?.reason==='overdue'?'Atrasada':cron?.reason==='running'?'Executando':
  cron?.reason==='not_observed'?'Aguardando Cron':'Não verificado';
 const queueLabel=queue?.reason==='empty'?'Sem pendências':
  queue?.reason==='stalled'?'Revisar: '+queue.pending:
  queue?.reason==='processing'?'Processando: '+queue.pending:'Não verificado';
 const lastSuccess=cron?.lastSucceededAt?new Date(cron.lastSucceededAt):null;
 const lastSuccessLabel=lastSuccess&&Number.isFinite(lastSuccess.getTime())?
  lastSuccess.toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}):'ainda não observada';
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
   <StatusRow icon={Clock3} label="Cron de manutenção" badge={cronLabel} level={cron?.state??'unknown'}
    description="Verifica o último resultado gravado no D1 pela tarefa horária de limpeza. Um resultado ausente, falho ou antigo não é considerado sucesso; a Cloudflare deve ser consultada para detalhes." />
   <StatusRow icon={ListChecks} label="Fila de sincronização" badge={queueLabel} level={queue?.state??'unknown'}
    description="Observa somente quantidade e idade de eventos ainda não entregues ao processador; alerta após 10 minutos, 100 eventos ou cinco tentativas. Não prova que navegadores receberam WebSockets." />
   <StatusRow icon={ShieldCheck} label="Acesso administrativo" badge={mfaOk?'MFA validado':'Não verificado'} level={mfaOk?'ok':'unknown'}
    description="A consulta é autenticada no servidor com uma sessão administrativa que concluiu MFA."/>
   <StatusRow icon={ShieldQuestion} label="Conformidade LGPD" badge="Não avaliada" level="unknown"
    description="Conformidade legal demanda avaliação jurídica, procedimentos, contratos e provas técnicas; não é certificada por este diagnóstico."/>
  </div>
  {data?.operations&&<p className="admin-ops-meta">Última manutenção concluída: {lastSuccessLabel}. Valores calculados a partir do D1, sem dados pessoais.</p>}
  <AdminCapacityUsage/>
  <section className="admin-op-alert-panel" aria-label="Alertas operacionais">
   <div className="admin-op-alert-toolbar">
    <div className="admin-op-alert-summary" aria-live="polite">
     {alerts.length>0
      ?<><TriangleAlert size={15} aria-hidden="true"/><strong>{alerts.length} {alerts.length===1?'alerta requer':'alertas requerem'} atenção</strong></>
      :<><ShieldCheck size={15} aria-hidden="true"/><span>{data&&!error?'Nenhum alerta crítico detectado nesta verificação.':'Aguardando verificação para avaliar os alertas.'}</span></>}
    </div>
    {notifications!=='unsupported'&&
     <button type="button" className="admin-op-notification-toggle"
      disabled={notifications==='blocked'} onClick={()=>void toggleNotifications()}
      aria-pressed={notifications==='enabled'}>
      {notifications==='enabled'?<BellOff size={15} aria-hidden="true"/>:<Bell size={15} aria-hidden="true"/>}
      {notifications==='enabled'?'Desativar avisos':'Notificações do navegador'}
     </button>}
   </div>
   {alerts.length>0&&<div className="admin-op-alert-list">
    {alerts.map(alert=><div key={alert.id} className={'admin-op-alert-item severity-'+alert.severity}>
     <strong>{alert.title}</strong><p>{alert.action}</p>
    </div>)}
   </div>}
   <p className="admin-op-alert-limits">
    {notifications==='enabled'?'Avisos do navegador ativados para esta sessão. ':
     notifications==='blocked'?'Permissão de notificações negada ou bloqueada pelo navegador. ':
     notifications==='unsupported'?'Este navegador não oferece notificações desta página. ':
     'Notificações desligadas por padrão; ative somente se desejar. '}
    A verificação acontece a cada 5 minutos enquanto este painel estiver aberto e visível; não envia e-mails nem alertas com o navegador fechado.
   </p>
  </section>
  {error&&<p className="admin-system-error" role="alert"><TriangleAlert size={15}/>{error}</p>}
  <footer className="admin-system-footnote">
   <span>{loading?'Verificando…':'Última verificação: '+dateLabel}</span>
   <span>Reconsulta a cada 5 min enquanto o painel está aberto e visível.</span>
   <span>Diagnóstico parcial: alertas locais e opcionais; não verifica backups, restauração, uptime externo ou WebSocket real; não envia alertas 24h.</span>
  </footer>
 </section>;
}
