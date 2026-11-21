import type {ReactNode} from 'react';
import {ArrowRight,ClipboardList,ExternalLink,KeyRound,RefreshCw,ShieldCheck,Store} from 'lucide-react';

/** A4 — dados originados exclusivamente do endpoint administrativo de auditoria (MFA).
 * Nunca atribui saude a Cloudflare, backups, LGPD ou WAF sem telemetria externa.
 */
export type AdminAuditEvent={
 id:string;restaurant_id:string|null;restaurant_name:string|null;
 actor_type:string;actor_ref:string|null;action:string;
 target_type:string|null;target_id:string|null;occurred_at:string;
};
type Props={
 events:AdminAuditEvent[];loading:boolean;loaded:boolean;error:string;
 onRefresh:()=>void;onOpenAudit:()=>void;onOpenRecovery:()=>void;
 statusPanel:ReactNode;
};
const eventLabels:Record<string,string>={
 RESTAURANT_SUSPENDED:'Restaurante suspenso',
 RESTAURANT_REACTIVATED:'Restaurante reativado',
 RESTAURANT_UPDATED:'Configurações atualizadas',
 CREDENTIALS_RESET:'Credenciais redefinidas',
 TABLE_RENAMED:'Mesa renomeada',
 TABLE_DISABLED:'Mesa desativada',
 TABLE_BLOCK:'Mesa bloqueada',
 TABLE_UNBLOCK:'Mesa desbloqueada',
 TABLE_ENABLE:'Mesa reativada',
 'TABLE_RESET-ACCESS':'Acesso da mesa redefinido',
 TAG_BLOCK:'Tag NFC bloqueada',
 TAG_UNBLOCK:'Tag NFC desbloqueada',
 'TAG_RESET-ACCESS':'Acesso da tag NFC redefinido',
 TABLES_BULK_RELEASED:'Mesas liberadas em conjunto',
 TAG_CREATED:'Tag NFC criada',
 TAG_REPLACED:'Tag NFC substituída',
 RECOVERY_CODES_ROTATED:'Códigos de recuperação renovados',
};
export function displayAdminAuditAction(action:string){
 return eventLabels[action]??action.replaceAll('_',' ');
}
function eventWhen(value:string){
 const date=new Date(value);
 return Number.isFinite(date.getTime())
  ?date.toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})
  :'Data não disponível';
}

type ActivityProps=Pick<Props,'events'|'loading'|'loaded'|'error'|'onRefresh'|'onOpenAudit'>;
type ToolsProps=Pick<Props,'onOpenAudit'|'onOpenRecovery'>;

/** Card independente para permitir colunas sem linhas de altura acoplada. */
export function AdminRecentActivity({events,loading,loaded,error,onRefresh,onOpenAudit}:ActivityProps){
 return   <article className="admin-support-card admin-support-activity" aria-labelledby="admin-support-audit-title">
   <header className="admin-support-head">
    <div><p className="eyebrow">AUDITORIA ADMINISTRATIVA</p>
     <h2 id="admin-support-audit-title">Atividade recente</h2>
     <p>Últimos registros retornados pela auditoria da plataforma, sem dados sensíveis.</p>
    </div>
    <button type="button" className="admin-support-reload" aria-label="Atualizar atividade recente"
     onClick={onRefresh} disabled={loading}><RefreshCw size={17}/></button>
   </header>
   {error&&<p className="admin-support-error" role="alert">{error} Tente atualizar novamente.</p>}
   {loading&&!loaded&&<p className="admin-support-empty" role="status">Consultando registros…</p>}
   {!loading&&loaded&&!events.length&&<p className="admin-support-empty">Não há registros disponíveis nesta consulta.</p>}
   {events.length>0&&<ol className="admin-support-events">
    {events.map(event=><li key={event.id}>
     <span className="admin-support-event-icon"><ClipboardList size={16}/></span>
     <div className="admin-support-event-detail">
      <strong>{displayAdminAuditAction(event.action)}</strong>
      <p>{event.restaurant_name||'TOORU / geral'} · {event.actor_type==='ADMIN'?'Administrador TOORU':event.actor_type==='RESTAURANT'?'Restaurante':event.actor_type==='SYSTEM'?'Sistema':event.actor_type}</p>
     </div>
     <time dateTime={event.occurred_at}>{eventWhen(event.occurred_at)}</time>
    </li>)}
   </ol>}
   <button type="button" className="admin-support-text-action" onClick={onOpenAudit}>Abrir consulta detalhada <ArrowRight size={16}/></button>
   <p className="admin-support-note">Consulta pontual aos registros disponíveis. Não é um indicador de disponibilidade do serviço.</p>
  </article>;
}
export function AdminSupportTools({onOpenAudit,onOpenRecovery}:ToolsProps){
 return    <aside className="admin-support-card admin-support-aside" aria-labelledby="admin-support-tools-title">
   <div className="admin-support-head"><div><p className="eyebrow">CENTRAL DE SUPORTE</p>
    <h2 id="admin-support-tools-title">Acessos e ferramentas</h2>
    <p>Atalhos para operações já disponíveis na TOORU.</p>
   </div></div>
   <div className="admin-support-session">
    <ShieldCheck size={20}/><div><strong>Autenticação multifator</strong>
     <span>MFA confirmado no login desta sessão administrativa.</span></div>
   </div>
   <div className="admin-support-links">
    <button type="button" onClick={onOpenAudit}><ClipboardList size={19}/>
     <span><strong>Consultar auditoria</strong><small>Pesquisar ações, responsáveis e datas</small></span><ArrowRight size={17}/></button>
    <button type="button" onClick={onOpenRecovery}><KeyRound size={19}/>
     <span><strong>Recuperação da conta</strong><small>Gerenciar códigos mediante novo TOTP</small></span><ArrowRight size={17}/></button>
    <a href="/restaurante" target="_blank" rel="noopener noreferrer">
     <Store size={19}/><span><strong>Portal do Restaurante</strong><small>Abrir operação em nova aba</small></span><ExternalLink size={17}/></a>
   </div>
   <p className="admin-support-disclaimer">Status de WAF, backups, conformidade LGPD e disponibilidade de infraestrutura não são aferidos por este painel.</p>
   </aside>;
}

/** Composição legada mantida para outros usos sem duplicar a lógica dos cards. */
export function AdminSupportPanel({statusPanel,...props}:Props){
 return <section className="admin-support-layout" aria-label="Auditoria e suporte TOORU">
  <AdminRecentActivity {...props}/>
  <div className="admin-support-right">
   {statusPanel}
   <AdminSupportTools onOpenAudit={props.onOpenAudit} onOpenRecovery={props.onOpenRecovery}/>
  </div>
 </section>;
}
