import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {BookOpen,ShieldCheck,LogOut,House,Store,UserRound,PlusCircle,Building2,Nfc,LockKeyhole,Copy,ShieldAlert,RotateCcw,CheckCircle2,BellRing,Receipt,UtensilsCrossed,Eye,ArrowLeft,Sun,Moon,BarChart3,Settings,ChevronDown,ChevronRight,Trash2} from 'lucide-react';
import {api,post,patch,humanError,ApiError} from '../shared/api';
import {AdminOverview,type AdminOverviewData} from './AdminOverview';
import {AdminSystemStatus} from './AdminSystemStatus';
import {AdminCapacityUsage} from './AdminCapacityUsage';
import {AdminRestaurantCatalog,type CatalogResult,type CatalogRestaurant} from './AdminRestaurantCatalog';
import {AdminRecentActivity,AdminSupportTools,type AdminAuditEvent} from './AdminSupportPanel';
import {AdminVerticeModules} from './AdminVerticeModules';
import {AdminVerticeManager} from './AdminVerticeManager';
import {AdminSetupGuide} from './AdminSetupGuide';
import {AdminRestaurantTabs,type RestaurantTab} from './AdminRestaurantTabs';
import {AdminRestaurantAudit} from './AdminRestaurantAudit';
import {AdminTooruContactEditor} from './AdminTooruContactEditor';
import {AdminThemeSuggestions} from './AdminThemeSuggestions';
import {ClientThemeDecor,themeRootProps,useThemeFont} from '../cliente/ClientThemeDecor';
import {ClientCover} from '../cliente/ClientCover';
import {publicMenuSelection,type PublicMenuMode} from '../../../../services/api/src/publicMenuMode';
import type {ClientTheme} from '../../../../services/api/src/clientTheme';
import {lowContrastOnWhite} from '../shared/colorContrast';
import './adminDark.css';
import './adminSections.css';
import '../shared/blueGray.css';
import './adminBlueGray.css';
import '../cliente/clienteBlueGray.css';
import '../cliente/clientGlass.css';
import {askConfirm} from '../shared/confirmDialog';

type AdminColorMode='light'|'dark';
type AdminSection='home'|'analytics'|'settings';
const ADMIN_THEME_KEY='orquestra.admin.color-mode';
/** A preferência é apenas visual, local ao navegador; nenhuma credencial é salva. */
function initialAdminColorMode():AdminColorMode{
 try{return window.localStorage.getItem(ADMIN_THEME_KEY)==='dark'?'dark':'light';}
 catch{return 'light';}
}
const TIMEZONE_VALUES=["America/Sao_Paulo", "America/Campo_Grande", "America/Cuiaba", "America/Manaus", "America/Rio_Branco", "America/Belem", "America/Recife"];
type Restaurant={id:string;name:string;slug:string;status:'ACTIVE'|'SUSPENDED';timezone:string;menu_url:string|null;public_menu_mode?:PublicMenuMode;native_menu_enabled?:number;logo_url:string|null;cover_url:string|null;primary_color:string;accent_color:string;welcome_message:string;welcome_subtitle:string};
type Table={id:string;label:string;status:'ACTIVE'|'BLOCKED';access_epoch:number;disabled_at:string|null};
type Tag={id:string;table_id:string;public_tag_id:string;status:'ACTIVE'|'BLOCKED';retired_at:string|null;disabled_at:string|null;access_epoch:number;url:string|null};
type AuditRow={id:string;restaurant_id:string|null;restaurant_name:string|null;actor_type:string;actor_ref:string|null;action:string;target_type:string|null;target_id:string|null;occurred_at:string};
export function Admin(){
 const [logged,setLogged]=useState<'checking'|'password'|'mfa'|'ready'>('checking');
 const [adminSection,setAdminSection]=useState<AdminSection>('home');
 const [restaurantsExpanded,setRestaurantsExpanded]=useState(false);
 const [adminColorMode,setAdminColorMode]=useState<AdminColorMode>(initialAdminColorMode);
 useEffect(()=>{
  try{window.localStorage.setItem(ADMIN_THEME_KEY,adminColorMode);}catch{/* Armazenamento bloqueado: alternância continua funcionando durante a sessão. */}
 },[adminColorMode]);
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[code,setCode]=useState('');
 const [restaurants,setRestaurants]=useState<Restaurant[]>([]),[selected,setSelected]=useState<string>('');
 const [restaurantTab,setRestaurantTab]=useState<RestaurantTab>('brand');
 const [tables,setTables]=useState<Table[]>([]),[tags,setTags]=useState<Tag[]>([]);
 const [name,setName]=useState(''),[slug,setSlug]=useState(''),[creationTz,setCreationTz]=useState('America/Sao_Paulo'),[label,setLabel]=useState(''),[bulkFrom,setBulkFrom]=useState(1),[bulkTo,setBulkTo]=useState(10);
 const [error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const [tooruContactDirty,setTooruContactDirty]=useState(false);
 const [setupRefresh,setSetupRefresh]=useState(0);
 const [credential,setCredential]=useState('');
 const [recoveryTotp,setRecoveryTotp]=useState(''),[recoveryCodes,setRecoveryCodes]=useState<string[]>([]);
 const [editName,setEditName]=useState(''),[editTimezone,setEditTimezone]=useState('America/Sao_Paulo');
 const [editMenuMode,setEditMenuMode]=useState<PublicMenuMode>('AUTO');
 const [editMenu,setEditMenu]=useState(''),[editLogo,setEditLogo]=useState(''),[editCover,setEditCover]=useState('');
 const [editPrimary,setEditPrimary]=useState('#8B0F14'),[editAccent,setEditAccent]=useState('#F4EDE4'),[editWelcome,setEditWelcome]=useState('Como podemos ajudar?');
 const [editWelcomeSubtitle,setEditWelcomeSubtitle]=useState('Acesse nosso cardápio, chame o garçom ou peça a conta com facilidade.');
 const [hasOperationalAccount,setHasOperationalAccount]=useState(false);
 // Tema da página do cliente sugerido por IA (06/12/2026): só para a prévia; quem grava é AdminThemeSuggestions.
 const [clientTheme,setClientTheme]=useState<ClientTheme|null>(null);
 useThemeFont(clientTheme);
 const [auditRows,setAuditRows]=useState<AuditRow[]>([]),[auditPage,setAuditPage]=useState(0),[auditMore,setAuditMore]=useState(false),[auditLoading,setAuditLoading]=useState(false),[auditLoaded,setAuditLoaded]=useState(false);
 const [auditRestaurant,setAuditRestaurant]=useState(''),[auditAction,setAuditAction]=useState(''),[auditActor,setAuditActor]=useState(''),[auditFrom,setAuditFrom]=useState(''),[auditTo,setAuditTo]=useState('');
 const auditRequest=useRef(0);
 const [overview,setOverview]=useState<AdminOverviewData|null>(null);
 const [overviewLoading,setOverviewLoading]=useState(false),[overviewError,setOverviewError]=useState('');
 const overviewRequest=useRef(0);
 // A3: filtros e paginação independentes da lista legada da navegação lateral.
 const [catalogQuery,setCatalogQuery]=useState(''),[catalogStatus,setCatalogStatus]=useState<'ALL'|'ACTIVE'|'SUSPENDED'>('ALL');
 const [catalogPage,setCatalogPage]=useState(0),[catalogReload,setCatalogReload]=useState(0);
 const [catalogData,setCatalogData]=useState<CatalogResult|null>(null);
 const [catalogLoading,setCatalogLoading]=useState(false),[catalogError,setCatalogError]=useState('');
 const catalogRequest=useRef(0);
 // A4: amostra recente exclusiva do endpoint /admin/audit-logs protegido por MFA.
 const [recentEvents,setRecentEvents]=useState<AdminAuditEvent[]>([]);
 const [recentLoading,setRecentLoading]=useState(false),[recentLoaded,setRecentLoaded]=useState(false),[recentError,setRecentError]=useState('');
 const [recentReload,setRecentReload]=useState(0);
 const recentRequest=useRef(0);
 const auditDetailsRef=useRef<HTMLDetailsElement>(null);
 const recoveryDetailsRef=useRef<HTMLDetailsElement>(null);
 const tablesRequest=useRef(0);
 const readyToActivate=hasOperationalAccount&&tables.some(t=>t.status==='ACTIVE')&&tags.some(t=>t.status==='ACTIVE'&&!t.retired_at&&tables.some(m=>m.id===t.table_id&&m.status==='ACTIVE'));
 const previewThemed=themeRootProps(clientTheme,!!editCover);
 const previewTheme={'--restaurant-primary':editPrimary,'--restaurant-accent':editAccent,...previewThemed.style} as CSSProperties;
 const current=restaurants.find(r=>r.id===selected);
 const hasUnsavedEdits=!!current&&(
  editName!==current.name||editTimezone!==current.timezone||
  editMenuMode!==(current.public_menu_mode??'AUTO')||editMenu!==(current.menu_url||'')||editLogo!==(current.logo_url||'')||
  editCover!==(current.cover_url||'')||editPrimary!==(current.primary_color||'#8B0F14')||
  editAccent!==(current.accent_color||'#F4EDE4')||
  editWelcome!==(current.welcome_message||'Como podemos ajudar?')||
  editWelcomeSubtitle!==(current.welcome_subtitle??'Acesse nosso cardápio, chame o garçom ou peça a conta com facilidade.')
 );
 async function selectRestaurant(id:string):Promise<boolean>{
  if(id===selected)return true;
  if(selected&&hasUnsavedEdits&&!await askConfirm('Há alterações ainda não salvas neste restaurante. Sair e descartar essas alterações?'))return false;
  if(!selected&&id&&tooruContactDirty&&!await askConfirm('Há alterações do botão Fale conosco ainda não salvas. Descartar e sair?'))return false;
  if(tooruContactDirty&&id)setTooruContactDirty(false);
  tablesRequest.current++;
  setTables([]);setTags([]);setHasOperationalAccount(false);
  setSelected(id);setRestaurantTab('brand');setClientTheme(null);
  setError('');setMessage('');setCredential('');
  return true;
 }
 async function openAdminSection(next:AdminSection){
  if(selected&&!await selectRestaurant(''))return;
  if(!selected&&adminSection==='settings'&&next!=='settings'&&tooruContactDirty){
   if(!await askConfirm('Há alterações do contato TOORU ainda não salvas. Descartar e sair de Configurações?'))return;
   setTooruContactDirty(false);
  }
  setAdminSection(next);
  if(next==='home'&&adminSection!=='home')void loadOverview();
 }
 async function openAuditPage(){
  if(selected&&!await selectRestaurant(''))return;
  if(adminSection==='settings'&&tooruContactDirty&&!await askConfirm('Há alterações não salvas no contato TOORU. Descartar e abrir a auditoria?'))return;
  if(adminSection==='settings')setTooruContactDirty(false);
  setAdminSection('analytics');
  window.requestAnimationFrame(()=>openAdminDetail(auditDetailsRef));
 }
 async function openRecoveryPage(){
  if(selected&&!await selectRestaurant(''))return;
  setAdminSection('settings');
  window.requestAnimationFrame(()=>openAdminDetail(recoveryDetailsRef));
 }
 async function loadOverview(){
  const id=++overviewRequest.current;
  setOverviewLoading(true);setOverviewError('');
  try{
   const result=await api<AdminOverviewData>('/admin/overview');
   if(id!==overviewRequest.current)return;
   setOverview(result);
  }catch{
   if(id!==overviewRequest.current)return;
   setOverview(null);setOverviewError('Não foi possível consultar os indicadores.');
  }finally{if(id===overviewRequest.current)setOverviewLoading(false);}
 }
 async function refresh(){
  try{const r=await api<{restaurants:Restaurant[]}>('/admin/restaurants');setRestaurants(previous=>{
    const chosen=previous.find(item=>item.id===selected);
    return chosen&&!r.restaurants.some(item=>item.id===selected)?[...r.restaurants,chosen]:r.restaurants;
   });setLogged('ready');setError('');void loadOverview();}
  catch(e){overviewRequest.current++;setOverview(null);setOverviewLoading(false);setOverviewError('');auditRequest.current++;setAuditRows([]);setAuditLoaded(false);setAuditMore(false);if((e as {code?:string}).code==='MFA_REQUIRED')setLogged('mfa');else setLogged('password');}
 }
 useEffect(()=>{void refresh();},[]);
 useEffect(()=>{
  if(logged!=='ready'||selected||adminSection!=='home')return;
  const id=++catalogRequest.current;
  setCatalogLoading(true);setCatalogError('');
  const timer=setTimeout(async()=>{
   const params=new URLSearchParams({query:catalogQuery,status:catalogStatus,page:String(catalogPage)});
   try{
    const result=await api<CatalogResult>('/admin/restaurants/catalog?'+params.toString());
    if(id===catalogRequest.current)setCatalogData(result);
   }catch{
    if(id===catalogRequest.current){setCatalogData(null);setCatalogError('Não foi possível carregar a lista de restaurantes.');}
   }finally{if(id===catalogRequest.current)setCatalogLoading(false);}
  },catalogQuery?250:0);
  return ()=>{clearTimeout(timer);catalogRequest.current++;};
 },[logged,selected,adminSection,catalogQuery,catalogStatus,catalogPage,catalogReload]);
 useEffect(()=>{
  if(logged!=='ready'||selected||adminSection!=='home')return;
  // Apenas um refresh do catálogo a cada 5 min, com aba visível.
  // Sem Cron, WebSocket ou polls a cada restaurante.
  const handle=window.setInterval(()=>{
   if(document.visibilityState==='visible')setCatalogReload(value=>value+1);
  },5*60*1000);
  return()=>window.clearInterval(handle);
 },[logged,selected,adminSection]);
 useEffect(()=>{
  if(logged!=='ready'||selected||adminSection!=='analytics')return;
  const requestId=++recentRequest.current;
  setRecentLoading(true);setRecentError('');
  void api<{logs:AdminAuditEvent[];page:number;hasMore:boolean}>('/admin/audit-logs?page=0')
   .then(result=>{
    if(requestId!==recentRequest.current)return;
    setRecentEvents(result.logs.slice(0,5));
    setRecentLoaded(true);
   })
   .catch(()=>{
    if(requestId!==recentRequest.current)return;
    setRecentEvents([]);setRecentLoaded(false);
    setRecentError('Não foi possível consultar a atividade recente.');
   })
   .finally(()=>{if(requestId===recentRequest.current)setRecentLoading(false);});
  return ()=>{recentRequest.current++;};
 },[logged,selected,adminSection,recentReload]);
 useEffect(()=>{if(selected){void fetchTables(selected);const rest=restaurants.find(r=>r.id===selected);setEditName(rest?.name||'');setEditTimezone(rest?.timezone||'America/Sao_Paulo');setEditMenu(rest?.menu_url||'');setEditMenuMode(rest?.public_menu_mode??'AUTO');setEditLogo(rest?.logo_url||'');setEditCover(rest?.cover_url||'');setEditPrimary(rest?.primary_color||'#8B0F14');setEditAccent(rest?.accent_color||'#F4EDE4');setEditWelcome(rest?.welcome_message||'Como podemos ajudar?');setEditWelcomeSubtitle(rest?.welcome_subtitle??'Acesse nosso cardápio, chame o garçom ou peça a conta com facilidade.');}},[selected]);
 async function fetchTables(id:string){
  const request=++tablesRequest.current;
  try{
   const r=await api<{tables:Table[];tags:Tag[];hasOperationalAccount:boolean}>(`/admin/restaurants/${id}/tables`);
   if(request!==tablesRequest.current)return;
   setTables(r.tables);setTags(r.tags);setHasOperationalAccount(r.hasOperationalAccount);
  }catch(e){if(request===tablesRequest.current)setError(humanError(e));}
 }
 async function enterPassword(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');try{await post('/admin/auth/login',{email,password});setPassword('');setLogged('mfa');}catch(e){setError(humanError(e));}finally{setBusy(false);}}
 async function enterMfa(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');try{await post('/admin/auth/mfa/verify',{code});setCode('');await refresh();}catch(e){setError(humanError(e));}finally{setBusy(false);}}
 async function logout(){try{await post('/admin/auth/logout',{});}finally{recentRequest.current++;setRecentEvents([]);setRecentLoaded(false);setRecentLoading(false);setRecentError('');overviewRequest.current++;setOverview(null);setOverviewLoading(false);setOverviewError('');auditRequest.current++;setAuditRows([]);setAuditLoaded(false);setAuditMore(false);setLogged('password');setRestaurants([]);setRecoveryCodes([]);setAdminSection('home');setRestaurantsExpanded(false);}}
 async function rotateRecoveryCodes(e:React.FormEvent){
  e.preventDefault();if(!await askConfirm('Invalidar TODOS os códigos de recuperação anteriores e gerar novos?'))return;
  setBusy(true);setError('');setRecoveryCodes([]);
  try{const r=await post<{codes:string[]}>('/admin/auth/recovery-codes',{totpCode:recoveryTotp});setRecoveryTotp('');setRecoveryCodes(r.codes);setMessage('Novos códigos de recuperação emitidos. Salve em um local seguro.');}
  catch(e){setError(humanError(e));}finally{setBusy(false);}
 }
 async function loadAudit(page=0){
  const requestId=++auditRequest.current;
  setAuditLoading(true);setError('');
  const params=new URLSearchParams({page:String(page)});
  if(auditRestaurant)params.set('restaurantId',auditRestaurant);
  if(auditAction)params.set('action',auditAction.trim().toUpperCase());
  if(auditActor)params.set('actorType',auditActor);
  if(auditFrom)params.set('from',auditFrom);
  if(auditTo)params.set('to',auditTo);
  try{
   const result=await api<{logs:AuditRow[];page:number;hasMore:boolean}>('/admin/audit-logs?'+params);
   if(requestId!==auditRequest.current)return;
   setAuditRows(result.logs);setAuditPage(result.page);setAuditMore(result.hasMore);setAuditLoaded(true);
  }catch(e){
   if(requestId!==auditRequest.current)return;
   setAuditRows([]);setAuditMore(false);setAuditLoaded(false);setError(humanError(e));
  }finally{if(requestId===auditRequest.current)setAuditLoading(false);}
 }
 function openAdminDetail(ref:{current:HTMLDetailsElement|null}){
  const element=ref.current;
  if(!element)return;
  element.open=true;
  element.scrollIntoView({block:'start',behavior:'smooth'});
  element.querySelector<HTMLElement>('summary')?.focus();
 }
 async function createRestaurant(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');try{const r=await post<{id:string}>('/admin/restaurants',{name,slug,timezone:creationTz});setName('');setSlug('');await refresh();setSelected(r.id);setRestaurantTab('tables');setMessage('Restaurante criado em preparação. Siga a Configuração do restaurante abaixo: mesas, tags NFC, senha e ativação.');}catch(e){setError(humanError(e));}finally{setBusy(false);}}
 // UX7 (07/12/2026): mesas em lote, numeradas com dois dígitos (01, 02…). As que já existem são puladas, sem erro.
 async function newTablesBulk(e:React.FormEvent){
  e.preventDefault();
  const from=Math.trunc(bulkFrom),to=Math.trunc(bulkTo);
  if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from<1||to<from||to>999||to-from>=100){setError('Escolha de 1 a 999, com no máximo 100 mesas por vez.');return;}
  const labels=Array.from({length:to-from+1},(_,i)=>String(from+i).padStart(2,'0'));
  if(!await askConfirm(`Criar ${labels.length} mesa${labels.length>1?'s':''}, de ${labels[0]} a ${labels[labels.length-1]}? As que já existem serão puladas.`))return;
  setBusy(true);setError('');setMessage('');let created=0,skipped=0;
  try{for(const label of labels){try{await post(`/admin/restaurants/${selected}/tables`,{label});created++;}catch(err){if(err instanceof ApiError&&err.code==='TABLE_LABEL_EXISTS')skipped++;else throw err;}}
   setMessage(`${created} mesa${created===1?'':'s'} criada${created===1?'':'s'}`+(skipped?`; ${skipped} já existia${skipped===1?'':'m'}.`:'.'));}
  catch(err){setError(humanError(err)+(created?` (${created} criada${created===1?'':'s'} antes do erro)`:''));}
  finally{await fetchTables(selected);void loadOverview();setBusy(false);}
 }
 async function newTable(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');setMessage('');try{await post(`/admin/restaurants/${selected}/tables`,{label});setLabel('');await fetchTables(selected);void loadOverview();setMessage('Mesa cadastrada.');}catch(e){setError(humanError(e));}finally{setBusy(false);}}
 async function createTag(tableId:string){if(!await askConfirm('Criar uma nova tag NFC para esta mesa? A URL emitida será permanente.'))return;setBusy(true);try{const r=await post<{url:string}>(`/admin/tables/${tableId}/tags`,{});await fetchTables(selected);setMessage(`URL NFC emitida: ${r.url}`);}catch(e){setError(humanError(e));}finally{setBusy(false);}}
 async function renameTable(table:Table){
  const value=window.prompt('Nova identificação da mesa (até 30 caracteres):',table.label);
  if(value===null||value.trim()===table.label)return;
  setBusy(true);setError('');
  try{await patch('/admin/tables/'+table.id,{label:value.trim()});await fetchTables(selected);setMessage('Mesa renomeada. Histórico e URLs NFC preservados.');}
  catch(e){setError(humanError(e));}finally{setBusy(false);}
 }
 async function manageTable(table:Table,action:'block'|'unblock'|'disable'|'enable'){
  const descriptions:Record<typeof action,string>={
   block:'Bloquear a mesa inteira, encerrar ocupação e chamados pendentes? As tags manterão seus estados individuais.',
   unblock:'Desbloquear a mesa? Tags bloqueadas individualmente continuarão bloqueadas.',
   disable:'DESATIVAR esta mesa, encerrar ocupação e chamados pendentes, sem excluir histórico ou tags?',
   enable:'Reativar esta mesa? Tags retiradas ou bloqueadas individualmente não serão reativadas.'
  };
  if(!await askConfirm(descriptions[action]))return;
  setBusy(true);setError('');
  try{await post('/admin/tables/'+table.id+'/'+action,{});await fetchTables(selected);void loadOverview();setMessage('Operação da mesa concluída sem alterar URLs NFC.');}
  catch(e){setError(humanError(e));}finally{setBusy(false);}
 }
 async function deleteTable(table:Table){
  const typed=window.prompt('Para excluir esta mesa e retirar definitivamente suas tags NFC, digite exatamente sua identificação: '+table.label);
  if(typed===null)return;
  if(typed!==table.label){setError('Confirmação incorreta. Digite a identificação exata da mesa.');return;}
  if(!await askConfirm('EXCLUIR a Mesa '+table.label+' da gestão ativa? Ocupações e solicitações pendentes serão encerradas, histórico preservado e URLs NFC antigas inutilizáveis. Não é possível reativar.'))return;
  setBusy(true);setError('');setMessage('');
  try{
   await api('/admin/tables/'+table.id,{method:'DELETE',body:JSON.stringify({intent:'ARCHIVE_TABLE',confirmLabel:table.label})});
   await fetchTables(selected);void loadOverview();
   setMessage('Mesa excluída da gestão ativa. Histórico preservado e tags NFC retiradas definitivamente.');
  }catch(e){setError(humanError(e));}finally{setBusy(false);}
 }
 async function manageTag(tag:Tag,action:'block'|'unblock'|'reset-access'){
  const explanation=action==='block'
   ?'Bloquear SOMENTE esta tag NFC? As demais tags da mesa continuarão funcionando.'
   :action==='unblock'
   ?'Reativar SOMENTE esta tag NFC? O bloqueio global da mesa, se existir, continuará.'
   :'Revogar somente o acesso desta tag NFC, sem mudar sua URL nem afetar as demais tags?';
  if(!await askConfirm(explanation))return;
  setBusy(true);setError('');
  try{await post('/admin/tags/'+tag.id+'/'+action,{});await fetchTables(selected);setMessage('Operação individual da tag concluída. URL permanente preservada.');}
  catch(e){setError(humanError(e));}finally{setBusy(false);}
 }
 async function replaceTag(tag:Tag){
  if(!await askConfirm('Substituir DEFINITIVAMENTE esta tag NFC? O endereço antigo ficará inutilizável e uma NOVA URL será emitida. Esta ação não pode ser desfeita.'))return;
  setBusy(true);setError('');
  try{
   const result=await post<{url:string;newTagId:string}>('/admin/tags/'+tag.id+'/replace',{});
   await fetchTables(selected);
   setMessage('Tag antiga retirada definitivamente. Nova URL NFC: '+result.url);
  }catch(e){setError(humanError(e));}finally{setBusy(false);}
 }
 async function resetCredential(){if(!await askConfirm('Gerar uma nova senha? Isso encerra todas as sessões operacionais existentes.'))return;setBusy(true);try{const r=await post<{temporaryPassword:string}>(`/admin/restaurants/${selected}/credentials/reset`,{});setCredential(r.temporaryPassword);setHasOperationalAccount(true);}catch(e){setError(humanError(e));}finally{setBusy(false);}}
 async function saveRestaurant(){if(!current)return;setBusy(true);setError('');try{await patch(`/admin/restaurants/${selected}`,{name:editName,timezone:editTimezone,menuUrl:editMenu||null,publicMenuMode:editMenuMode,logoUrl:editLogo||null,coverUrl:editCover||null,primaryColor:editPrimary,accentColor:editAccent,welcomeMessage:editWelcome,welcomeSubtitle:editWelcomeSubtitle});await refresh();setRestaurants(previous=>previous.map(item=>item.id===selected?{...item,name:editName,timezone:editTimezone,menu_url:editMenu||null,public_menu_mode:editMenuMode,logo_url:editLogo||null,cover_url:editCover||null,primary_color:editPrimary,accent_color:editAccent,welcome_message:editWelcome.trim(),welcome_subtitle:editWelcomeSubtitle.trim()}:item));setMessage('Personalização salva. A pré-visualização foi atualizada.');}catch(e){setError(humanError(e));}finally{setBusy(false);}}
 async function setStatus(next:'ACTIVE'|'SUSPENDED'){if(!current||!await askConfirm(next==='ACTIVE'?'Ativar este restaurante para atendimento?':'Suspender este restaurante, ENCERRAR sessões operacionais e chamados pendentes e impedir novos acessos? Cadastros e URLs permanecem.'))return;setBusy(true);setError('');try{await patch(`/admin/restaurants/${selected}`,{status:next});await refresh();setRestaurants(previous=>previous.map(item=>item.id===selected?{...item,status:next}:item));setMessage(next==='ACTIVE'?'Restaurante ativado.':'Restaurante suspenso.');}catch(e){setError(humanError(e));}finally{setBusy(false);}}
 async function deleteRestaurant(){
  if(!current)return;
  const id=current.id,name=current.name,slug=current.slug;
  const typed=window.prompt('Para excluir o estabelecimento "'+name+'", digite exatamente o identificador: '+slug);
  if(typed===null)return;
  if(typed!==slug){setError('Confirmação incorreta. Digite o identificador exato do restaurante.');return;}
  if(!await askConfirm('EXCLUIR "'+name+'" da gestão ativa? Todas as sessões serão revogadas, mesas e NFC inutilizados e pendências encerradas. O histórico será preservado. Não é possível reativar.'))return;
  setBusy(true);setError('');setMessage('');
  try{
   await api('/admin/restaurants/'+id,{method:'DELETE',body:JSON.stringify({intent:'ARCHIVE_RESTAURANT',confirmSlug:slug})});
   tablesRequest.current++;
   setSelected('');setRestaurantTab('brand');setTables([]);setTags([]);setCredential('');
   setHasOperationalAccount(false);setRestaurants(previous=>previous.filter(item=>item.id!==id));
   setCatalogPage(0);setCatalogReload(value=>value+1);
   void loadOverview();
   setMessage('Restaurante excluído da gestão ativa. Acessos e URLs NFC revogados; histórico preservado.');
  }catch(e){setError(humanError(e));}finally{setBusy(false);}
 }
 if(logged==='checking')return <div className="loading-app">Verificando acesso administrativo…</div>;
 if(logged!=='ready')return <div className="auth-screen" data-ui="blue-gray" data-ui-theme={adminColorMode}><div className="auth-card"><div className="brand"><img src="/tooru-mark.svg" alt=""/> TOORU</div><p className="eyebrow">ADMINISTRAÇÃO SEGURA</p><h1>{logged==='mfa'?'Verificação em duas etapas':'Acesso administrativo'}</h1><p>{logged==='mfa'?'Digite o código de seis dígitos do autenticador ou um código de recuperação não utilizado.':'Acesso exclusivo aos administradores autorizados da TOORU.'}</p>{logged==='password'?<form onSubmit={enterPassword}><label>E-mail<input type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} required/></label><label>Senha<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required/></label><button className="btn" disabled={busy}>Continuar</button></form>:<form onSubmit={enterMfa}><label>Autenticador ou recuperação<input autoComplete="one-time-code" maxLength={35} value={code} onChange={e=>setCode(e.target.value)} required/></label><button className="btn" disabled={busy}><ShieldCheck size={17}/> Verificar código</button><button type="button" className="text-button" onClick={()=>setLogged('password')}>Voltar ao login</button></form>}{error&&<div className="notice error">{error}</div>}</div></div>;
 return <div className="portal admin-portal" data-admin-theme={adminColorMode} data-ui="blue-gray" data-ui-theme={adminColorMode}><aside className="sidebar admin-sidebar">
   <div className="brand admin-brand" aria-label="TOORU Soluções Empresariais">
    <img src="/tooru-mark.svg" alt=""/>
    <div className="admin-brand-wordmark"><strong>TOORU</strong><small>SOLUÇÕES EMPRESARIAIS</small></div>
   </div>
   <div className="sidebar-caption admin-sidebar-caption">GESTÃO DA PLATAFORMA</div>
   <nav className="nav admin-quick-nav" aria-label="Navegação administrativa">
    <button type="button" className={!selected&&adminSection==='home'?'active':''}
     aria-current={!selected&&adminSection==='home'?'page':undefined} onClick={()=>openAdminSection('home')}>
     <House size={19}/> Gestão de restaurantes</button>
    <button type="button" className={!selected&&adminSection==='analytics'?'active':''}
     aria-current={!selected&&adminSection==='analytics'?'page':undefined} onClick={()=>openAdminSection('analytics')}>
     <BarChart3 size={19}/> Uso da plataforma</button>
    <button type="button" className={!selected&&adminSection==='settings'?'active':''}
     aria-current={!selected&&adminSection==='settings'?'page':undefined} onClick={()=>openAdminSection('settings')}>
     <Settings size={19}/> Configurações</button>
   </nav>
   <div className="admin-sidebar-restaurant-group">
    <button type="button" className={'admin-restaurants-disclosure '+(selected?'has-selection':'')}
     aria-expanded={restaurantsExpanded} aria-controls="admin-sidebar-restaurants"
     onClick={()=>setRestaurantsExpanded(expanded=>!expanded)}>
     <Building2 size={18}/><span>Restaurantes</span>
     <small>{restaurants.length}{restaurants.length>=200?'+':''}</small>
     {restaurantsExpanded?<ChevronDown size={17}/>:<ChevronRight size={17}/>}
    </button>
    <div id="admin-sidebar-restaurants" className="sidebar-content admin-sidebar-content" hidden={!restaurantsExpanded}>
     {restaurants.length===0&&<p className="admin-sidebar-empty">Nenhum cadastrado</p>}
     {restaurants.map(r=><button key={r.id} type="button" className={`restaurant-nav ${selected===r.id?'active':''}`}
      aria-current={selected===r.id?'page':undefined} onClick={()=>selectRestaurant(r.id)}>
      <Building2 size={17}/><span>{r.name}</span></button>)}
    </div>
   </div>
   <div className="admin-sidebar-footer"><UtensilsCrossed size={23}/><strong>Orquestra Restaurante</strong><span>Plataforma TOORU</span></div>
   <button className="logout" onClick={()=>void logout()}><LogOut size={18}/> Sair</button>
  </aside>
  <main className="portal-main admin-main">
   <header className="admin-topbar">
    <div className="admin-heading">
     <h1>{selected?'Gerenciar restaurante':adminSection==='home'?'Gestão de restaurantes':
      adminSection==='analytics'?'Uso da plataforma':'Configurações'}</h1>
     <p>{selected?'Marca, mesas, segurança e operação':adminSection==='home'?'Indicadores e estabelecimentos':
      adminSection==='analytics'?'Saúde da plataforma, consumo e auditoria':'Administração da TOORU e suporte'}</p>
    </div>
    <div className="admin-top-actions">
     <button type="button" className="admin-theme-toggle"
      aria-label={adminColorMode==='dark'?'Ativar modo claro':'Ativar modo escuro'}
      aria-pressed={adminColorMode==='dark'}
      title={adminColorMode==='dark'?'Alternar para modo claro':'Alternar para modo escuro'}
      onClick={()=>setAdminColorMode(previous=>previous==='dark'?'light':'dark')}>
      {adminColorMode==='dark'?<Sun size={17} aria-hidden="true"/>:<Moon size={17} aria-hidden="true"/>}
      <span>{adminColorMode==='dark'?'Modo claro':'Modo escuro'}</span>
     </button>
     <div className="admin-profile" aria-label="Sessão administrativa com autenticação multifator">
      <span className="admin-auth-chip"><ShieldCheck size={16}/> MFA ativo</span>
      <span className="admin-avatar"><UserRound size={20}/></span>
      <span className="admin-profile-name">Admin TOORU</span>
     </div>
    </div>
   </header>
   <div className="admin-content">
   {!selected&&adminSection==='home'&&<section className="admin-page admin-page-home" aria-label="Gestão dos restaurantes">
    <AdminOverview data={overview} loading={overviewLoading} error={overviewError} onRefresh={()=>void loadOverview()}/>
    <AdminRestaurantCatalog data={catalogData} loading={catalogLoading} error={catalogError}
    query={catalogQuery} status={catalogStatus}
    onQuery={value=>{setCatalogQuery(value);setCatalogPage(0);}}
    onStatus={value=>{setCatalogStatus(value);setCatalogPage(0);}}
    onPage={setCatalogPage} onRefresh={()=>setCatalogReload(value=>value+1)}
    onSelect={(restaurant:CatalogRestaurant)=>{
     // Um restaurante fora do limite da sidebar de 200 também precisa poder ser gerenciado.
     setRestaurants(previous=>previous.some(r=>r.id===restaurant.id)?previous:[...previous,restaurant]);
     void selectRestaurant(restaurant.id);
    }}/>
    <section className="panel admin-home-registration" id="admin-create-restaurant"><div className="eyebrow">NOVO ESTABELECIMENTO</div><h2>Cadastrar restaurante</h2><form onSubmit={createRestaurant}><label>Nome do restaurante<input value={name} onChange={e=>setName(e.target.value)} required placeholder="Ex.: Restaurante do Centro"/></label><label>Identificador de acesso<input value={slug} onChange={e=>setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g,''))} required placeholder="restaurante-centro"/></label><label>Fuso horário do estabelecimento<select value={creationTz} onChange={e=>setCreationTz(e.target.value)}><option value="America/Sao_Paulo">Brasília / São Paulo</option><option value="America/Campo_Grande">Mato Grosso do Sul</option><option value="America/Cuiaba">Mato Grosso</option><option value="America/Manaus">Amazonas</option><option value="America/Rio_Branco">Acre</option><option value="America/Belem">Pará</option><option value="America/Recife">Recife</option></select></label><p className="hint">O restaurante será criado suspenso para configuração antes da ativação.</p><button disabled={busy} className="btn"><PlusCircle size={17}/> Criar em preparação</button></form></section>
   </section>}
   {!selected&&adminSection==='analytics'&&<section className="admin-page admin-page-analytics" aria-label="Uso da plataforma">
    <div className="admin-analytics-columns">
     <AdminSystemStatus/>
     <AdminRecentActivity events={recentEvents} loading={recentLoading} loaded={recentLoaded}
      error={recentError} onRefresh={()=>setRecentReload(value=>value+1)}
      onOpenAudit={openAuditPage}/>
    </div>
    <AdminCapacityUsage/>
   </section>}
   {!selected&&adminSection==='settings'&&<section className="admin-page admin-page-settings" aria-label="Configurações da plataforma">
    <div className="admin-settings-columns">
     <div className="admin-settings-primary">
      <AdminTooruContactEditor onDirtyChange={setTooruContactDirty}/>
     </div>
     <div className="admin-settings-secondary">
      <AdminSupportTools onOpenAudit={openAuditPage}
       onOpenRecovery={openRecoveryPage}/>
     </div>
    </div>
   </section>}

  {error&&<div className="notice error" role="alert">{error}</div>}{message&&<div className="notice success"><CheckCircle2 size={17}/>{message}</div>}
  <details id="admin-audit-details" ref={auditDetailsRef} className="panel admin-support-details admin-global-tools" hidden={!!selected||adminSection!=='analytics'} style={{marginBottom:20}} onToggle={e=>{if(e.currentTarget.open)void loadAudit(0);}}>
   <summary>Auditoria administrativa — ações e acessos</summary>
   <p className="hint">Consulta restrita à administração TOORU com MFA. Dados sensíveis não são exibidos.</p>
   <div className="inline-controls">
    <label>Restaurante<select value={auditRestaurant} onChange={e=>setAuditRestaurant(e.target.value)}><option value="">Todos</option>{restaurants.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
    <label>Responsável<select value={auditActor} onChange={e=>setAuditActor(e.target.value)}><option value="">Todos</option><option value="ADMIN">TOORU</option><option value="RESTAURANT">Restaurante</option><option value="SYSTEM">Sistema</option></select></label>
    <label>Ação<input value={auditAction} maxLength={80} onChange={e=>setAuditAction(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g,''))} placeholder="Ex.: TAG_REPLACED"/></label>
    <label>De (UTC)<input type="date" value={auditFrom} onChange={e=>setAuditFrom(e.target.value)}/></label>
    <label>Até (UTC)<input type="date" value={auditTo} onChange={e=>setAuditTo(e.target.value)}/></label>
    <button className="btn small" disabled={auditLoading} onClick={()=>void loadAudit(0)}>Consultar</button>
   </div>
   {auditRows.map(item=><div className="device-row" key={item.id}>
    <div><strong>{item.action}</strong><p>{item.restaurant_name||'TOORU / geral'} · {item.actor_type} {item.actor_ref||''}</p>
     <p>{item.target_type||'Evento'} {item.target_id||''} · {new Date(item.occurred_at).toLocaleString('pt-BR')}</p></div>
   </div>)}
   {auditLoaded&&!auditRows.length&&<p className="hint">Nenhuma ação encontrada com os filtros informados.</p>}
   <div className="inline-controls">
    <button className="btn secondary small" disabled={auditLoading||auditPage===0} onClick={()=>void loadAudit(auditPage-1)}>Anterior</button>
    <span className="hint">Página {auditPage+1}</span>
    <button className="btn secondary small" disabled={auditLoading||!auditMore} onClick={()=>void loadAudit(auditPage+1)}>Próxima</button>
   </div>
  </details>
  <details id="admin-recovery-details" ref={recoveryDetailsRef} className="panel admin-support-details admin-global-tools" hidden={!!selected||adminSection!=='settings'} style={{marginBottom:20}}><summary>Segurança da conta TOORU — códigos de recuperação</summary>
    <p>Se perder o autenticador, um código de recuperação pode substituir o TOTP no login. Gerar novos códigos invalida os antigos. Guarde-os offline.</p>
    <form onSubmit={rotateRecoveryCodes}><label>Código atual do autenticador (6 dígitos)<input inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={recoveryTotp} onChange={e=>setRecoveryTotp(e.target.value)} required/></label>
    <button className="btn secondary small" disabled={busy}>Substituir códigos de recuperação</button></form>
    {recoveryCodes.length>0&&<div className="credential"><strong>Códigos exibidos apenas agora</strong><pre style={{whiteSpace:'pre-wrap',userSelect:'all'}}>{recoveryCodes.join('\n')}</pre><button className="text-button" onClick={()=>void navigator.clipboard.writeText(recoveryCodes.join('\n'))}><Copy size={16}/> Copiar</button><button className="text-button" onClick={()=>setRecoveryCodes([])}>Ocultar códigos</button></div>}
  </details>
  {selected&&
   <><section className="admin-restaurant-hero" aria-labelledby="admin-restaurant-title">
    <button type="button" className="admin-restaurant-back" onClick={()=>openAdminSection('home')}><ArrowLeft size={16}/> Voltar à gestão</button>
    <div className="admin-restaurant-hero-main">
     <div className="admin-restaurant-symbol"><Building2 size={29}/></div>
     <div className="admin-restaurant-identity"><p className="eyebrow">ESTABELECIMENTO SELECIONADO</p>
      <h2 id="admin-restaurant-title">{current?.name}</h2>
      <p>{current?.slug} · <span className={`status-chip ${current?.status==='ACTIVE'?'attended':'closed'}`}>{current?.status==='ACTIVE'?'Ativo':!readyToActivate?'Em preparação':'Suspenso'}</span></p>
     </div>
     <div className="admin-restaurant-hero-action"><button className="btn secondary small" disabled={busy||(current?.status!=='ACTIVE'&&!readyToActivate)} title={readyToActivate?'':'Configure conta operacional, mesa ativa e tag NFC ativa antes de ativar'} onClick={()=>void setStatus(current?.status==='ACTIVE'?'SUSPENDED':'ACTIVE')}>{current?.status==='ACTIVE'?'Suspender restaurante':'Ativar restaurante'}</button></div>
    </div>
    <div className="admin-restaurant-summary"><span><strong>{tables.length}</strong> mesas cadastradas</span><span><strong>{tags.filter(tag=>!tag.retired_at).length}</strong> tags não retiradas</span><span><strong>{hasOperationalAccount?'Configurado':'Pendente'}</strong> acesso operacional</span></div>
   </section>
   <AdminSetupGuide key={selected} restaurantId={selected} restaurantActive={current?.status==='ACTIVE'}
    hasTable={tables.some(t=>t.status==='ACTIVE')}
    hasTag={tags.some(t=>t.status==='ACTIVE'&&!t.retired_at&&tables.some(m=>m.id===t.table_id&&m.status==='ACTIVE'))}
    hasCredential={hasOperationalAccount} readyToActivate={readyToActivate} busy={busy} refreshKey={setupRefresh}
    onGo={tab=>{setRestaurantTab(tab);window.requestAnimationFrame(()=>document.getElementById('admin-restaurant-tab-'+tab)?.scrollIntoView({block:'start',behavior:'smooth'}));}}
    onActivate={()=>void setStatus('ACTIVE')}/>
   <AdminRestaurantTabs active={restaurantTab} onChange={setRestaurantTab} tableCount={tables.length}/>
   <div className="admin-restaurant-pane" role="tabpanel" id="admin-restaurant-panel-brand" aria-labelledby="admin-restaurant-tab-brand" tabIndex={0} hidden={restaurantTab!=='brand'}>
        <div className="admin-grid branding-grid"><section className="panel"><p className="eyebrow">IDENTIDADE DO ESTABELECIMENTO</p><h2>Marca, cardápio e boas-vindas</h2>
     <p>Personalização do cliente. Apenas administradores TOORU podem alterar estes dados.</p>
     <label>Nome público<input maxLength={120} value={editName} onChange={e=>setEditName(e.target.value)}/></label>
     <label>Tipo de cardápio na página do cliente<select value={editMenuMode} onChange={e=>setEditMenuMode(e.target.value as PublicMenuMode)}>
       {editMenuMode==='AUTO'&&<option value="AUTO">Automático (configuração anterior)</option>}
       <option value="EXTERNAL">Cardápio externo</option><option value="NATIVE">Cardápio Orquestra</option><option value="BOTH">Ambos</option><option value="OFF">Desativado</option>
      </select></label>
      <p className="hint">Altera somente os botões da página NFC/QR. Comandas e catálogo interno permanecem independentes. O link fica salvo mesmo quando oculto.</p>
      {(editMenuMode==='NATIVE'||editMenuMode==='BOTH')&&current?.native_menu_enabled!==1&&<p className="hint" role="status">O cardápio Orquestra só aparecerá quando o módulo Cardápio digital estiver habilitado.</p>}
      <label>Link externo do cardápio<input type="url" maxLength={2048} placeholder="https://..." value={editMenu} onChange={e=>setEditMenu(e.target.value)}/></label>
     <label>URL do logotipo<input type="url" maxLength={2048} placeholder="https://..." value={editLogo} onChange={e=>setEditLogo(e.target.value)}/></label>
     <label>URL da imagem de capa<input type="url" maxLength={2048} placeholder="https://..." value={editCover} onChange={e=>setEditCover(e.target.value)}/></label>
     <p className="hint">Use imagens HTTPS hospedadas com permissão do estabelecimento. Sugestão: capa horizontal 1600 × 600, preferencialmente WebP, até 300 KB. Nesta etapa os arquivos são configurados por URL, sem upload.</p>
     <div className="branding-colors"><label>Cor principal <input type="color" value={editPrimary} onChange={e=>setEditPrimary(e.target.value.toUpperCase())}/><input value={editPrimary} onChange={e=>setEditPrimary(e.target.value.toUpperCase())} maxLength={7}/></label>
      <label>Cor de apoio <input type="color" value={editAccent} onChange={e=>setEditAccent(e.target.value.toUpperCase())}/><input value={editAccent} onChange={e=>setEditAccent(e.target.value.toUpperCase())} maxLength={7}/></label></div>
     <p className="hint">Escolha livre de cores. Na página do cliente, a cor principal pinta o fundo e o botão Chamar Garçom; a cor de apoio tinge o vidro dos outros botões e do Destaque da casa. A prévia ao lado mostra como fica.</p>
     {lowContrastOnWhite(editPrimary)&&<p className="hint branding-contrast-warning" role="status">Atenção: com esta cor principal, os textos brancos (boas-vindas e botão Chamar Garçom) podem ficar difíceis de ler. Você pode salvar assim mesmo.</p>}
     <label>Mensagem de boas-vindas <textarea rows={3} maxLength={120} value={editWelcome} onChange={e=>setEditWelcome(e.target.value)}/></label>
     <label>Texto de apoio abaixo da mensagem <textarea rows={3} maxLength={180} value={editWelcomeSubtitle} onChange={e=>setEditWelcomeSubtitle(e.target.value)} placeholder="Descreva brevemente o atendimento da mesa"/></label>
     <p className="hint">Essa frase aparece abaixo da saudação na tela NFC. Pode ser personalizada ou deixada em branco.</p>
     <button className="btn small" disabled={busy||((editMenuMode==='EXTERNAL'||editMenuMode==='BOTH')&&!editMenu.trim())} onClick={()=>void saveRestaurant()}>Salvar personalização</button></section>
     <section className="panel"><div className="eyebrow"><Eye size={14} style={{verticalAlign:'middle'}}/> PRÉ-VISUALIZAÇÃO</div><h2>Como o cliente verá a mesa</h2>
      <p>Prévia das alterações ainda não salvas; botões ilustrativos, sem gerar chamados ou ocupar mesas.</p>
      <div className="client-app client-experience brand-preview" style={previewTheme} {...previewThemed.attrs} data-ui="blue-gray" data-ui-theme="light" data-cover={editCover?'full':undefined}>
       <ClientCover key={editCover||'sem-capa'} src={editCover}/>
       <div className="client-experience-overlay" aria-hidden="true"/>
       <ClientThemeDecor theme={clientTheme}/>
       <div className="client-experience-surface">
        <header className="client-experience-header">
         <div className="client-experience-brand">
          {editLogo?<img src={editLogo} alt={editName||'Restaurante'} referrerPolicy="no-referrer"/>:<span className="client-experience-wordmark">{editName||'Restaurante'}</span>}
         </div>
         <span className="client-experience-caption">ATENDIMENTO DIGITAL</span>
        </header>
        <main className="client-experience-main">
         <div className="client-experience-intro">
          <span className="client-table-chip">MESA {tables[0]?.label||'01'}</span>
          <h1>{editWelcome||'Como podemos ajudar?'}</h1>
          {editWelcomeSubtitle.trim()&&<p className="client-experience-lead">{editWelcomeSubtitle}</p>}
         </div>
         <div className="client-experience-actions">
          {(()=>{const m=publicMenuSelection(editMenuMode,editMenu,current?.native_menu_enabled===1);return <>{m.native&&<div className="menu-link client-action client-action-light" data-action="menu"><span className="client-action-icon"><BookOpen size={24}/></span><span className="client-action-copy"><strong>{m.external?'Cardápio Orquestra':'Ver Cardápio'}</strong><small>Veja nossos produtos e disponibilidade.</small></span></div>}{m.external&&<div className="menu-link client-action client-action-light" data-action="menu" aria-label="Prévia ilustrativa do cartão Ver Cardápio"><span className="client-action-icon"><BookOpen size={24}/></span><span className="client-action-copy"><strong>{m.native?'Cardápio externo':'Ver Cardápio'}</strong><small>Conheça nossos pratos, bebidas e sobremesas.</small></span></div>}</>;})()}
          <button type="button" className="service-tile client-action client-action-primary" data-action="waiter" disabled><span className="client-action-icon"><BellRing size={24}/></span><span className="client-action-copy"><strong>Chamar Garçom</strong><small>Solicite atendimento na sua mesa.</small></span></button>
          <button type="button" className="service-tile client-action client-action-light" data-action="bill" disabled><span className="client-action-icon"><Receipt size={24}/></span><span className="client-action-copy"><strong>Pedir a Conta</strong><small>Solicite o fechamento da sua conta.</small></span></button>
         </div>
        </main>
        <footer className="client-footer client-experience-footer">Orquestra Restaurante, uma experiência criada pela <strong>TOORU</strong>.</footer>
       </div>
      </div></section>
    </div>
    <AdminThemeSuggestions key={selected} restaurantId={selected} restaurantName={editName} logoUrl={editLogo} savedLogoUrl={current?.logo_url||''} coverUrl={editCover}
     onThemeLoaded={setClientTheme}
     onApplied={theme=>{
      setClientTheme(theme);setEditPrimary(theme.primaryColor);setEditAccent(theme.accentColor);
      setRestaurants(previous=>previous.map(item=>item.id===selected?{...item,primary_color:theme.primaryColor,accent_color:theme.accentColor}:item));
     }}/>
   </div>
   <div className="admin-restaurant-pane" role="tabpanel" id="admin-restaurant-panel-tables" aria-labelledby="admin-restaurant-tab-tables" tabIndex={0} hidden={restaurantTab!=='tables'}>
        <section className="panel"><div className="section-heading"><div><p className="eyebrow">IDENTIFICAÇÃO FÍSICA</p><h2>Mesas e tags NFC</h2></div><span className="hint">URLs permanentes — jamais regravar após redefinir acesso</span></div><form className="inline-controls" onSubmit={newTable}><input placeholder="Ex.: 01, Varanda 02" maxLength={30} value={label} onChange={e=>setLabel(e.target.value)} required/><button className="btn small" disabled={busy}><PlusCircle size={16}/> Criar mesa</button></form>
    <form className="inline-controls admin-bulk-tables" onSubmit={newTablesBulk} aria-label="Criar várias mesas"><span>Criar várias: da</span><input type="number" inputMode="numeric" min={1} max={999} value={bulkFrom} onChange={e=>setBulkFrom(Number(e.target.value))} aria-label="Primeira mesa" required/><span>até a</span><input type="number" inputMode="numeric" min={1} max={999} value={bulkTo} onChange={e=>setBulkTo(Number(e.target.value))} aria-label="Última mesa" required/><button className="btn secondary small" disabled={busy}><PlusCircle size={16}/> Criar mesas</button></form>
    {tables.map(table=><div className="admin-table" key={table.id}>
      <div className="admin-table-title">
       <div><strong>Mesa {table.label}</strong><span className={"status-chip "+(table.status==='ACTIVE'?'attended':'closed')}>{table.disabled_at?'Desativada':table.status==='ACTIVE'?'Ativa':'Bloqueada'}</span></div>
       <div className="tag-actions">
        <button className={'btn small'+(tags.some(t=>t.table_id===table.id&&!t.retired_at)?' secondary':'')} disabled={busy} onClick={()=>void createTag(table.id)}><Nfc size={16}/> Nova tag NFC</button>
        {/* UX7 (07/12/2026): uma ação principal à vista; as demais em "Mais ações". */}
        <details className="admin-more-actions"><summary className="btn secondary small">Mais ações</summary><div className="admin-more-actions-menu" onClick={e=>{const d=e.currentTarget.closest('details');if(d&&(e.target as HTMLElement).closest('button'))d.open=false;}}>
         <button className="btn secondary small" disabled={busy} onClick={()=>void renameTable(table)}>Renomear</button>
         <button className="btn secondary small" disabled={busy} onClick={()=>void manageTable(table,table.disabled_at?'enable':'disable')}>{table.disabled_at?'Reativar mesa':'Desativar mesa'}</button>
         {!table.disabled_at&&<button className="btn secondary small" disabled={busy} onClick={()=>void manageTable(table,table.status==='ACTIVE'?'block':'unblock')}>{table.status==='ACTIVE'?'Bloquear mesa':'Desbloquear mesa'}</button>}
         <button type="button" className="btn secondary small admin-danger-button" disabled={busy} onClick={()=>void deleteTable(table)}><Trash2 size={15}/> Excluir mesa</button>
        </div></details>
       </div>
      </div>
      {tags.filter(t=>t.table_id===table.id).map(tag=><div className="tag-row" key={tag.id}>
       <Nfc size={20}/>
       <div className="tag-value"><small>{tag.retired_at?'Tag retirada definitivamente':tag.status==='ACTIVE'?'Tag ativa':'Tag bloqueada individualmente'}</small><code>{tag.url||'Domínio canônico ainda não configurado'}</code></div>
       <div className="tag-actions">
        <button title="Copiar URL desta tag" disabled={!tag.url} onClick={()=>tag.url&&void navigator.clipboard.writeText(tag.url)}><Copy size={17}/></button>
        {!tag.retired_at&&<>
         <button title="Redefinir sessão somente desta tag, sem alterar URL" disabled={busy} onClick={()=>void manageTag(tag,'reset-access')}><RotateCcw size={17}/></button>
         <button title={tag.status==='ACTIVE'?'Bloquear somente esta tag':'Desbloquear somente esta tag'} disabled={busy} onClick={()=>void manageTag(tag,tag.status==='ACTIVE'?'block':'unblock')}>{tag.status==='ACTIVE'?<ShieldAlert size={17}/>:<CheckCircle2 size={17}/>}</button>
         <button className="btn secondary small" disabled={busy} onClick={()=>void replaceTag(tag)}>Substituir tag</button>
        </>}
       </div>
      </div>)}
     </div>)}{!tables.length&&<div className="empty">Nenhuma mesa cadastrada.</div>}</section>
   </div>
   <div className="admin-restaurant-pane" role="tabpanel" id="admin-restaurant-panel-access" aria-labelledby="admin-restaurant-tab-access" tabIndex={0} hidden={restaurantTab!=='access'}>
    <section className="panel"><p className="eyebrow">ACESSO OPERACIONAL</p><h2>Credenciais do restaurante</h2><p>Uma senha compartilhada; até três sessões simultâneas com duração máxima de 24 horas.</p><button className="btn secondary small" disabled={busy} onClick={()=>void resetCredential()}><LockKeyhole size={16}/> Gerar nova senha</button>{credential&&<div className="credential"><strong>Senha temporária — exibida uma única vez</strong><code>{credential}</code><button className="text-button" onClick={()=>void navigator.clipboard.writeText(credential)}><Copy size={16}/> Copiar</button><small>Guarde em local seguro. Esta senha não será exibida novamente.</small></div>}</section>
    <AdminVerticeManager key={selected} restaurantId={selected} active={restaurantTab==='access'} onChanged={()=>setSetupRefresh(v=>v+1)}/>
    <p className="admin-restaurant-tab-note">A senha temporária permanece visível ao trocar de aba. Copie e guarde em segurança: ela deixa de ser exibida ao sair deste restaurante ou encerrar a sessão.</p>
   </div>
   <div className="admin-restaurant-pane" role="tabpanel" id="admin-restaurant-panel-settings" aria-labelledby="admin-restaurant-tab-settings" tabIndex={0} hidden={restaurantTab!=='settings'}>
    <AdminVerticeModules key={selected} restaurantId={selected} active={restaurantTab==='settings'} onSaved={()=>setSetupRefresh(v=>v+1)}/>
    <section className="panel admin-restaurant-settings">
     <p className="eyebrow">CONFIGURAÇÕES OPERACIONAIS</p><h2>Preferências e ativação</h2>
     <p>Fuso horário do restaurante. Alterações são salvas junto com a identidade, sem afetar as URLs NFC.</p>
     <label>Fuso horário <select value={editTimezone} onChange={e=>setEditTimezone(e.target.value)}><option value="America/Sao_Paulo">Brasília / São Paulo</option><option value="America/Campo_Grande">Mato Grosso do Sul</option><option value="America/Cuiaba">Mato Grosso</option><option value="America/Manaus">Amazonas</option><option value="America/Rio_Branco">Acre</option><option value="America/Belem">Pará</option><option value="America/Recife">Recife</option>{!TIMEZONE_VALUES.includes(editTimezone)&&<option value={editTimezone}>{editTimezone}</option>}</select><small className="hint">Não altere após começar a registrar chamados mensais.</small></label>
     <button type="button" className="btn small" disabled={busy} onClick={()=>void saveRestaurant()}>Salvar configurações</button>
    </section>
        
     <section className="panel admin-archive-danger-zone" aria-labelledby="admin-archive-restaurant-title">
      <p className="eyebrow">ZONA DE EXCLUSÃO</p>
      <h2 id="admin-archive-restaurant-title">Excluir restaurante</h2>
      <p>Retira o estabelecimento da gestão ativa, encerra atendimentos e revoga as credenciais e tags NFC. O histórico e a auditoria são preservados. Esta ação não pode ser revertida pelo painel.</p>
      <p className="hint">O identificador de acesso continua reservado para evitar reutilização indevida.</p>
      <button type="button" className="btn secondary small admin-danger-button" disabled={busy} onClick={()=>void deleteRestaurant()}><Trash2 size={16}/> Excluir restaurante</button>
     </section>
   </div>
   <div className="admin-restaurant-pane" role="tabpanel" id="admin-restaurant-panel-audit" aria-labelledby="admin-restaurant-tab-audit" tabIndex={0} hidden={restaurantTab!=='audit'}>
    <AdminRestaurantAudit restaurantId={selected} restaurantName={current?.name||'restaurante'} active={restaurantTab==='audit'}/>
   </div>
   </>}
  </div></main></div>;
}
