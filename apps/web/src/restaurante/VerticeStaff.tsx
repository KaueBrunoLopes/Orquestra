import {useEffect,useRef,useState,type FormEvent} from 'react';
import {isOperationArea,operationAllowed,OPERATION_LABELS,type OperationArea} from '../../../../services/api/src/verticeOperationAreas';
import {Copy,PanelLeftOpen,PanelLeftClose} from 'lucide-react';
import {StaffFinance,CashIndicators} from './StaffFinance';
import {CashierNavigation} from './CashierNavigation';
import {StaffSalesHistory} from './StaffSalesHistory';
import {StaffCashShift} from './StaffCashShift';
import {StaffCounter} from './StaffCounter';
import {StaffBasicSettlement} from './StaffBasicSettlement';
import {StaffPrint,StaffPrintSettings} from './StaffPrint';
import {StaffKitchen,StaffKitchenSettings} from './StaffKitchen';
import {StaffTransfers} from './StaffTransfers';
import {StaffPermissions,StaffSeats} from './StaffOperationControls';
import {StaffOrderActions} from './StaffOrderActions';
import {StaffOrders,StaffOrderSettings} from './StaffOrders';
import {StaffFloor} from './StaffFloor';
import {StaffClub} from '../club/StaffClub';
import './staffBlueGray.css';
import './restaurantSetup.css';
import {api,post,ApiError,humanError} from '../shared/api';
import {askConfirm} from '../shared/confirmDialog';
import {useStaffAlertsEnabled} from '../shared/staffAlerts';

type Role='WAITER'|'KITCHEN'|'CASHIER'|'MANAGER';
const roles:Record<Role,string>={WAITER:'Garçom',KITCHEN:'Cozinha',CASHIER:'Caixa',MANAGER:'Gerência'};
type Member={id:string;displayName:string;role:Role;status:'ACTIVE'|'DISABLED';revision:number;locked:boolean};
type Device={id:string;label:string;status:'AUTHORIZED'|'REVOKED'};
type Roster=Pick<Member,'id'|'displayName'|'role'>[];
type StaffList={staff:Member[];devices:Device[];csrfToken?:string;restaurantSlug?:string|null};
type Pairing={code:string;restaurantSlug:string;expiresAt:string};
type Modules={staff?:boolean;menu:boolean;orders:boolean;kds:boolean;billing:boolean;manualPrint:boolean;loyalty?:boolean};
type Principal={staffId:string;displayName:string;role:Role;expiresAt:string;csrfToken:string;permissions?:string[];modules?:Modules};
const base='/restaurant/vertice/staff';
const staffBase='/vertice/staff';
function message(e:unknown){
 if(e instanceof ApiError){
  const map:Record<string,string>={STAFF_OPERATION_RESTAURANT_MISMATCH:'Este aparelho está autorizado para outro restaurante. Autorize-o novamente para continuar.',STAFF_OPERATION_INVALID:'O atalho não é válido. Volte à Central de Operações.',STAFF_MANAGER_SELF_LOCKOUT:'Você não pode desativar o próprio acesso nem revogar o aparelho em uso.',STAFF_PERMISSION_DENIED:'Seu perfil não tem permissão para esta ação.',INVALID_STAFF:'Revise o nome e o PIN (6 a 8 números, sem repetir o mesmo número).',INVALID_PIN:'O PIN precisa ter de 6 a 8 números e não pode repetir o mesmo número.',STAFF_WRITE_CONFLICT:'A autorização ou o cadastro mudou. Atualize a lista.',CSRF_FAILED:'Sessão alterada. Atualize a lista ou entre novamente.',STAFF_PIN_LOCKED:'PIN temporariamente bloqueado. Procure a gerência.',STAFF_REVISION_CONFLICT:'O cadastro mudou. Atualize a lista e tente novamente.',STAFF_AUTH_NOT_CONFIGURED:'Autenticação da equipe ainda não configurada.',PAIRING_INVALID:'Código inválido ou expirado.',VERTICE_STAFF_NOT_AVAILABLE:'Módulo de equipe indisponível.',STAFF_DEVICE_REVOKED:'Aparelho revogado. Solicite novo pareamento.'};
  return map[e.code]||humanError(e);
 }
 return humanError(e);
}
const pinProps={type:'password',inputMode:'numeric' as const,autoComplete:'off',pattern:'[0-9]{6,8}',minLength:6,maxLength:8,required:true};

/** Cadastro da equipe e dos aparelhos. Dois lugares, mesma API e mesmas regras:
 * - painel do restaurante (login do restaurante);
 * - /equipe, para o gerente logado (decisão do proprietário, 05/12/2026: sem autenticador, sem depender do outro painel). */
export type StaffEditorMode={kind:'portal'}|{kind:'manager';csrfToken:string;selfId:string};
/** Link do /equipe para mandar aos funcionários (pedido do proprietário, 07/12/2026). Leva só o identificador público do
 * restaurante, que já preenche a tela de autorização; o aparelho continua precisando do código da gerência e cada pessoa do PIN. */
export const staffLink=(slug:string,origin=window.location.origin)=>`${origin}/equipe?restaurante=${encodeURIComponent(slug)}`;
function slugFromLink(){
 const raw=new URLSearchParams(window.location.search).get('restaurante')??'';
 return /^[a-z0-9-]{2,80}$/.test(raw.toLowerCase())?raw.toLowerCase():'';
}
function StaffLinkBox({slug}:{slug:string}){
 const link=staffLink(slug),[status,setStatus]=useState('');
 async function copy(){
  try{await navigator.clipboard.writeText(link);setStatus('Link copiado. Cole no WhatsApp ou onde preferir.');}
  catch{setStatus('Não foi possível copiar automaticamente. Selecione o link e copie.');}
 }
 return <div className="staff-link-box">
  <div><strong>Link do painel da equipe</strong><code>{link}</code>
   <small>Envie aos funcionários. O link só abre a tela de entrada: o aparelho ainda precisa do código da gerência e cada pessoa entra com o próprio PIN.</small></div>
  <button type="button" className="btn secondary small" onClick={()=>void copy()}><Copy size={16}/> Copiar link</button>
  {status&&<p className="hint" role="status">{status}</p>}
 </div>;
}

export function VerticeStaffEditor({mode={kind:'portal'}}:{mode?:StaffEditorMode}={}){
 const manager=mode.kind==='manager';
 const paths=manager?{staff:staffBase+'/team',pair:staffBase+'/pairings',device:staffBase+'/devices/'}:{staff:base,pair:'/restaurant/vertice/devices/pairings',device:'/restaurant/vertice/devices/'};
 const [data,setData]=useState<StaffList|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [displayName,setName]=useState(''),[role,setRole]=useState<Role>('WAITER'),[pin,setPin]=useState('');
 const [label,setLabel]=useState(''),[pairing,setPairing]=useState<Pairing|null>(null);
 const [edit,setEdit]=useState<Member|null>(null),[reset,setReset]=useState<Member|null>(null),[newPin,setNewPin]=useState('');
 const pending=useRef(false);
 async function load(){setData(await api<StaffList>(paths.staff));}
 function mutate<T=unknown>(path:string,body:unknown,method='POST'){
  const token=manager?mode.csrfToken:data?.csrfToken;
  if(!token)throw new Error('Sessão alterada. Atualize a lista.');
  return api<T>(path,{method,headers:{'content-type':'application/json','X-CSRF-Token':token},body:JSON.stringify(body)});
 }
 useEffect(()=>{let active=true;void api<StaffList>(paths.staff).then(v=>{if(active)setData(v);}).catch(e=>{if(active)setError(message(e));});return()=>{active=false;};},[]);
 useEffect(()=>{if(!pairing)return;const timer=window.setTimeout(()=>setPairing(null),Math.max(0,Date.parse(pairing.expiresAt)-Date.now()));return()=>window.clearTimeout(timer);},[pairing]);
 async function run(action:()=>Promise<unknown>){
  if(pending.current)return;pending.current=true;setBusy(true);setError('');setNotice('');
  try{await action();}catch(e){setError(message(e));}finally{pending.current=false;setBusy(false);}
 }
 function create(e:FormEvent){e.preventDefault();const who=displayName.trim();void run(async()=>{try{await mutate(paths.staff,{displayName:who,role,pin});setName('');setNotice(`${who} cadastrado. Entregue o PIN a ${who}; para entrar, escolha o nome no /equipe de um aparelho autorizado.`);}finally{setPin('');}await load();});}
 const selfId=manager?mode.selfId:null;
 const staffList=data?.staff??[];
 return <div className={'vertice-staff-editor'+(manager?' staff-team-editor':'')}>
  <section className="panel" id="vertice-staff-new" aria-labelledby={manager?'staff-team-title':'vertice-staff-title'}>
   {manager?<><p className="eyebrow">GERÊNCIA</p><h2 id="staff-team-title">Equipe</h2><p>Cadastre garçons, cozinha e caixa. Cada pessoa entra no /equipe com o próprio nome e PIN, em um aparelho autorizado.</p></>
    :<><h2 id="vertice-staff-title">Equipe e aparelhos</h2><p>Cadastre a equipe e autorize os aparelhos. O gerente também pode fazer isso pelo próprio /equipe.</p></>}
   {data?.restaurantSlug&&<StaffLinkBox slug={data.restaurantSlug}/>}
   {error&&<p className="notice error" role="alert">{error}</p>}
   {notice&&<p className="notice success" role="status">{notice}</p>}
   <h3>Novo funcionário</h3>
   <form onSubmit={create}><fieldset disabled={busy||!data}>
    <label>Nome<input value={displayName} onChange={e=>setName(e.target.value)} required minLength={2} maxLength={80} autoComplete="off"/></label>
    <label>Perfil<select value={role} onChange={e=>setRole(e.target.value as Role)}>{Object.entries(roles).map(([key,value])=><option key={key} value={key}>{value}</option>)}</select></label>
    <label>PIN (6 a 8 números)<input {...pinProps} value={pin} onChange={e=>setPin(e.target.value)}/></label>
    <button className="btn" type="submit">Cadastrar</button>
   </fieldset></form>
  </section>
  <section className="panel"><div className="staff-section-head"><h2>Funcionários</h2><button className="btn secondary small" type="button" disabled={busy} onClick={()=>void run(load)}>Atualizar</button></div>
   {!data&&!error&&<p role="status">Carregando…</p>}
   {data&&staffList.length===0&&<p>Nenhum funcionário cadastrado.</p>}
   {staffList.map(m=><article key={m.id} className="vertice-staff-row"><strong>{m.displayName}{m.id===selfId?' (você)':''}</strong><p>{roles[m.role]} · {m.status==='ACTIVE'?'Ativo':'Desativado'}{m.locked?' · PIN bloqueado':''}</p>
    <div className="inline-controls">
     <button className="btn secondary small" disabled={busy} onClick={()=>{setEdit({...m});setReset(null);setNewPin('');}}>Editar</button>
     <button className="btn secondary small" disabled={busy} onClick={()=>{setReset(m);setEdit(null);setNewPin('');}}>Redefinir PIN</button>
     {m.id!==selfId&&<button className="btn secondary small" disabled={busy} onClick={async()=>{const status=m.status==='ACTIVE'?'DISABLED':'ACTIVE';if(!await askConfirm(status==='DISABLED'?'Desativar funcionário e encerrar seus turnos?':'Reativar funcionário?'))return;void run(async()=>{await mutate(paths.staff+'/'+m.id,{revision:m.revision,status},'PATCH');setEdit(null);setReset(null);setNewPin('');await load();});}}>{m.status==='ACTIVE'?'Desativar':'Reativar'}</button>}
    </div></article>)}
   {edit&&<form onSubmit={e=>{e.preventDefault();void run(async()=>{await mutate(paths.staff+'/'+edit.id,{revision:edit.revision,displayName:edit.displayName,...(edit.id===selfId?{}:{role:edit.role})},'PATCH');setEdit(null);await load();});}}><fieldset disabled={busy}>
    <legend>Editar {edit.displayName}</legend><label>Nome<input required minLength={2} maxLength={80} value={edit.displayName} onChange={e=>setEdit({...edit,displayName:e.target.value})}/></label>
    {edit.id!==selfId&&<label>Perfil<select value={edit.role} onChange={e=>setEdit({...edit,role:e.target.value as Role})}>{Object.entries(roles).map(([key,value])=><option key={key} value={key}>{value}</option>)}</select></label>}
    <button className="btn" type="submit">Salvar</button> <button className="btn secondary" type="button" onClick={()=>setEdit(null)}>Cancelar</button>
   </fieldset></form>}
   {reset&&<form onSubmit={async e=>{e.preventDefault();if(!await askConfirm('Redefinir PIN e encerrar os turnos anteriores?'))return;void run(async()=>{try{await mutate(paths.staff+'/'+reset.id+'/pin',{pin:newPin,revision:reset.revision});setReset(null);}finally{setNewPin('');}await load();});}}><fieldset disabled={busy}>
    <legend>Redefinir PIN de {reset.displayName}</legend><label>Novo PIN<input {...pinProps} value={newPin} onChange={e=>setNewPin(e.target.value)}/></label>
    <button className="btn" type="submit">Redefinir</button> <button className="btn secondary" type="button" onClick={()=>{setReset(null);setNewPin('');}}>Cancelar</button>
   </fieldset></form>}
  </section>
  <section className="panel" id="vertice-staff-pair"><h2>Autorizar aparelho</h2><p>Gera um código de uso único para liberar o /equipe em um celular, tablet ou computador da equipe.</p><form onSubmit={e=>{e.preventDefault();void run(async()=>{setPairing(null);setPairing(await mutate<Pairing>(paths.pair,{label}));setLabel('');});}}><fieldset disabled={busy||!data}><label>Nome do aparelho<input required minLength={2} maxLength={80} value={label} onChange={e=>setLabel(e.target.value)} placeholder="Ex.: Celular do salão"/></label><button className="btn">Gerar código</button></fieldset></form>
   {pairing&&<div className="notice" role="status"><p>No aparelho, abra /equipe e informe:</p><p>Restaurante: <strong>{pairing.restaurantSlug}</strong></p><p>Código: <strong>{pairing.code}</strong></p><p>Válido até {new Date(pairing.expiresAt).toLocaleTimeString('pt-BR')}. Uso único.</p><button className="btn secondary small" onClick={()=>setPairing(null)}>Ocultar código</button></div>}
  </section>
  {data&&<section className="panel"><h2>Aparelhos autorizados</h2>
   {!data.devices.length&&<p>Nenhum aparelho autorizado.</p>}
   {data.devices.map(d=><article key={d.id} className="vertice-staff-row"><strong>{d.label}</strong><p>{d.status==='AUTHORIZED'?'Autorizado':'Revogado'}</p>{d.status==='AUTHORIZED'&&<button className="btn secondary small" disabled={busy} onClick={async()=>{if(await askConfirm('Revogar aparelho e encerrar suas sessões?'))void run(async()=>{await mutate(paths.device+d.id+'/revoke',{});await load();});}}>Revogar aparelho</button>}</article>)}
  </section>}
 </div>;
}

function preferredTheme():'light'|'dark'{
 // Sem armazenamento local: aparelho compartilhado não guarda preferências do turno.
 try{return window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}catch{return 'light';}
}
type Screen='loading'|'pair'|'login'|'session'|'unavailable'|'error';
export function VerticeStaffAccess(){
 const [orderPending,setOrderPending]=useState(false),[financePending,setFinancePending]=useState(false),[basicPending,setBasicPending]=useState(false),[shiftPending,setShiftPending]=useState(false),[counterPending,setCounterPending]=useState(false);
 const [requestedCheck,setRequestedCheck]=useState<{id:string}|null>(null);
 const [screen,setScreen]=useState<Screen>('loading'),[roster,setRoster]=useState<Roster>([]),[principal,setPrincipal]=useState<Principal|null>(null);
 const [slug,setSlug]=useState(slugFromLink),[code,setCode]=useState(''),[staffId,setStaffId]=useState(''),[pin,setPin]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [theme,setTheme]=useState<'light'|'dark'>(preferredTheme);
 const [alertsOn,setAlertsOn]=useStaffAlertsEnabled();
 const [staffTab,setStaffTab]=useState<'atender'|'lancamentos'|'indicadores'|'semconsumo'|'clube'|'gerencia'|'historico'|'turno'|'balcao'>('atender');
 const [requestedTable,setRequestedTable]=useState<{id:string}|null>(null);
 const [cashierCollapsed,setCashierCollapsed]=useState(true);
 const mobileMenuTrigger=useRef<HTMLButtonElement>(null);
 function closeCashierMenu(){setCashierCollapsed(true);if(window.matchMedia('(max-width: 899px)').matches)window.requestAnimationFrame(()=>mobileMenuTrigger.current?.focus());}
 useEffect(()=>{const media=window.matchMedia('(max-width: 899px)');const reset=()=>setCashierCollapsed(true);media.addEventListener('change',reset);return()=>media.removeEventListener('change',reset);},[]);
 useEffect(()=>{if(cashierCollapsed)return;const key=(e:KeyboardEvent)=>{if(e.key==='Escape'&&window.matchMedia('(max-width: 899px)').matches&&!document.querySelector('dialog[open]')){e.preventDefault();closeCashierMenu();}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[cashierCollapsed]);
 const pending=useRef(false);
 const [operation]=useState<OperationArea|null>(()=>{const value=new URLSearchParams(window.location.search).get('area');return isOperationArea(value)?value:null;});
 const [operationSlug]=useState(slugFromLink);
 const contextQuery=operation?'?'+new URLSearchParams({area:operation,restaurante:operationSlug}).toString():'';
 const [wrongRestaurant,setWrongRestaurant]=useState(false);
 async function resolve(){
  setWrongRestaurant(false);
  setPrincipal(null);setPin('');setStaffId('');setRoster([]);setScreen('loading');setStaffTab(operation==='comandas'?'lancamentos':'atender');setRequestedTable(null);setCashierCollapsed(true);
  try{setPrincipal(await api<Principal>(staffBase+'/me'+contextQuery));setScreen('session');return;}catch(e){if(!(e instanceof ApiError)||e.status!==401){setWrongRestaurant(e instanceof ApiError&&e.code==='STAFF_OPERATION_RESTAURANT_MISMATCH');setScreen(e instanceof ApiError&&e.status===404?'unavailable':'error');throw e;}}
  try{setRoster((await api<{staff:Roster}>(staffBase+'/roster'+contextQuery)).staff);setScreen('login');}catch(e){if(e instanceof ApiError&&e.status===401){setScreen('pair');return;}setWrongRestaurant(e instanceof ApiError&&e.code==='STAFF_OPERATION_RESTAURANT_MISMATCH');setScreen(e instanceof ApiError&&e.status===404?'unavailable':'error');throw e;}
 }
 async function run(fn:()=>Promise<unknown>){if(pending.current)return;pending.current=true;setBusy(true);setError('');try{await fn();}catch(e){setError(message(e));}finally{setBusy(false);pending.current=false;}}
 useEffect(()=>{void run(resolve);},[]);
 useEffect(()=>{if(screen!=='session'||!principal)return;const t=window.setTimeout(()=>void run(resolve),Math.max(0,Date.parse(principal.expiresAt)-Date.now()));return()=>window.clearTimeout(t);},[screen,principal]);
 const has=(x:string)=>!!principal?.permissions?.includes(x);
 // Só aparece o que está ligado neste restaurante e é permitido ao perfil (pedido do proprietário, 05/12/2026).
 const on=(k:keyof Modules)=>!!principal?.modules?.[k];
 // Clube: garçom, caixa e gerência operam; cozinha não (regra fixa no servidor, 06/12/2026).
 const clubOn=on('loyalty')&&principal?.role!=='KITCHEN';
 const areaAllowed=!!principal&&(!operation||operationAllowed(operation,{...principal.modules,staff:true},principal.role,has));
 const nothingToShow=!operation&&!!principal&&principal.role!=='MANAGER'&&!has('VIEW_TABLES')&&!(on('kds')&&has('VIEW_KDS'))&&!(on('orders')&&(has('CREATE_ORDER')||has('VIEW_BILL')))&&!(on('manualPrint')&&(has('PRINT_ORDER')||has('REPRINT_ORDER')))&&!clubOn;
 const brand=<div className="staff-brand"><img src="/tooru-mark.svg" alt=""/> <span>TOORU</span></div>;
 const themeToggle=<button type="button" className="btn secondary small staff-theme-toggle" aria-pressed={theme==='dark'} onClick={()=>setTheme(t=>t==='dark'?'light':'dark')}>{theme==='dark'?'Modo claro':'Modo escuro'}</button>;
 // Som e vibração de chamados/pedidos novos: ligado por padrão, desligável neste aparelho.
 const alertsToggle=<button type="button" className="btn secondary small staff-alerts-toggle" aria-pressed={alertsOn} title="Som e vibração quando chega chamado ou pedido novo" onClick={()=>setAlertsOn(!alertsOn)}>{alertsOn?'Som ligado':'Som desligado'}</button>;
 return <div className="staff-app" data-staff-design="blue-gray" data-staff-theme={theme}>
  {screen==='session'&&principal?<div className={'staff-shell'+(operation==='caixa'?' staff-shell-cashier '+(cashierCollapsed?'cashier-collapsed':'cashier-expanded'):'')}>
   <header className="staff-topbar">
    {operation==='caixa'&&areaAllowed&&<button ref={mobileMenuTrigger} type="button" className="cashier-mobile-trigger" aria-label={cashierCollapsed?'Abrir menu':'Recolher menu'} aria-expanded={!cashierCollapsed} aria-controls="cashier-navigation" onClick={()=>setCashierCollapsed(v=>!v)}>{cashierCollapsed?<PanelLeftOpen size={21}/>:<PanelLeftClose size={21}/>}</button>}
    {brand}
    <div className="staff-identity"><p className="eyebrow">ORQUESTRA RESTAURANTE · {operation?OPERATION_LABELS[operation]:'EQUIPE'}</p><h1>Olá, {principal.displayName}</h1><p>{roles[principal.role]} · Sessão individual ativa</p></div>
    <div className="staff-actions">{alertsToggle}{themeToggle}<button className="btn" disabled={busy} onClick={()=>void run(async()=>{if((orderPending||financePending||basicPending||shiftPending||counterPending)&&!await askConfirm('Há uma operação não confirmada. Consulte a equipe antes de repetir. Encerrar mesmo assim?'))return;await post(staffBase+'/logout',{},{'content-type':'application/json','X-CSRF-Token':principal.csrfToken});await resolve();})}>Encerrar turno</button></div>
   </header>
   {/* Análise de UX de 07/12/2026: em vez de um rolo único, três abas. "Atender" abre primeiro; as abas
       escondidas continuam montadas (hidden) para não perder operação pendente nem estado do formulário. */}
   {(()=>{
    const csrf=principal.csrfToken;
    const waiterWorkspace=principal.role==='WAITER'&&(!operation||operation==='salao'||operation==='comandas');
    const cashWorkspace=(!operation&&principal.role==='CASHIER'||operation==='caixa')&&on('billing')&&has('VIEW_BILL');
    const separateSettlement=operation==='caixa'&&cashWorkspace;
    const canLaunch=on('orders')&&has('CREATE_ORDER');
    const launchItems=[
     (!operation||operation==='comandas'||waiterWorkspace)&&canLaunch&&<StaffOrders key="orders" requestedTable={requestedTable} onPendingChange={setOrderPending}/>,
     operation==='comandas'&&!has('CREATE_ORDER')&&<section key="order-access"><h2>Lançamento de pedidos</h2><p role="status">Seu perfil não tem permissão Criar pedido. Solicite a liberação à gerência; as outras operações autorizadas continuam disponíveis.</p></section>,
     (!operation||operation==='comandas'||waiterWorkspace)&&on('orders')&&(has('APPROVE_NFC')||has('CANCEL_PREPARATION'))&&<StaffOrderActions key="approve" csrfToken={csrf}/>,
     (!operation||operation==='comandas'||waiterWorkspace)&&on('orders')&&has('TRANSFER_ITEMS')&&<StaffTransfers key="transfers" csrfToken={csrf}/>
    ].filter(Boolean);
    const atender=[
     (!operation||operation==='salao'||waiterWorkspace)&&has('VIEW_TABLES')&&<StaffFloor key="floor" csrfToken={csrf} canOpenOrders={canLaunch&&(waiterWorkspace||!!operationSlug)} restaurantSlug={operationSlug} onOpenOrders={waiterWorkspace?(id)=>{setRequestedTable({id});setStaffTab('lancamentos');window.scrollTo({top:0});}:undefined}/>,
     ...(!waiterWorkspace?launchItems:[]),
     (!operation||operation==='cozinha')&&on('kds')&&(has('VIEW_KDS')||has('VIEW_TABLES'))&&<StaffKitchen key="kitchen" csrfToken={csrf} viewKds={has('VIEW_KDS')} viewSalon={!operation&&has('VIEW_TABLES')} updateKds={has('UPDATE_KDS')}/>,
     (!operation||operation==='caixa')&&on('billing')&&has('VIEW_BILL')&&<StaffFinance key="finance" csrfToken={csrf} permissions={principal.permissions??[]} managerVerified={principal.role==='MANAGER'} onPendingChange={setFinancePending} requestedCheck={requestedCheck} active={staffTab==='atender'} clubEnabled={clubOn&&(principal.role==='CASHIER'||principal.role==='MANAGER')}/>,
     !separateSettlement&&(!operation||operation==='caixa')&&on('orders')&&has('VIEW_BILL')&&has('REGISTER_PAYMENT')&&<StaffBasicSettlement key="settlement" csrfToken={csrf} onPendingChange={setBasicPending} canAdjust={has('APPLY_REFUND')} canGeneralAdjust={has('APPLY_DISCOUNT')}/>,
     (!operation||operation==='impressao')&&on('manualPrint')&&(has('PRINT_ORDER')||has('REPRINT_ORDER'))&&<StaffPrint key="print" csrfToken={csrf} canPrint={has('PRINT_ORDER')} canReprint={has('REPRINT_ORDER')}/>
    ].filter(Boolean);
    const clube=[(!operation||operation==='clube'||operation==='caixa'&&!on('billing'))&&clubOn&&!cashWorkspace&&<StaffClub key="club" csrfToken={csrf}/>].filter(Boolean);
    const gerencia=(!operation||operation==='gerencia')?[
     principal.role==='MANAGER'&&<VerticeStaffEditor key="team" mode={{kind:'manager',csrfToken:csrf,selfId:principal.staffId}}/>,
     on('orders')&&has('MANAGE_STAFF')&&<StaffPermissions key="permissions" csrfToken={csrf} onChanged={()=>{void api<Principal>(staffBase+'/me').then(setPrincipal).catch(()=>{});}}/>,
     on('orders')&&has('CONFIGURE_OPERATION')&&<StaffSeats key="seats" csrfToken={csrf}/>,
     on('orders')&&has('CONFIGURE_OPERATION')&&<StaffOrderSettings key="order-settings"/>,
     on('kds')&&has('CONFIGURE_OPERATION')&&<StaffKitchenSettings key="kitchen-settings" csrfToken={csrf}/>,
     on('manualPrint')&&has('CONFIGURE_OPERATION')&&<StaffPrintSettings key="print-settings" csrfToken={csrf}/>
    ].filter(Boolean):[];
    if(!areaAllowed)return <main className="staff-main"><section className="panel staff-empty" role="status"><h2>Acesso não disponível para este funcionário</h2><p>Encerre o turno para selecionar um funcionário autorizado ou solicite à gerência a revisão das permissões.</p></section></main>;
    const tabs=([['atender',waiterWorkspace?'Mesas e chamados':cashWorkspace?'Recebimentos':'Atender',atender],['indicadores','Indicadores',cashWorkspace?[<CashIndicators key="cash-indicators"/>]:[]],['balcao','Balcão',cashWorkspace&&on('orders')&&has('REGISTER_PAYMENT')?[<StaffCounter key="counter" csrfToken={csrf} canConfigure={has('CONFIGURE_OPERATION')} active={staffTab==='balcao'} onPendingChange={setCounterPending} onReceive={id=>{setRequestedCheck({id});setStaffTab('atender');window.scrollTo({top:0});}}/>]:[]],['turno','Turno',(!operation||operation==='caixa')&&on('orders')&&has('VIEW_BILL')&&has('REGISTER_PAYMENT')?[<StaffCashShift key="shift" csrfToken={csrf} canConfigure={has('CONFIGURE_OPERATION')} active={staffTab==='turno'} onPendingChange={setShiftPending}/>]:[]],['historico','Histórico',(!operation||operation==='caixa')&&on('orders')&&has('VIEW_BILL')&&has('REGISTER_PAYMENT')?[<StaffSalesHistory key="history"/>]:[]],['semconsumo','Sem consumo',separateSettlement&&on('orders')&&has('REGISTER_PAYMENT')?[<StaffBasicSettlement key="settlement" csrfToken={csrf} onPendingChange={setBasicPending} canAdjust={has('APPLY_REFUND')} canGeneralAdjust={has('APPLY_DISCOUNT')} alwaysShow/>]:[]],['lancamentos','Comandas',waiterWorkspace?launchItems:[]],['clube','Clube',clube],['gerencia','Gerência',gerencia]] as const).filter(t=>t[2].length>0);
    const active=tabs.some(t=>t[0]===staffTab)?staffTab:(tabs[0]?.[0]??'atender');
    return <>{operation==='caixa'&&<CashierNavigation tabs={tabs.map(([id,label])=>({id,label}))} active={active} collapsed={cashierCollapsed} onToggle={()=>setCashierCollapsed(v=>!v)} onClose={closeCashierMenu} onSelect={id=>{const t=tabs.find(x=>x[0]===id);if(t){setStaffTab(t[0]);if(window.matchMedia('(max-width: 899px)').matches)closeCashierMenu();window.scrollTo({top:0});}}}/>}
    <main className="staff-main">
     {error&&<p className="notice error" role="alert">{error}</p>}
     {tabs.length>1&&operation!=='caixa'&&<div className={'staff-tabs'+(waiterWorkspace?' staff-tabs-waiter':'')} role="tablist" aria-label="Áreas do turno">
      {tabs.map(([id,label])=><button type="button" role="tab" key={id} id={'staff-tab-'+id} aria-controls={'staff-panel-'+id} aria-selected={active===id} className={active===id?'active':''} onClick={()=>{setStaffTab(id);window.scrollTo({top:0});}}>{label}</button>)}
     </div>}
     {tabs.map(([id,,items])=><div key={id} id={'staff-panel-'+id} role={tabs.length>1||operation==='caixa'?'tabpanel':undefined} aria-labelledby={tabs.length>1||operation==='caixa'?'staff-tab-'+id:undefined} className="staff-content" hidden={active!==id}>{items}</div>)}
     {nothingToShow&&<div className="staff-content"><section className="panel staff-empty" role="status"><h2>Turno iniciado</h2><p>Nenhuma tarefa para o seu perfil no momento.</p></section></div>}
    </main></>;
   })()}
  </div>:<div className="staff-auth"><main className="staff-auth-card">{brand}<p className="eyebrow">ORQUESTRA RESTAURANTE · {operation?OPERATION_LABELS[operation]:'EQUIPE'}</p>
   {error&&<p className="notice error" role="alert">{error}</p>}
   {screen==='loading'&&<p role="status">Verificando acesso…</p>}
   {screen==='pair'&&<><h1>Autorizar aparelho</h1><p>Solicite um código temporário à gerência.</p><form onSubmit={e=>{e.preventDefault();void run(async()=>{try{await post('/vertice/devices/pair',{restaurantSlug:slug,code});setSlug('');}finally{setCode('');}await resolve();});}}><label>Identificador do restaurante<input required value={slug} onChange={e=>setSlug(e.target.value)} autoComplete="off"/></label><label>Código de pareamento<input required value={code} onChange={e=>setCode(e.target.value)} autoComplete="off"/></label><button className="btn" disabled={busy}>Autorizar aparelho</button></form></>}
   {screen==='login'&&<><h1>{operation?'Acessar '+OPERATION_LABELS[operation]:'Iniciar turno'}</h1><form onSubmit={e=>{e.preventDefault();void run(async()=>{try{await post(staffBase+'/login',{staffId,pin,...(operation?{area:operation,restaurantSlug:operationSlug}:{})});}finally{setPin('');}await resolve();});}}><div className="staff-login-names" role="group" aria-label="Funcionário"><span className="staff-login-step">1. Toque no seu nome</span>{roster.map(m=><button type="button" key={m.id} className={staffId===m.id?'is-on':''} aria-pressed={staffId===m.id} onClick={()=>{setStaffId(m.id);setPin('');}}><strong>{m.displayName}</strong><small>{roles[m.role]}</small></button>)}{roster.length===0&&<p>{operation?'Nenhum funcionário autorizado para esta ferramenta. Peça à gerência para conferir os cadastros e permissões.':'Nenhum funcionário ativo. Peça à gerência para cadastrar.'}</p>}</div>
    <><label className="staff-login-step">2. Digite seu PIN<input {...pinProps} aria-label="PIN" value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,'').slice(0,8))}/></label>
    <div className="staff-keypad" aria-hidden="true">{['1','2','3','4','5','6','7','8','9'].map(d=><button type="button" tabIndex={-1} key={d} onClick={()=>setPin(v=>(v+d).slice(0,8))}>{d}</button>)}<button type="button" tabIndex={-1} onClick={()=>setPin('')}>Limpar</button><button type="button" tabIndex={-1} onClick={()=>setPin(v=>(v+'0').slice(0,8))}>0</button><button type="button" tabIndex={-1} onClick={()=>setPin(v=>v.slice(0,-1))}>Apagar</button></div></>
    <button className="btn" disabled={busy||!staffId||pin.length<6}>Entrar</button></form><button className="btn secondary" disabled={busy} onClick={()=>void run(resolve)}>Atualizar equipe</button></>}
   {(screen==='error'||screen==='unavailable')&&<><h1>Acesso indisponível</h1>{wrongRestaurant&&<button type="button" className="btn" onClick={()=>{setSlug(operationSlug);setScreen('pair');setError('');}}>Autorizar para este restaurante</button>}<button className="btn secondary" disabled={busy} onClick={()=>void run(resolve)}>Tentar novamente</button></>}
   <div className="staff-auth-footer">{themeToggle}{operation&&<a href="/restaurante">Voltar ao painel do restaurante</a>}</div>
  </main></div>}
 </div>;
}
