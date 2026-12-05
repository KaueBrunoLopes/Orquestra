import {useEffect,useRef,useState,type FormEvent} from 'react';
import {StaffFinance} from './StaffFinance';
import {StaffBasicSettlement} from './StaffBasicSettlement';
import {StaffPrint,StaffPrintSettings} from './StaffPrint';
import {StaffKitchen,StaffKitchenSettings} from './StaffKitchen';
import {StaffTransfers} from './StaffTransfers';
import {StaffPermissions,StaffSeats} from './StaffOperationControls';
import {StaffOrderActions} from './StaffOrderActions';
import {StaffOrders,StaffOrderSettings} from './StaffOrders';
import {StaffFloor} from './StaffFloor';
import './staffBlueGray.css';
import './restaurantSetup.css';
import {StaffSetupGuide} from './StaffSetupGuide';
import {api,post,ApiError,humanError} from '../shared/api';

type Role='WAITER'|'KITCHEN'|'CASHIER'|'MANAGER';
const roles:Record<Role,string>={WAITER:'Garçom',KITCHEN:'Cozinha',CASHIER:'Caixa',MANAGER:'Gerência'};
type Member={id:string;displayName:string;role:Role;status:'ACTIVE'|'DISABLED';revision:number;locked:boolean};
type Device={id:string;label:string;status:'AUTHORIZED'|'REVOKED'};
type Roster=Pick<Member,'id'|'displayName'|'role'>[];
type StaffList={staff:Member[];devices:Device[];csrfToken:string;managerRequired:boolean;canManage:boolean;staffCsrfToken?:string};
type Pairing={code:string;restaurantSlug:string;expiresAt:string};
type Modules={menu:boolean;orders:boolean;kds:boolean;billing:boolean;manualPrint:boolean};
type Principal={staffId:string;displayName:string;role:Role;expiresAt:string;managerMfaVerified:boolean;csrfToken:string;permissions?:string[];modules?:Modules};
const base='/restaurant/vertice/staff';
const staffBase='/vertice/staff';
function message(e:unknown){
 if(e instanceof ApiError){
  const map:Record<string,string>={STAFF_MANAGER_MFA_REQUIRED:'Entre como gerente em /equipe e verifique o segundo fator neste aparelho; depois atualize a lista.',STAFF_MANAGER_SELF_LOCKOUT:'Não é possível desativar a própria gerência nem revogar o aparelho deste turno. Utilize outro gerente ou aparelho autorizado.',STAFF_WRITE_CONFLICT:'A autorização ou o cadastro mudou. Atualize a lista.',STAFF_MFA_NOT_CONFIGURED:'MFA ainda não configurado no servidor.',STAFF_MFA_INVALID:'Código inválido ou já utilizado.',STAFF_MFA_ENROLLMENT_DENIED:'Entre no portal do mesmo restaurante antes de cadastrar o autenticador.',STAFF_MFA_ENROLLMENT_REQUIRED:'Cadastre o autenticador novamente.',CSRF_FAILED:'Sessão alterada. Atualize a lista ou entre novamente.',STAFF_PIN_LOCKED:'PIN temporariamente bloqueado. Procure a gerência.',STAFF_REVISION_CONFLICT:'O cadastro mudou. Atualize a lista e tente novamente.',STAFF_AUTH_NOT_CONFIGURED:'Autenticação da equipe ainda não configurada.',PAIRING_INVALID:'Código inválido ou expirado.',VERTICE_STAFF_NOT_AVAILABLE:'Módulo de equipe indisponível.',STAFF_DEVICE_REVOKED:'Aparelho revogado. Solicite novo pareamento.'};
  return map[e.code]||humanError(e);
 }
 return humanError(e);
}
const pinProps={type:'password',inputMode:'numeric' as const,autoComplete:'off',pattern:'[0-9]{6,8}',minLength:6,maxLength:8,required:true};

export function VerticeStaffEditor(){
 const [data,setData]=useState<StaffList|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [displayName,setName]=useState(''),[role,setRole]=useState<Role>('WAITER'),[pin,setPin]=useState('');
 const [label,setLabel]=useState(''),[pairing,setPairing]=useState<Pairing|null>(null);
 const [edit,setEdit]=useState<Member|null>(null),[reset,setReset]=useState<Member|null>(null),[newPin,setNewPin]=useState('');
 const pending=useRef(false);
 async function load(){setData(await api<StaffList>(base));}
 function mutate<T=unknown>(path:string,body:unknown,method='POST'){
  if(!data?.csrfToken||!data.canManage||data.managerRequired&&!data.staffCsrfToken)throw new Error('Gestão indisponível: verifique a sessão da gerência.');
  return api<T>(path,{method,headers:{'content-type':'application/json','X-CSRF-Token':data.csrfToken,...(data.staffCsrfToken?{'X-Staff-CSRF-Token':data.staffCsrfToken}:{})},body:JSON.stringify(body)});
 }
 useEffect(()=>{let active=true;void api<StaffList>(base).then(v=>{if(active)setData(v);}).catch(e=>{if(active)setError(message(e));});return()=>{active=false;};},[]);
 useEffect(()=>{if(!pairing)return;const timer=window.setTimeout(()=>setPairing(null),Math.max(0,Date.parse(pairing.expiresAt)-Date.now()));return()=>window.clearTimeout(timer);},[pairing]);
 async function run(action:()=>Promise<unknown>){
  if(pending.current)return;pending.current=true;setBusy(true);setError('');
  try{await action();}catch(e){setError(message(e));}finally{pending.current=false;setBusy(false);}
 }
 function create(e:FormEvent){e.preventDefault();void run(async()=>{try{await mutate(base,{displayName,role,pin});setName('');}finally{setPin('');}await load();});}
 return <div className="vertice-staff-editor">
  <section className="panel"><h2>Equipe e aparelhos</h2><p>Gerencie acessos individuais. A gerência precisa verificar o segundo fator para ações protegidas.</p>
   {error&&<p className="notice error" role="alert">{error}</p>}
   <div className="inline-controls"><button className="btn secondary small" disabled={busy} onClick={()=>void run(load)}>Atualizar lista</button>
   <a className="btn secondary small" href="/equipe" target="_blank" rel="noopener">Abrir /equipe neste aparelho</a></div>
   {!data&&<p role="status">Carregue os dados da equipe para administrar acessos.</p>}
   {data?.managerRequired&&!data.canManage&&<p className="notice warning" role="status">Gestão bloqueada. Abra o acesso da equipe neste aparelho, entre como gerente, verifique o MFA e retorne para atualizar a lista.</p>}
  </section>
  {data&&<StaffSetupGuide data={data} busy={busy} onRefresh={()=>void run(load)}/>}
  {data?.canManage&&<>
<section className="panel" id="vertice-staff-new"><h2>Novo funcionário</h2>
    <form onSubmit={create}><fieldset disabled={busy}>
     <label>Nome de exibição<input value={displayName} onChange={e=>setName(e.target.value)} required minLength={2} maxLength={80}/></label>
     <label>Perfil<select value={role} onChange={e=>setRole(e.target.value as Role)}>{Object.entries(roles).map(([key,value])=><option key={key} value={key}>{value}</option>)}</select></label>
     <label>PIN inicial<input {...pinProps} value={pin} onChange={e=>setPin(e.target.value)}/></label>
     <button className="btn" type="submit">Cadastrar funcionário</button>
    </fieldset></form>
   </section>
   <section className="panel"><h2>Funcionários</h2>
    {data.staff.length===0&&<p>Nenhum funcionário cadastrado.</p>}
    {data.staff.map(m=><article key={m.id} className="vertice-staff-row"><strong>{m.displayName}</strong><p>{roles[m.role]} · {m.status==='ACTIVE'?'Ativo':'Desativado'}{m.locked?' · PIN bloqueado':''}</p>
     <div className="inline-controls">
      <button className="btn secondary small" disabled={busy} onClick={()=>{setEdit({...m});setReset(null);setNewPin('');}}>Editar</button>
      <button className="btn secondary small" disabled={busy} onClick={()=>{setReset(m);setEdit(null);setNewPin('');}}>Redefinir PIN</button>
      <button className="btn secondary small" disabled={busy} onClick={()=>{const status=m.status==='ACTIVE'?'DISABLED':'ACTIVE';if(!window.confirm(status==='DISABLED'?'Desativar funcionário e encerrar seus turnos?':'Reativar funcionário?'))return;void run(async()=>{await mutate(base+'/'+m.id,{revision:m.revision,status},'PATCH');setEdit(null);setReset(null);setNewPin('');await load();});}}>{m.status==='ACTIVE'?'Desativar':'Reativar'}</button>
     </div></article>)}
    {edit&&<form onSubmit={e=>{e.preventDefault();void run(async()=>{await mutate(base+'/'+edit.id,{revision:edit.revision,displayName:edit.displayName,role:edit.role},'PATCH');setEdit(null);await load();});}}><fieldset disabled={busy}>
     <legend>Editar {edit.displayName}</legend><label>Nome<input required minLength={2} maxLength={80} value={edit.displayName} onChange={e=>setEdit({...edit,displayName:e.target.value})}/></label>
     <label>Perfil<select value={edit.role} onChange={e=>setEdit({...edit,role:e.target.value as Role})}>{Object.entries(roles).map(([key,value])=><option key={key} value={key}>{value}</option>)}</select></label>
     <button className="btn" type="submit">Salvar</button> <button className="btn secondary" type="button" onClick={()=>setEdit(null)}>Cancelar</button>
    </fieldset></form>}
    {reset&&<form onSubmit={e=>{e.preventDefault();if(!window.confirm('Redefinir PIN e encerrar os turnos anteriores?'))return;void run(async()=>{try{await mutate(base+'/'+reset.id+'/pin',{pin:newPin,revision:reset.revision});setReset(null);}finally{setNewPin('');}await load();});}}><fieldset disabled={busy}>
     <legend>Redefinir PIN de {reset.displayName}</legend><label>Novo PIN<input {...pinProps} value={newPin} onChange={e=>setNewPin(e.target.value)}/></label>
     <button className="btn" type="submit">Redefinir</button> <button className="btn secondary" type="button" onClick={()=>{setReset(null);setNewPin('');}}>Cancelar</button>
    </fieldset></form>}
   </section>
   <section className="panel" id="vertice-staff-pair"><h2>Parear aparelho</h2><p>Gera um código de uso único para autorizar um celular, tablet ou computador da equipe no /equipe.</p><form onSubmit={e=>{e.preventDefault();void run(async()=>{setPairing(null);setPairing(await mutate<Pairing>('/restaurant/vertice/devices/pairings',{label}));setLabel('');});}}><fieldset disabled={busy}><label>Nome do aparelho<input required minLength={2} maxLength={80} value={label} onChange={e=>setLabel(e.target.value)}/></label><button className="btn">Gerar código temporário</button></fieldset></form>
    {pairing&&<div className="notice" role="status"><p>No aparelho autorizado, abra /equipe e informe:</p><p>Restaurante: <strong>{pairing.restaurantSlug}</strong></p><p>Código: <strong>{pairing.code}</strong></p><p>Válido até {new Date(pairing.expiresAt).toLocaleTimeString('pt-BR')}. Uso único.</p><button className="btn secondary small" onClick={()=>setPairing(null)}>Ocultar código</button></div>}
   </section>
   <section className="panel"><h2>Aparelhos pareados</h2>
    {!data.devices.length&&<p>Nenhum aparelho pareado.</p>}
    {data.devices.map(d=><article key={d.id} className="vertice-staff-row"><strong>{d.label}</strong><p>{d.status==='AUTHORIZED'?'Autorizado':'Revogado'}</p>{d.status==='AUTHORIZED'&&<button className="btn secondary small" disabled={busy} onClick={()=>{if(window.confirm('Revogar aparelho e encerrar suas sessões?'))void run(async()=>{await mutate('/restaurant/vertice/devices/'+d.id+'/revoke',{});await load();});}}>Revogar aparelho</button>}</article>)}
   </section>
  </>}
 </div>;
}

type MfaStatus={enrolled:boolean;verified:boolean;configured:boolean};
type MfaEnrollment={secret:string;expiresAt:string};
function ManagerMfaRotation({principal,onVerified}:{principal:Principal;onVerified:()=>Promise<void>}){
 const [open,setOpen]=useState(false),[method,setMethod]=useState<'TOTP'|'RECOVERY'>('RECOVERY'),[value,setValue]=useState(''),[candidate,setCandidate]=useState<(MfaEnrollment&{rotationId:string})|null>(null),[codes,setCodes]=useState<string[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const lock=useRef(false);
 useEffect(()=>{if(!candidate)return;const timer=window.setTimeout(()=>{setCandidate(null);setValue('');setError('Cadastro temporário expirado. O fator antigo permanece ativo.');},Math.max(0,Date.parse(candidate.expiresAt)-Date.now()));return()=>window.clearTimeout(timer);},[candidate]);
 async function send(){
  if(lock.current||!navigator.onLine)return;lock.current=true;setBusy(true);setError('');
  try{
   const headers={'X-CSRF-Token':principal.csrfToken};
   if(!candidate)setCandidate(await post<MfaEnrollment&{rotationId:string}>(staffBase+'/mfa/rotate-start',{method,code:value},headers));
   else{const result=await post<{verified:boolean;recoveryCodes:string[]}>(staffBase+'/mfa/rotate-confirm',{rotationId:candidate.rotationId,code:value},headers);setCodes(result.recoveryCodes);setCandidate(null);await onVerified();}
  }catch(e){setError(message(e));}
  finally{setValue('');setBusy(false);lock.current=false;}
 }
 if(codes.length)return <section aria-label="Novos códigos de recuperação"><p>Autenticador atualizado. Os códigos antigos e demais turnos foram invalidados. Guarde os novos códigos em local seguro.</p><ul>{codes.map(c=><li key={c}><code>{c}</code></li>)}</ul><button type="button" className="btn" onClick={()=>{setCodes([]);setOpen(false);}}>Já guardei os novos códigos</button></section>;
 return <section aria-label="Substituir autenticador">
 {!open?<button className="btn secondary" type="button" onClick={()=>setOpen(true)}>Substituir autenticador</button>:<>
 <h3>Substituir autenticador</h3><p>Use um código válido do autenticador atual ou um código de recuperação ainda não utilizado. O fator atual só será substituído após confirmar o novo.</p>
 {error&&<p role="alert">{error}</p>}
 {candidate?<><p>Cadastre esta nova chave no aplicativo autenticador:</p><code style={{overflowWrap:'anywhere'}}>{candidate.secret}</code><p>Expira às {new Date(candidate.expiresAt).toLocaleTimeString('pt-BR')}.</p></>:<label>Prova do fator atual<select value={method} disabled={busy} onChange={e=>{setMethod(e.target.value as 'TOTP'|'RECOVERY');setValue('');}}><option value="RECOVERY">Código de recuperação não usado</option><option value="TOTP">Código do autenticador atual</option></select></label>}
 <form onSubmit={e=>{e.preventDefault();void send();}}><label>{candidate?'Código do novo autenticador':'Código do fator atual'}<input type="password" required autoComplete="off" maxLength={candidate||method==='TOTP'?6:40} inputMode={candidate||method==='TOTP'?'numeric':'text'} value={value} onChange={e=>setValue(e.target.value)}/></label>
 <button className="btn" disabled={busy}>{candidate?'Confirmar novo autenticador':'Gerar chave temporária'}</button></form>
 <button type="button" className="btn secondary" disabled={busy} onClick={()=>{setOpen(false);setCandidate(null);setValue('');setError('');}}>Cancelar substituição</button>
 </>}
 </section>;
}
function ManagerMfa({principal,onVerified}:{principal:Principal;onVerified:()=>Promise<void>}){
 const [status,setStatus]=useState<MfaStatus|null>(null),[enrollment,setEnrollment]=useState<MfaEnrollment|null>(null),[value,setValue]=useState(''),[recovery,setRecovery]=useState(false),[codes,setCodes]=useState<string[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const lock=useRef(false);
 const path=staffBase+'/mfa/';
 async function load(){setStatus(await api<MfaStatus>(path+'status'));}
 useEffect(()=>{let active=true;void api<MfaStatus>(path+'status').then(s=>{if(active)setStatus(s);}).catch(e=>{if(active)setError(message(e));});return()=>{active=false;};},[]);
 useEffect(()=>{if(!enrollment)return;const timer=window.setTimeout(()=>{setEnrollment(null);setValue('');},Math.max(0,Date.parse(enrollment.expiresAt)-Date.now()));return()=>window.clearTimeout(timer);},[enrollment]);
 async function run(fn:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await fn();}catch(e){setError(message(e));}finally{lock.current=false;setBusy(false);}}
 function send<T,>(action:string,body:unknown){return post<T>(path+action,body,{'content-type':'application/json','X-CSRF-Token':principal.csrfToken});}
 return <section><h2>Autenticação reforçada</h2>{error&&<p className="notice error" role="alert">{error}</p>}
  {codes.length>0?<div><p>Guarde estes códigos em local seguro. Cada código pode ser usado uma vez. Não compartilhe.</p><ul>{codes.map(c=><li key={c}><code>{c}</code></li>)}</ul><button className="btn" onClick={()=>{setCodes([]);void run(onVerified);}}>Já guardei os códigos</button></div>:principal.managerMfaVerified?<p>Segundo fator verificado neste turno.</p>:<>
   {!status?<button className="btn secondary" disabled={busy} onClick={()=>void run(load)}>Verificar MFA</button>:!status.configured?<p>MFA indisponível. Ações protegidas permanecem bloqueadas.</p>:<>
    {!status.enrolled&&!enrollment&&<><p>Para cadastrar, entre também no portal deste restaurante neste aparelho. Adicione a chave ao aplicativo autenticador.</p><button className="btn secondary" disabled={busy} onClick={()=>void run(async()=>{setEnrollment(await send<MfaEnrollment>('enroll',{}));setRecovery(false);})}>Cadastrar autenticador</button></>}
    {enrollment&&<div><p>Chave temporária para cadastro manual (TOTP, 6 dígitos, 30 segundos):</p><code style={{overflowWrap:'anywhere'}}>{enrollment.secret}</code><p>Válida até {new Date(enrollment.expiresAt).toLocaleTimeString('pt-BR')}.</p></div>}
    {(status.enrolled||enrollment)&&<form onSubmit={e=>{e.preventDefault();void run(async()=>{try{const result=await send<{verified:boolean;recoveryCodes?:string[]}>(recovery?'recover':'verify',{code:value});setEnrollment(null);if(result.recoveryCodes?.length)setCodes(result.recoveryCodes);else await onVerified();}finally{setValue('');}});}}><label>{recovery?'Código de recuperação':'Código do autenticador'}<input type="password" inputMode={recovery?'text':'numeric'} autoComplete="off" required maxLength={recovery?40:6} pattern={recovery?undefined:'[0-9]{6}'} value={value} onChange={e=>setValue(e.target.value)}/></label><button className="btn" disabled={busy}>Verificar segundo fator</button>{status.enrolled&&<button className="btn secondary" type="button" disabled={busy} onClick={()=>{setRecovery(v=>!v);setValue('');}}>{recovery?'Usar autenticador':'Usar código de recuperação'}</button>}</form>}
   </>}
  </>}
  {status?.enrolled&&status.configured&&!codes.length&&<ManagerMfaRotation principal={principal} onVerified={onVerified}/>}
 </section>;
}
/** Explica, em vez de uma tela vazia, quais ferramentas do perfil dependem de módulos ainda desligados. */
const moduleNeeds:{key:keyof Modules;label:string;what:string;perms:string[]}[]=[
 {key:'orders',label:'Pedidos e comandas',what:'lançar pedidos por mesa, aprovar pedidos do NFC, cancelar preparo e consultar a conta',perms:['CREATE_ORDER','APPROVE_NFC','CANCEL_PREPARATION','TRANSFER_ITEMS','VIEW_BILL']},
 {key:'kds',label:'Cozinha digital (KDS)',what:'fila de produção e itens prontos para o salão',perms:['VIEW_KDS','UPDATE_KDS','VIEW_TABLES']},
 {key:'billing',label:'Caixa avançado',what:'pagamentos parciais, rateio, desconto e estorno',perms:['REGISTER_PAYMENT','APPLY_DISCOUNT','APPLY_REFUND']},
 {key:'manualPrint',label:'Impressão manual',what:'impressão e reimpressão de pedidos por setor',perms:['PRINT_ORDER','REPRINT_ORDER']}
];
function ModuleNotice({principal}:{principal:Principal}){
 const modules=principal.modules,perms=principal.permissions??[];
 if(!modules)return null;
 const off=moduleNeeds.filter(m=>!modules[m.key]&&m.perms.some(x=>perms.includes(x)));
 if(!off.length)return null;
 return <section className="staff-module-notice" aria-labelledby="staff-module-notice-title"><h2 id="staff-module-notice-title">Ferramentas ainda desligadas neste restaurante</h2>
  <ul>{off.map(m=><li key={m.key}><strong>{m.label}</strong>: {m.what}.</li>)}</ul>
  <p>A ativação é feita pela TOORU em Admin → Configurações → Recursos contratados — Vértice. Depois de ativadas, atualize esta página para vê-las aqui.</p>
 </section>;
}
function preferredTheme():'light'|'dark'{
 // Sem armazenamento local: aparelho compartilhado não guarda preferências do turno.
 try{return window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}catch{return 'light';}
}
type Screen='loading'|'pair'|'login'|'session'|'unavailable'|'error';
export function VerticeStaffAccess(){
 const [orderPending,setOrderPending]=useState(false),[financePending,setFinancePending]=useState(false),[basicPending,setBasicPending]=useState(false);
 const [screen,setScreen]=useState<Screen>('loading'),[roster,setRoster]=useState<Roster>([]),[principal,setPrincipal]=useState<Principal|null>(null);
 const [slug,setSlug]=useState(''),[code,setCode]=useState(''),[staffId,setStaffId]=useState(''),[pin,setPin]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [theme,setTheme]=useState<'light'|'dark'>(preferredTheme);
 const pending=useRef(false);
 async function resolve(){
  setPrincipal(null);setPin('');setStaffId('');setRoster([]);setScreen('loading');
  try{setPrincipal(await api<Principal>(staffBase+'/me'));setScreen('session');return;}catch(e){if(!(e instanceof ApiError)||e.status!==401){setScreen(e instanceof ApiError&&e.status===404?'unavailable':'error');throw e;}}
  try{setRoster((await api<{staff:Roster}>(staffBase+'/roster')).staff);setScreen('login');}catch(e){if(e instanceof ApiError&&e.status===401){setScreen('pair');return;}setScreen(e instanceof ApiError&&e.status===404?'unavailable':'error');throw e;}
 }
 async function run(fn:()=>Promise<unknown>){if(pending.current)return;pending.current=true;setBusy(true);setError('');try{await fn();}catch(e){setError(message(e));}finally{setBusy(false);pending.current=false;}}
 useEffect(()=>{void run(resolve);},[]);
 useEffect(()=>{if(screen!=='session'||!principal)return;const t=window.setTimeout(()=>void run(resolve),Math.max(0,Date.parse(principal.expiresAt)-Date.now()));return()=>window.clearTimeout(t);},[screen,principal]);
 const has=(x:string)=>!!principal?.permissions?.includes(x);
 const brand=<div className="staff-brand"><img src="/tooru-mark.svg" alt=""/> <span>TOORU</span></div>;
 const themeToggle=<button type="button" className="btn secondary small staff-theme-toggle" aria-pressed={theme==='dark'} onClick={()=>setTheme(t=>t==='dark'?'light':'dark')}>{theme==='dark'?'Modo claro':'Modo escuro'}</button>;
 return <div className="staff-app" data-staff-design="blue-gray" data-staff-theme={theme}>
  {screen==='session'&&principal?<div className="staff-shell">
   <header className="staff-topbar">
    {brand}
    <div className="staff-identity"><p className="eyebrow">VÉRTICE · EQUIPE</p><h1>Olá, {principal.displayName}</h1><p>{roles[principal.role]} · Sessão individual ativa</p></div>
    <div className="staff-actions">{themeToggle}<button className="btn" disabled={busy} onClick={()=>void run(async()=>{if((orderPending||financePending||basicPending)&&!window.confirm('Há uma operação não confirmada. Consulte a equipe antes de repetir. Encerrar mesmo assim?'))return;await post(staffBase+'/logout',{},{'content-type':'application/json','X-CSRF-Token':principal.csrfToken});await resolve();})}>Encerrar turno</button></div>
   </header>
   <main className="staff-content">
    {error&&<p className="notice error" role="alert">{error}</p>}
    <ModuleNotice principal={principal}/>
    {principal.role==='MANAGER'&&<ManagerMfa principal={principal} onVerified={async()=>setPrincipal(await api<Principal>(staffBase+'/me'))}/>}
    {has('VIEW_TABLES')&&<StaffFloor csrfToken={principal.csrfToken}/>}
    {(has('APPROVE_NFC')||has('CANCEL_PREPARATION'))&&<StaffOrderActions csrfToken={principal.csrfToken}/>}
    {has('CREATE_ORDER')&&<StaffOrders onPendingChange={setOrderPending}/>}
    {(has('VIEW_KDS')||has('VIEW_TABLES'))&&<StaffKitchen csrfToken={principal.csrfToken} viewKds={has('VIEW_KDS')} viewSalon={has('VIEW_TABLES')} updateKds={has('UPDATE_KDS')}/>}
    {has('TRANSFER_ITEMS')&&<StaffTransfers csrfToken={principal.csrfToken}/>}
    {has('VIEW_BILL')&&<StaffFinance csrfToken={principal.csrfToken} permissions={principal.permissions??[]} managerVerified={principal.role==='MANAGER'&&principal.managerMfaVerified} onPendingChange={setFinancePending}/>}
    {has('VIEW_BILL')&&has('REGISTER_PAYMENT')&&<StaffBasicSettlement csrfToken={principal.csrfToken} onPendingChange={setBasicPending} canAdjust={has('APPLY_REFUND')}/>}
    {(has('PRINT_ORDER')||has('REPRINT_ORDER'))&&<StaffPrint csrfToken={principal.csrfToken} canPrint={has('PRINT_ORDER')} canReprint={has('REPRINT_ORDER')}/>}
    {has('MANAGE_STAFF')&&<StaffPermissions csrfToken={principal.csrfToken} onChanged={()=>{void api<Principal>(staffBase+'/me').then(setPrincipal).catch(()=>{});}}/>}
    {has('CONFIGURE_OPERATION')&&<><StaffSeats csrfToken={principal.csrfToken}/><StaffOrderSettings/><StaffKitchenSettings csrfToken={principal.csrfToken}/><StaffPrintSettings csrfToken={principal.csrfToken}/></>}
   </main>
  </div>:<div className="staff-auth"><main className="staff-auth-card">{brand}<p className="eyebrow">VÉRTICE · EQUIPE</p>
   {error&&<p className="notice error" role="alert">{error}</p>}
   {screen==='loading'&&<p role="status">Verificando acesso…</p>}
   {screen==='pair'&&<><h1>Autorizar aparelho</h1><p>Solicite um código temporário à gerência.</p><form onSubmit={e=>{e.preventDefault();void run(async()=>{try{await post('/vertice/devices/pair',{restaurantSlug:slug,code});setSlug('');}finally{setCode('');}await resolve();});}}><label>Identificador do restaurante<input required value={slug} onChange={e=>setSlug(e.target.value)} autoComplete="off"/></label><label>Código de pareamento<input required value={code} onChange={e=>setCode(e.target.value)} autoComplete="off"/></label><button className="btn" disabled={busy}>Autorizar aparelho</button></form></>}
   {screen==='login'&&<><h1>Iniciar turno</h1><form onSubmit={e=>{e.preventDefault();void run(async()=>{try{await post(staffBase+'/login',{staffId,pin});}finally{setPin('');}await resolve();});}}><label>Funcionário<select required value={staffId} onChange={e=>{setStaffId(e.target.value);setPin('');}}><option value="">Selecione seu nome</option>{roster.map(m=><option key={m.id} value={m.id}>{m.displayName} · {roles[m.role]}</option>)}</select></label><label>PIN<input {...pinProps} value={pin} onChange={e=>setPin(e.target.value)}/></label><button className="btn" disabled={busy||!staffId}>Entrar</button></form><button className="btn secondary" disabled={busy} onClick={()=>void run(resolve)}>Atualizar equipe</button></>}
   {(screen==='error'||screen==='unavailable')&&<><h1>Acesso indisponível</h1><button className="btn secondary" disabled={busy} onClick={()=>void run(resolve)}>Tentar novamente</button></>}
   <div className="staff-auth-footer">{themeToggle}</div>
  </main></div>}
 </div>;
}
