import {useCallback,useEffect,useRef,useState,type CSSProperties} from 'react';
import {Bell,Check,Clock3,LogOut,RefreshCcw,Settings2,Volume2,VolumeX,Wifi,WifiOff,Download,LockKeyhole,Monitor,DoorOpen,PanelLeftClose,PanelLeftOpen,LayoutGrid,BarChart3,BellRing,UsersRound,Gift,Megaphone,Star,ListOrdered,Armchair,ReceiptText,BookOpen,X,ChevronRight,Info,CheckCircle2,Contact,Smartphone,Sun,Moon} from 'lucide-react';
import {api,post,patch,humanError,localized,ApiError,makeIdempotency} from '../shared/api';
import {ManagerReleaseHistory} from './ManagerReleaseHistory';
import {applyRestaurantEvent,groupCalls,hasNewPendingRequests,parseStreamEvent,quickLabel,shouldRefreshSnapshot,type Dashboard,type Table} from './live';
import {RestaurantNotificationSound} from './sound';
import {serverClockOffset,waitTimeLabel} from './waitTime';
import {pendingForTable} from './tableWaits';
import {operationalCustomerLabel} from './customerNames';
import {menuViewActive} from './menuActivity';
import {GuestContentEditor} from './GuestContentEditor';
import {QuickCatalogEditor} from './QuickCatalogEditor';
import {CampaignsEditor} from './CampaignsEditor';
import {SatisfactionPanel} from './SatisfactionPanel';
import {IndicatorsPanel} from './IndicatorsPanel';
import {WaitlistPanel} from './WaitlistPanel';
import {NfcButtonOrderEditor} from './NfcButtonOrderEditor';
import {GoogleReviewEditor} from './GoogleReviewEditor';
import {RestaurantCustomers} from './RestaurantCustomers';
import {CentralOperacoes} from './CentralOperacoes';
import {VerticeStaffEditor} from './VerticeStaff';
import {VerticeMenuEditor} from './VerticeMenuEditor';
import {RestaurantClub} from '../club/RestaurantClub';
import {compactWaitTimeLabel,isTableViewMode,resolveTableViewMode,type TableViewMode} from './tableView';
import './restaurantDark.css';
import './restaurantCustomerNames.css';
import './restaurantBlueGray.css';
import './restaurantUx.css';
import '../shared/blueGray.css';
import {SECTOR_LABEL,isLate,lateMinutes,routingOf,sortCalls} from '../shared/calls';
import './callRouting.css';
import {askConfirm} from '../shared/confirmDialog';
type RestaurantColorMode='light'|'dark';
const RESTAURANT_COLOR_MODE_KEY='orquestra.restaurant.color-mode';
/** Preferência local do dispositivo, distinta de identidade visual e configurações do restaurante. */
function initialRestaurantColorMode():RestaurantColorMode{
 try{return window.localStorage.getItem(RESTAURANT_COLOR_MODE_KEY)==='dark'?'dark':'light';}
 catch{return 'light';}
}
type Settings={soundEnabled:boolean;soundId:string;sounds:string[];tableViewMode:TableViewMode};

function RestaurantBrand({name,logoUrl}:{name:string;logoUrl?:string|null}){
 const [imageError,setImageError]=useState(false);
 return <span className="restaurant-brand-mark" aria-label={name}>
  {logoUrl&&!imageError
   ?<img src={logoUrl} alt={name} loading="eager" decoding="async" referrerPolicy="no-referrer" onError={()=>setImageError(true)}/>
   :<span className="restaurant-brand-wordmark">{name}</span>}
 </span>;
}
function RestaurantDashboardSkeleton(){
 return <div className="restaurant-loading-content" aria-hidden="true">
  <div className="restaurant-shimmer heading"/>
  <div className="restaurant-loading-kpis">{Array.from({length:4},(_,i)=><div className="restaurant-shimmer kpi" key={i}/>)}</div>
  <div className="restaurant-loading-columns">
   <div className="restaurant-loading-room">{Array.from({length:9},(_,i)=><div className="restaurant-shimmer table" key={i}/>)}</div>
   <div className="restaurant-loading-calls">{Array.from({length:4},(_,i)=><div className="restaurant-shimmer call" key={i}/>)}</div>
  </div>
 </div>;
}
function RestaurantLoading(){
 return <div className="portal restaurant-portal restaurant-panel-loading" data-restaurant-design="blue-gray" role="status" aria-label="Carregando painel do restaurante">
  <div className="restaurant-loading-rail" aria-hidden="true"><div className="restaurant-shimmer large"/><div className="restaurant-shimmer"/><div className="restaurant-shimmer"/><div className="restaurant-shimmer"/></div>
  <main className="restaurant-shell"><RestaurantDashboardSkeleton/></main>
  <span className="sr-only">Preparando o atendimento em tempo real…</span>
 </div>;
}
export function Restaurante(){
 const [auth,setAuth]=useState<boolean|null>(null),[slug,setSlug]=useState(''),[password,setPassword]=useState('');
 const [restaurantColorMode,setRestaurantColorMode]=useState<RestaurantColorMode>(initialRestaurantColorMode);
 useEffect(()=>{
  try{window.localStorage.setItem(RESTAURANT_COLOR_MODE_KEY,restaurantColorMode);}
  catch{/* Armazenamento bloqueado: o tema continua funcionando na sessão atual. */}
 },[restaurantColorMode]);
 useEffect(()=>{
  const sync=(event:StorageEvent)=>{
   if(event.key===RESTAURANT_COLOR_MODE_KEY)
    setRestaurantColorMode(event.newValue==='dark'?'dark':'light');
  };
  window.addEventListener('storage',sync);
  return()=>window.removeEventListener('storage',sync);
 },[]);
 const [data,setData]=useState<Dashboard|null>(null),[settings,setSettings]=useState<Settings>({soundEnabled:true,soundId:'soft',sounds:['soft','classic','discreet'],tableViewMode:'AUTO'});
 const [tab,setTab]=useState<'dashboard'|'history'|'settings'|'devices'|'guest-info'|'quick-catalog'|'customers'|'vertice-menu'|'vertice-staff'|'club'|'campaigns'|'satisfaction'|'waitlist'|'indicators'|'client-page'|'operations'>('dashboard'),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 // Avisos temporários ficam fora do fluxo de layout.
 const [actionNotice,setActionNotice]=useState<{message:string}|null>(null);
 useEffect(()=>{
  if(!actionNotice)return;
  const timer=window.setTimeout(()=>{
   // Timeout antigo nunca remove uma confirmação mais recente.
   setActionNotice(current=>current===actionNotice?null:current);
  },4000);
  return()=>window.clearTimeout(timer);
 },[actionNotice]);
 function showActionNotice(message:string){setActionNotice({message});}
 const [settingsLoaded,setSettingsLoaded]=useState(false);
 const [verticeMenuEnabled,setVerticeMenuEnabled]=useState(false);
 const [verticeStaffEnabled,setVerticeStaffEnabled]=useState(false);
 const [verticeOrdersEnabled,setVerticeOrdersEnabled]=useState(false);
 const [clubEnabled,setClubEnabled]=useState(false);
 const [operationModules,setOperationModules]=useState<{staff:boolean;orders:boolean;kds?:boolean;billing?:boolean;manualPrint?:boolean;loyalty?:boolean}|null>(null);
 const [operationSlug,setOperationSlug]=useState('');
 const [tableViewSaving,setTableViewSaving]=useState(false);
 const [guestContentDirty,setGuestContentDirty]=useState(false);
 const [quickCatalogDirty,setQuickCatalogDirty]=useState(false);
 const [campaignsDirty,setCampaignsDirty]=useState(false);
 const [nfcOrderDirty,setNfcOrderDirty]=useState(false);
  const [googleReviewDirty,setGoogleReviewDirty]=useState(false);
 const [sidebarCollapsed,setSidebarCollapsed]=useState(()=>window.matchMedia('(max-width: 899px)').matches);
 // Crossing the breakpoint resets the drawer: desktop-expanded must never cover mobile controls.
 useEffect(()=>{
  const media=window.matchMedia('(max-width: 899px)');
  const update=()=>setSidebarCollapsed(media.matches);
  media.addEventListener('change',update);
  return()=>media.removeEventListener('change',update);
 },[]);
 const [selectedTableId,setSelectedTableId]=useState<string|null>(null);
 const modalCloseRef=useRef<HTMLButtonElement|null>(null);
 const modalDialogRef=useRef<HTMLElement|null>(null);
 const [connected,setConnected]=useState(false),[audioUnlocked,setAudioUnlocked]=useState(false),[month,setMonth]=useState(new Date().toISOString().slice(0,7));
 const [history,setHistory]=useState<any[]>([]),[sessions,setSessions]=useState<any[]>([]),[currentSession,setCurrentSession]=useState('');
 const [minutes,setMinutes]=useState(0),[clockMs,setClockMs]=useState(Date.now());
 const [currentPassword,setCurrentPassword]=useState(''),[newPassword,setNewPassword]=useState(''),[confirmPassword,setConfirmPassword]=useState('');
 const [passwordFormOpen,setPasswordFormOpen]=useState(false);
 const [currentPasswordUnlocked,setCurrentPasswordUnlocked]=useState(false);
 function clearPasswordFields(){
  setCurrentPassword('');setNewPassword('');setConfirmPassword('');
  setCurrentPasswordUnlocked(false);setPasswordFormOpen(false);
 }
 function openPasswordForm(){
  clearPasswordFields();
  setError('');
  // Somente montar os inputs após ação intencional evita autofill no carregamento.
  setPasswordFormOpen(true);
 }
 useEffect(()=>{if(auth===false)clearPasswordFields();},[auth]);
 useEffect(()=>{
  if(!selectedTableId)return;
  const onDialogKey=(event:KeyboardEvent)=>{
   if(event.key==='Escape'){
    event.preventDefault();const previousId=selectedTableId;setSelectedTableId(null);
    window.requestAnimationFrame(()=>document.getElementById('restaurant-table-'+previousId)?.focus());
   }
   if(event.key==='Tab'){
    const focusables=Array.from(modalDialogRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')||[]);
    if(!focusables.length)return;
    const first=focusables[0],last=focusables[focusables.length-1];
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
    else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
   }
  };
  document.addEventListener('keydown',onDialogKey);
  return()=>document.removeEventListener('keydown',onDialogKey);
 },[selectedTableId]);
 useEffect(()=>{if(selectedTableId)modalCloseRef.current?.focus();},[selectedTableId]);
 const serverOffsetMs=useRef(0),authGeneration=useRef(0);
 const ws=useRef<WebSocket|null>(null),snapshot=useRef<Dashboard|null>(null),lastSnapshotAt=useRef(0);
 const inFlight=useRef<Promise<void>|null>(null),queuedRefresh=useRef(false),syncTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const audioPrefs=useRef({unlocked:audioUnlocked,enabled:settings.soundEnabled,soundId:settings.soundId});
 const soundRef=useRef<RestaurantNotificationSound|null>(null);
 if(!soundRef.current)soundRef.current=new RestaurantNotificationSound();
 useEffect(()=>{audioPrefs.current={unlocked:audioUnlocked,enabled:settings.soundEnabled,soundId:settings.soundId};},[audioUnlocked,settings.soundEnabled,settings.soundId]);
 useEffect(()=>()=>{void soundRef.current?.close();},[]);
 const notifyNewRequest=useCallback(()=>{
  const preference=audioPrefs.current;
  if(!preference.enabled||!preference.unlocked)return;
  void soundRef.current?.play(preference.soundId).then(played=>{
   if(!played){audioPrefs.current.unlocked=false;setAudioUnlocked(false);}
  });
 },[]);
 async function activateSound(test=false,selectedId?:string){
  const unlocked=await soundRef.current!.unlock();
  audioPrefs.current.unlocked=unlocked;setAudioUnlocked(unlocked);
  if(unlocked&&test){
   const played=await soundRef.current!.play(selectedId||audioPrefs.current.soundId);
   if(!played){audioPrefs.current.unlocked=false;setAudioUnlocked(false);}
  }
 }
 // O primeiro gesto do operador desbloqueia o audio, mesmo sem abrir as preferencias.
 useEffect(()=>{
  if(!auth||!settingsLoaded||!settings.soundEnabled||audioUnlocked)return;
  const unlockOnGesture=()=>{
   void soundRef.current!.unlock().then(ready=>{
    audioPrefs.current.unlocked=ready;setAudioUnlocked(ready);
   });
  };
  window.addEventListener('pointerdown',unlockOnGesture,{capture:true});
  window.addEventListener('keydown',unlockOnGesture,{capture:true});
  return()=>{
   window.removeEventListener('pointerdown',unlockOnGesture,true);
   window.removeEventListener('keydown',unlockOnGesture,true);
  };
 },[auth,settingsLoaded,settings.soundEnabled,audioUnlocked]);
 // Coalescer de snapshots: nunca sobrescrever uma versão mais recente recebida via socket.
 const refresh=useCallback(():Promise<void>=>{
  if(inFlight.current){queuedRefresh.current=true;return inFlight.current;}
  const task=(async()=>{
   const generation=authGeneration.current;
   try{
    const dashboard=await api<Dashboard>('/restaurant/dashboard');
    if(generation!==authGeneration.current)return;
    if(!snapshot.current||dashboard.snapshotVersion>=snapshot.current.snapshotVersion){
     const recoveredRequest=hasNewPendingRequests(snapshot.current,dashboard);
     serverOffsetMs.current=serverClockOffset(dashboard.serverTime,Date.now());
     snapshot.current=dashboard;setData(dashboard);
     if(recoveredRequest)notifyNewRequest();
    }
    lastSnapshotAt.current=Date.now();setAuth(true);setError('');
   }catch(e){
    if(generation!==authGeneration.current)return;
    if(e instanceof ApiError&&e.status===401){snapshot.current=null;setAuth(false);setData(null);}
    else setError(humanError(e));
   }
  })();
  const finish=task.finally(()=>{
   inFlight.current=null;
   if(queuedRefresh.current){queuedRefresh.current=false;void refresh();}
  });
  inFlight.current=finish;
  return finish;
 },[notifyNewRequest]);
 const scheduleSync=useCallback(()=>{
  if(syncTimer.current)return;
  syncTimer.current=setTimeout(()=>{syncTimer.current=null;void refresh();},180);
 },[refresh]);
 useEffect(()=>{void refresh();},[refresh]);
 useEffect(()=>{
  if(!auth){setSettingsLoaded(false);return;}
  let active=true;
  setSettingsLoaded(false);
  void api<Settings>('/restaurant/settings')
   .then(result=>{if(active)setSettings({...result,tableViewMode:isTableViewMode(result.tableViewMode)?result.tableViewMode:'AUTO'});})
   .catch(e=>{if(active)setError(humanError(e));})
   .finally(()=>{if(active)setSettingsLoaded(true);});
  return()=>{active=false;};
 },[auth]);
 // Novo catálogo somente quando contratado. Falhas não interrompem o painel legado.
 useEffect(()=>{
  if(!auth){setVerticeMenuEnabled(false);setVerticeStaffEnabled(false);setVerticeOrdersEnabled(false);setClubEnabled(false);setOperationModules(null);setOperationSlug('');return;}
  let active=true;
  void api<{modules:{menu:boolean;staff:boolean;orders:boolean;kds?:boolean;billing?:boolean;manualPrint?:boolean;loyalty?:boolean};restaurantSlug?:string}>('/restaurant/vertice/modules')
   .then(r=>{if(active){setVerticeMenuEnabled(r.modules.menu===true);setVerticeStaffEnabled(r.modules.staff===true);setVerticeOrdersEnabled(r.modules.orders===true);setClubEnabled(r.modules.loyalty===true);setOperationModules(r.modules);setOperationSlug(r.restaurantSlug??'');}})
   .catch(()=>{if(active){setVerticeMenuEnabled(false);setVerticeStaffEnabled(false);setVerticeOrdersEnabled(false);setClubEnabled(false);setOperationModules(null);setOperationSlug('');}});
  return()=>{active=false;};
 },[auth]);
 useEffect(()=>{
  if(!auth)return;
  const socketUrl=`${location.protocol==='https:'?'wss:':'ws:'}//${location.host}/api/v1/restaurant/stream`;
  let active=true,retry=0;let reconnect:ReturnType<typeof setTimeout>|undefined;
  let heartbeat:ReturnType<typeof setInterval>|undefined;
  let pongDeadline:ReturnType<typeof setTimeout>|undefined;
  const clearHeartbeat=()=>{clearInterval(heartbeat);clearTimeout(pongDeadline);heartbeat=undefined;pongDeadline=undefined;};
  const scheduleReconnect=()=>{
   clearTimeout(reconnect);
   if(!active||!navigator.onLine)return;
   reconnect=setTimeout(connect,Math.min(12000,1000*2**Math.min(retry++,4)));
  };
  const ping=(socket:WebSocket)=>{
   if(!active||socket.readyState!==WebSocket.OPEN||document.visibilityState!=='visible'||pongDeadline)return;
   try{
    socket.send('ping');
    pongDeadline=setTimeout(()=>{
     pongDeadline=undefined;
     if(!active||socket!==ws.current)return;
     setConnected(false);
     // A conexão TCP pode permanecer aparentemente aberta após perder a rede.
     socket.close();
    },10_000);
   }catch{setConnected(false);socket.close();}
  };
  const connect=()=>{
   if(!active||!navigator.onLine)return;
   clearTimeout(reconnect);
   clearHeartbeat();
   if(ws.current&&ws.current.readyState<=WebSocket.OPEN)return;
   setConnected(false);
   const socket=new WebSocket(socketUrl);ws.current=socket;
   socket.onopen=()=>{
    if(!active)return;
    retry=0;
    // Só anunciar tempo real ativo após confirmar uma resposta do servidor.
    ping(socket);
    heartbeat=setInterval(()=>ping(socket),20_000);
    void refresh();
   };
   socket.onmessage=e=>{
    if(!active)return;
    if(e.data==='pong'){
     clearTimeout(pongDeadline);pongDeadline=undefined;
     if(navigator.onLine)setConnected(true);
     return;
    }
    try{
     const event=parseStreamEvent(JSON.parse(e.data));
     if(!event){scheduleSync();return;}
     const result=applyRestaurantEvent(snapshot.current,event);
     if(result.kind==='ignored')return;
     if(result.kind==='sync'){scheduleSync();return;}
     snapshot.current=result.snapshot!;setData(result.snapshot!);
     if(result.newRequest){notifyNewRequest();scheduleSync();}
    }catch{scheduleSync();}
   };
   socket.onclose=()=>{
    if(socket!==ws.current)return;
    clearHeartbeat();ws.current=null;
    if(!active)return;
    setConnected(false);scheduleSync();scheduleReconnect();
   };
   socket.onerror=()=>{socket.close();};
  };
  connect();
  const keepFresh=()=>{
   if(shouldRefreshSnapshot(ws.current?.readyState===WebSocket.OPEN&&navigator.onLine,document.visibilityState==='visible',Date.now()-lastSnapshotAt.current))void refresh();
  };
  const onVisibility=()=>{
   if(document.visibilityState!=='visible')return;
   void refresh();
   if(!ws.current||ws.current.readyState>=WebSocket.CLOSING)connect();
   else if(ws.current.readyState===WebSocket.OPEN)ping(ws.current);
  };
  const onOffline=()=>{
   setConnected(false);clearTimeout(reconnect);clearHeartbeat();
   // Não esperar o evento close, que pode demorar indefinidamente sem internet.
   ws.current?.close();
  };
  const onOnline=()=>{void refresh();connect();};
  const onPageShow=()=>{void refresh();connect();};
  const interval=setInterval(keepFresh,60_000);
  document.addEventListener('visibilitychange',onVisibility);
  window.addEventListener('offline',onOffline);
  window.addEventListener('online',onOnline);
  window.addEventListener('pageshow',onPageShow);
  return()=>{
   active=false;clearInterval(interval);clearTimeout(reconnect);clearHeartbeat();
   document.removeEventListener('visibilitychange',onVisibility);
   window.removeEventListener('offline',onOffline);
   window.removeEventListener('online',onOnline);
   window.removeEventListener('pageshow',onPageShow);
   ws.current?.close();ws.current=null;setConnected(false);
   if(syncTimer.current){clearTimeout(syncTimer.current);syncTimer.current=null;}
  };
 },[auth,refresh,scheduleSync,notifyNewRequest]);
 useEffect(()=>{
  if(!data)return;
  const update=()=>{
   const remaining=new Date(data.expiresAt).getTime()-Date.now();
   setMinutes(Math.max(0,Math.ceil(remaining/60_000)));
   if(remaining<=0){snapshot.current=null;setData(null);setAuth(false);}
  };
  update();const id=setInterval(update,15_000);return()=>clearInterval(id);
 },[data?.expiresAt]);
 // Exibicao de duracao apenas no painel operacional: nenhum evento, escrita ou nova query D1.
 useEffect(()=>{
  if(!auth||tab!=='dashboard')return;
  const tick=()=>{if(document.visibilityState==='visible')setClockMs(Date.now());};
  tick();const id=setInterval(tick,5_000);
  document.addEventListener('visibilitychange',tick);
  return()=>{clearInterval(id);document.removeEventListener('visibilitychange',tick);};
 },[auth,tab]);
 async function login(e:React.FormEvent){
  e.preventDefault();
  // Tentativa de liberar audio ainda no gesto de login (antes da chamada API).
  // A permissao de audio nunca deve bloquear o login se o browser adiar resume().
  void soundRef.current!.unlock().then(unlocked=>{
   audioPrefs.current.unlocked=unlocked;setAudioUnlocked(unlocked);
  });
  setBusy(true);setError('');
  try{
   await post('/auth/login',{restaurantSlug:slug,password});
   setPassword('');authGeneration.current++;setAuth(true);await refresh();
  }catch(e){setError(humanError(e));}finally{setBusy(false);}
 }
 async function logout(){try{await post('/auth/logout',{});}finally{clearPasswordFields();setActionNotice(null);authGeneration.current++;snapshot.current=null;setAuth(false);setData(null);}}
 async function complete(id:string){
  const item=data?.pendingRequests.find(r=>r.id===id);
  if(item?.type==='BILL'&&!await askConfirm('Confirmar atendimento da conta? Sem comanda ativa, concluir a conta libera a mesa, encerra os outros chamados pendentes e invalida os acessos NFC anteriores. No modo de pedidos, a mesa só é liberada após fechamento no caixa.'))return;
  setBusy(true);setError('');setActionNotice(null);
  try{
   const endpoint=item?.type==='QUICK'?`/restaurant/quick-requests/${id}/complete`:`/restaurant/requests/${id}/complete`;
   const result=await post<{status:string;tableReleased:boolean}>(endpoint,{});
   await refresh();setSelectedTableId(null);
   showActionNotice(result.tableReleased?'Conta atendida. Mesa liberada e demais pendências encerradas.':item?.type==='BILL'?'Solicitação de conta atendida. A mesa permanece ocupada até o fechamento financeiro.':'Chamado atendido.');
  }catch(e){setError(humanError(e));}finally{setBusy(false);}
 }
 async function completeMany(ids:string[],tableLabel:string){
  if(busy)return;
  setBusy(true);setError('');setActionNotice(null);
  let done=0;
  try{
   for(const id of ids){await post(`/restaurant/quick-requests/${id}/complete`,{});done++;}
   showActionNotice(`${done} pedidos da mesa ${tableLabel} atendidos.`);
  }catch(e){setError(humanError(e)+(done?` (${done} de ${ids.length} já atendidos)`:''));}
  finally{await refresh().catch(()=>{});setBusy(false);}
 }
 async function release(table:Table){
  if(busy||!table.occupancy_id)return;
  const reason=window.prompt('Motivo da liberação da mesa '+table.label+':','Atendimento encerrado pela gerência');if(!reason)return;
  if(!await askConfirm('Liberar a mesa e encerrar os chamados e acessos NFC anteriores? '+(verticeOrdersEnabled?'A comanda será encerrada sem registrar quitação; as pendências serão preservadas no histórico.':'Nenhum pagamento será registrado.')))return;
  setBusy(true);setActionNotice(null);setError('');
  try{await post('/restaurant/tables/manager-release',{occupancyIds:[table.occupancy_id],reason,confirmation:'RELEASE_WITHOUT_SETTLEMENT',idempotencyKey:makeIdempotency()});await refresh();showActionNotice(`Mesa ${table.label} liberada. Ocorrência registrada no histórico de liberações gerenciais.`);}
  catch(e){setError(humanError(e));await refresh().catch(()=>{});}finally{setBusy(false);}
 }
 async function releaseAllTables(){
  if(busy)return;
  const ids=(data?.tables??[]).flatMap(t=>t.occupancy_id?[t.occupancy_id]:[]);
  setError('');setActionNotice(null);
  const count=ids.length;
  if(!count){showActionNotice('Não há mesas ocupadas para liberar.');return;}
  if(!await askConfirm(`1/2 — Liberar TODAS as ${count} mesas atualmente ocupadas? Chamados e acessos NFC anteriores serão encerrados.`))return;
  const reason=window.prompt('Motivo da liberação coletiva:','Encerramento geral autorizado pela gerência');if(!reason)return;
  if(!await askConfirm('2/2 — Confirmar liberação coletiva sem quitação automática? Os saldos e pedidos pendentes serão preservados no histórico.'))return;
  setBusy(true);
  try{const result=await post<{released:number}>('/restaurant/tables/manager-release',{occupancyIds:ids,reason,confirmation:'RELEASE_WITHOUT_SETTLEMENT',idempotencyKey:makeIdempotency()});await refresh();showActionNotice(result.released>0?result.released+' mesa(s) liberada(s). Consulte o histórico de liberações gerenciais.':'Nenhuma mesa ocupada foi encontrada.');}
  catch(e){setError(humanError(e));await refresh().catch(()=>{});}finally{setBusy(false);}
 }
 async function loadHistory(){try{const r=await api<{requests:any[]}>(`/restaurant/history?month=${month}`);setHistory(r.requests);setError('');}catch(e){setHistory([]);setError(humanError(e));}}
 async function loadSessions(){try{const r=await api<{sessions:any[];currentSessionId:string}>('/restaurant/sessions');setSessions(r.sessions);setCurrentSession(r.currentSessionId);}catch(e){setError(humanError(e));}}
 async function revokeSession(id:string){
  if(!await askConfirm(id===currentSession?'Encerrar a sessão deste dispositivo?':'Encerrar o acesso deste dispositivo?'))return;
  setBusy(true);setError('');
  try{
   await api(`/restaurant/sessions/${id}`,{method:'DELETE'});
   if(id===currentSession){authGeneration.current++;snapshot.current=null;setData(null);setAuth(false);}
   else await loadSessions();
  }catch(e){setError(humanError(e));}finally{setBusy(false);}
 }
 async function revokeOtherSessions(){
  if(!await askConfirm('Encerrar todas as outras sessões operacionais? Este dispositivo permanecerá conectado.'))return;
  setBusy(true);setError('');
  try{await post('/restaurant/sessions/revoke-others',{});await loadSessions();}
  catch(e){setError(humanError(e));}finally{setBusy(false);}
 }
 async function changePassword(e:React.FormEvent){
  e.preventDefault();
  if(newPassword!==confirmPassword){
   clearPasswordFields();setError('A confirmação da nova senha não confere.');return;
  }
  if(!await askConfirm('Alterar a senha e encerrar TODAS as sessões operacionais, inclusive esta?')){
   clearPasswordFields();return;
  }
  setBusy(true);setError('');
  try{
   await post('/restaurant/password',{currentPassword,newPassword,confirmPassword});
   authGeneration.current++;snapshot.current=null;setData(null);setAuth(false);setTab('dashboard');
  }catch(e){setError(humanError(e));}
  finally{
   // Apagar da memória React mesmo com erro de rede, senha incorreta ou sucesso.
   clearPasswordFields();setBusy(false);
  }
 }
 async function saveSettings(next:Settings){
  try{
   await patch('/restaurant/settings',{soundEnabled:next.soundEnabled,soundId:next.soundId});
   setSettings(previous=>({...previous,soundEnabled:next.soundEnabled,soundId:next.soundId}));setError('');
  }catch(e){setError(humanError(e));}
 }
 async function saveTableViewMode(mode:TableViewMode){
  if(tableViewSaving||!settingsLoaded||mode===settings.tableViewMode)return;
  setTableViewSaving(true);setError('');
  try{
   await patch('/restaurant/settings',{tableViewMode:mode});
   setSettings(previous=>({...previous,tableViewMode:mode}));
  }catch(e){setError(humanError(e));}
  finally{setTableViewSaving(false);}
 }
 if(auth===null)return <RestaurantLoading/>;
 if(!auth)return <div className="auth-screen" data-ui="blue-gray" data-ui-theme={restaurantColorMode}><div className="auth-card"><div className="brand"><img src="/tooru-mark.svg" alt=""/> TOORU</div><p className="eyebrow">PAINEL DO RESTAURANTE</p><h1>Bem-vindo de volta.</h1><p>Acesse o atendimento da sua equipe em tempo real.</p><form onSubmit={login}><label>Identificador do restaurante<input autoComplete="username" value={slug} onChange={e=>setSlug(e.target.value)} placeholder="ex.: restaurante-centro" required/></label><label>Senha<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required/></label><button className="btn" disabled={busy}>Entrar no painel</button></form>{error&&<div className="notice error">{error}</div>}<div className="auth-footer"><a href="/equipe">Sou funcionário: entrar com meu PIN</a><a href="/privacidade" referrerPolicy="no-referrer">Privacidade</a></div></div></div>;

 const theme={'--restaurant-primary':data?.primaryColor||'#8B0F14','--restaurant-accent':data?.accentColor||'#F4EDE4'} as CSSProperties;
 const currentTable=data?.tables.find(t=>t.id===selectedTableId);
 const currentRequests=currentTable&&data?pendingForTable(currentTable.id,data.pendingRequests):[];
 const occupiedCount=data?.tables.filter(t=>t.occupancy_id).length||0;
 const freeCount=data?.tables.filter(t=>t.status==='ACTIVE'&&!t.occupancy_id).length||0;
 const effectiveTableView=resolveTableViewMode(settings.tableViewMode,data?.tables.length||0);
 // Menu em quatro grupos (análise de UX de 07/12/2026): turno, página do cliente, resultados e equipe/conta.
 // O título de cada página é o mesmo rótulo do menu.
 type NavItem=readonly [typeof tab,string,typeof LayoutGrid];
 const navGroups:{caption:string;items:NavItem[]}[]=[
  {caption:'TURNO',items:[['dashboard','Mesas e chamados',LayoutGrid],...(verticeStaffEnabled?[['operations','Central de Operações',Monitor] as const]:[]),['waitlist','Fila de espera',ListOrdered],...(clubEnabled?[['club','Clube de Benefícios',Gift] as const]:[])]},
  {caption:'PÁGINA DO CLIENTE',items:[...(verticeMenuEnabled?[['vertice-menu','Cardápio digital',BookOpen] as const]:[]),['quick-catalog','Solicitações rápidas',BellRing],['campaigns','Campanhas',Megaphone],['guest-info','Informações aos clientes',Info],['client-page','Botões e avaliação',Smartphone]]},
  {caption:'RESULTADOS',items:[['indicators','Indicadores',BarChart3],['satisfaction','Satisfação',Star],['history','Histórico',Clock3],['customers','Clientes',Contact]]},
  {caption:'EQUIPE E CONTA',items:[...(verticeStaffEnabled?[['vertice-staff','Equipe e aparelhos',UsersRound] as const]:[]),['devices','Sessões do painel',LockKeyhole],['settings','Configurações',Settings2]]}
 ];
 const navItems=navGroups.flatMap(g=>g.items);
 const campaignTables=(data?.tables??[]).map(t=>t.label);
 const tabLabel=navItems.find(([key])=>key===tab)?.[1]??'Painel';
 const navigate=async(key:typeof tab)=>{
     if(tab==='guest-info'&&guestContentDirty&&key!=='guest-info'&&!await askConfirm('Você tem informações públicas não salvas. Descartar e sair desta seção?'))return;
     if(tab==='quick-catalog'&&quickCatalogDirty&&key!=='quick-catalog'&&!await askConfirm('Você tem alterações não salvas no catálogo. Descartar e sair desta seção?'))return;
     if(tab==='campaigns'&&campaignsDirty&&key!=='campaigns'&&!await askConfirm('Você tem campanhas não salvas. Descartar e sair desta seção?'))return;
     if(tab==='client-page'&&(nfcOrderDirty||googleReviewDirty)&&key!=='client-page'&&!await askConfirm('Você tem alterações de configuração não salvas. Descartar e sair desta seção?'))return;
     if(key!=='settings')clearPasswordFields();
     setTab(key);setSelectedTableId(null);
     if(key==='history')void loadHistory();if(key==='devices')void loadSessions();
     if(window.matchMedia('(max-width: 899px)').matches)setSidebarCollapsed(true);
    
 };
 // Barra do celular só com o que se usa no turno; o resto fica em "Mais".
 const mobileOrder:(typeof tab)[]=['dashboard','vertice-menu','waitlist','club','indicators','quick-catalog'];
 const mobileShort:Partial<Record<typeof tab,string>>={dashboard:'Mesas','vertice-menu':'Cardápio',waitlist:'Fila',club:'Clube',indicators:'Números','quick-catalog':'Rápidos'};
 const mobileItems=mobileOrder.map(key=>navItems.find(([k])=>k===key)).filter((x):x is NavItem=>!!x).slice(0,4);
 const closeTableDialog=()=>{const previousId=selectedTableId;setSelectedTableId(null);if(previousId)window.requestAnimationFrame(()=>document.getElementById('restaurant-table-'+previousId)?.focus());};
 return <div className={'portal restaurant-portal '+(sidebarCollapsed?'is-collapsed':'is-expanded')} style={theme} data-restaurant-theme={restaurantColorMode} data-restaurant-design="blue-gray">
  {actionNotice&&<div className="restaurant-toast-layer">
   <div className="restaurant-action-toast" role="status" aria-live="polite" aria-atomic="true">
    <span className="restaurant-action-toast-symbol" aria-hidden="true"><CheckCircle2 size={21}/></span>
    <span className="restaurant-action-toast-message">{actionNotice.message}</span>
    <button type="button" className="restaurant-action-toast-close" aria-label="Fechar aviso" onClick={()=>setActionNotice(null)}><X size={17} aria-hidden="true"/></button>
   </div>
  </div>}
  {!sidebarCollapsed&&<button type="button" className="restaurant-mobile-backdrop" aria-label="Fechar menu" onClick={()=>setSidebarCollapsed(true)}/>}
  <aside id="restaurant-navigation" className="sidebar restaurant-sidebar" aria-label="Navegação do restaurante">
   <div className="restaurant-sidebar-head">
    <RestaurantBrand key={data?.logoUrl??'sem-logo'} name={data?.restaurant||'Restaurante'} logoUrl={data?.logoUrl}/>
    <button type="button" className="restaurant-sidebar-toggle" onClick={()=>setSidebarCollapsed(v=>!v)} aria-label={sidebarCollapsed?'Expandir menu lateral':'Recolher menu lateral'} aria-expanded={!sidebarCollapsed} aria-controls="restaurant-navigation">
     {sidebarCollapsed?<PanelLeftOpen size={21}/>:<PanelLeftClose size={21}/>}
    </button>
   </div>
   <nav className="nav restaurant-navigation" aria-label="Seções do painel">
    {navGroups.map(group=><div className="restaurant-nav-group" key={group.caption} role="group" aria-label={group.caption}>
     <div className="restaurant-sidebar-caption" aria-hidden="true">{group.caption}</div>
     {group.items.map(([key,label,Icon])=><button type="button" key={key} title={label} aria-label={label} aria-current={tab===key?'page':undefined} className={tab===key?'active':''} onClick={()=>navigate(key)}><Icon size={20}/><span className="restaurant-nav-label">{label}</span></button>)}
    </div>)}
   </nav>
   <div className="restaurant-sidebar-bottom">
    <span className="restaurant-sidebar-powered">ORQUESTRA RESTAURANTE <small>por TOORU</small></span>
    <button type="button" className="logout restaurant-logout" aria-label="Sair" title="Sair" onClick={()=>void logout()}><LogOut size={19}/><span className="restaurant-nav-label">Sair</span></button>
   </div>
  </aside>
  <main className="portal-main restaurant-shell" data-tab={tab}>
   <header className="restaurant-topbar">
    <div className="restaurant-title-row">
     <button type="button" className="restaurant-menu-trigger" onClick={()=>setSidebarCollapsed(v=>!v)} aria-controls="restaurant-navigation" aria-expanded={!sidebarCollapsed} aria-label={sidebarCollapsed?'Abrir menu':'Recolher menu'}>{sidebarCollapsed?<PanelLeftOpen size={21}/>:<PanelLeftClose size={21}/>}</button>
     <div className="restaurant-page-heading">
      <div className="restaurant-heading-inline">
       <h1 className={tab==='dashboard'?'restaurant-central-title':undefined}>{tab==='dashboard'?<><span className="restaurant-central-prefix">CENTRAL OPERACIONAL / </span>{data?.restaurant||'Restaurante'}</>:tabLabel}</h1>
       {tab!=='dashboard'&&<span className="restaurant-heading-context">CENTRAL OPERACIONAL <span aria-hidden="true">/</span> {data?.restaurant||'Restaurante'}</span>}
       {(tab==='vertice-menu'||tab==='club'||tab==='vertice-staff')&&<span className="restaurant-contracted-tag" title="Módulo liberado pela TOORU para este restaurante">Contratado com a TOORU</span>}
       {tab==='dashboard'&&<p>Acompanhe mesas e chamados em tempo real.</p>}
      </div>
     </div>
    </div>
    <div className="restaurant-toolbar">
     <span className={'restaurant-live-indicator '+(connected?'connected':'disconnected')} role="status">
      {connected?<Wifi size={16}/>:<WifiOff size={16}/>}<span>{connected?'Tempo real ativo':'Reconectando / sem tempo real'}</span>
     </span>
     <button type="button" className="restaurant-theme-toggle"
      aria-label={restaurantColorMode==='dark'?'Ativar modo claro':'Ativar modo escuro'}
      aria-pressed={restaurantColorMode==='dark'}
      title={restaurantColorMode==='dark'?'Alternar para modo claro':'Alternar para modo escuro'}
      onClick={()=>setRestaurantColorMode(current=>current==='dark'?'light':'dark')}>
      {restaurantColorMode==='dark'?<Sun size={18} aria-hidden="true"/>:<Moon size={18} aria-hidden="true"/>}
      <span>{restaurantColorMode==='dark'?'Modo claro':'Modo escuro'}</span>
     </button>
     <button type="button" className="restaurant-refresh" title="Atualizar dados" aria-label="Atualizar dados" onClick={()=>void refresh()}><RefreshCcw size={18}/></button>
    </div>
   </header>
   {minutes>0&&minutes<=15&&<div className="notice warning"><Clock3 size={18}/> Sua sessão expira em aproximadamente {minutes} minutos. Será necessário entrar novamente.</div>}
   {error&&<div className="notice error" role="alert">{error}</div>}
   {tab==='operations'&&verticeStaffEnabled&&operationModules&&<CentralOperacoes modules={operationModules} restaurantSlug={operationSlug} onSetup={()=>void navigate('vertice-staff')}/>}
   {tab==='dashboard'&&(!data||!settingsLoaded?<section className="restaurant-inline-loading restaurant-panel-loading" role="status" aria-label="Carregando mesas e chamados"><RestaurantDashboardSkeleton/></section>:<>
    <section className="restaurant-kpis" aria-label="Indicadores da operação">
     <div className="restaurant-kpi"><span className="restaurant-kpi-icon"><LayoutGrid size={21}/></span><div><strong>{data.tables.length}</strong><span>Mesas cadastradas</span></div></div>
     <div className="restaurant-kpi"><span className="restaurant-kpi-icon free"><Armchair size={22}/></span><div><strong>{freeCount}</strong><span>Mesas livres</span></div></div>
     <div className="restaurant-kpi"><span className="restaurant-kpi-icon occupied"><UsersRound size={22}/></span><div><strong>{occupiedCount}</strong><span>Mesas ocupadas</span></div></div>
     <div className="restaurant-kpi attention"><span className="restaurant-kpi-icon pending"><BellRing size={22}/></span><div><strong>{data.pendingRequests.length}</strong><span>Chamados pendentes</span></div></div>
    </section>
    <div className="restaurant-ops-grid">
     <section className="restaurant-rooms-glass" aria-labelledby="restaurant-tables-title">
      <div className="restaurant-section-header restaurant-map-header">
       <div className="restaurant-map-intro">
        <h2 id="restaurant-tables-title">Mapa do salão</h2>
        <p>Selecione uma mesa para ver detalhes ou atender chamados.</p>
       </div>
       <div className="restaurant-map-actions">
        <div className="restaurant-density-toolbar">
         <div className="restaurant-density-modes" role="group" aria-label="Tamanho dos cartões das mesas">
          {(['AUTO','COMFORTABLE','COMPACT'] as const).map(mode=>
           <button type="button" key={mode} className={settings.tableViewMode===mode?'active':''}
            aria-pressed={settings.tableViewMode===mode} disabled={tableViewSaving||!settingsLoaded}
            title={mode==='AUTO'?'Ajusta automaticamente: compacto a partir de 13 mesas':mode==='COMFORTABLE'?'Cards maiores':'Cards retangulares menores'}
            onClick={()=>void saveTableViewMode(mode)}>
            {mode==='AUTO'?'Automático':mode==='COMFORTABLE'?'Confortável':'Compacto'}
           </button>)}
         </div>
         <span className="restaurant-density-hint sr-only" role="status">
          {tableViewSaving?'Salvando…':settings.tableViewMode==='AUTO'?'Auto: '+(effectiveTableView==='COMPACT'?'compacto':'confortável'):'Preferência salva para o restaurante'}
         </span>
        </div>
        <button type="button" className="btn secondary small danger-action" disabled={busy||!data} onClick={()=>void releaseAllTables()}><DoorOpen size={16}/> Liberar todas as mesas</button>
       </div>
      </div>
      <div className="restaurant-map-legend" aria-label="Legenda das mesas">
       <span><i className="restaurant-legend-dot free"/> Livre</span>
       <span><i className="restaurant-legend-dot occupied"/> Ocupada</span>
       <span><i className="restaurant-legend-dot waiter"/> Garçom</span>
       <span><i className="restaurant-legend-dot quick"/> Rápido</span>
       <span><i className="restaurant-legend-dot bill"/> Conta</span>
       <span><i className="restaurant-legend-dot blocked"/> Bloqueada</span>
      </div>
      <div className="restaurant-table-grid" data-density={effectiveTableView.toLowerCase()}>
       {data.tables.map(t=>{
        const pending=pendingForTable(t.id,data.pendingRequests);
        const identifiedName=operationalCustomerLabel(t.customerNames);
        const bill=pending.some(r=>r.type==='BILL'),waiter=pending.some(r=>r.type==='WAITER'),quick=pending.some(r=>r.type==='QUICK');
        const status=t.status==='BLOCKED'?'blocked':bill?'bill':waiter?'waiter':quick?'quick':t.occupancy_id?'occupied':'free';
        const state=t.status==='BLOCKED'?'Bloqueada':bill?'Solicitou a conta':waiter?'Chamou garçom':quick?'Solicitação rápida':t.pending_count?'Chamado pendente':menuViewActive(t.menu_viewed_at,t.occupancy_id,t.status,t.pending_count,clockMs+serverOffsetMs.current)?'Visualizando cardápio':t.occupancy_id?'Ocupada':'Livre';
        return <button type="button" id={'restaurant-table-'+t.id} className={'restaurant-table-tile '+status} key={t.id} onClick={()=>setSelectedTableId(t.id)}
         title={'Mesa '+t.label+' — '+state+(identifiedName?' — Cliente: '+identifiedName:'')}
         aria-label={'Mesa '+t.label+', '+state+(pending.length?' — esperando '+compactWaitTimeLabel(pending[0].created_at,clockMs+serverOffsetMs.current):'')+'. Ver detalhes.'}>
         {effectiveTableView==='COMPACT'
          ?<span className="restaurant-compact-content">
            <span className="restaurant-compact-identity"><strong className="restaurant-compact-number">{t.label}</strong>
             {identifiedName&&<span className="restaurant-compact-customer" title={identifiedName}>{identifiedName}</span>}</span>
            <span className="restaurant-compact-meta">
             {pending.length>0&&<span className="restaurant-compact-wait" aria-hidden="true">{compactWaitTimeLabel(pending[0].created_at,clockMs+serverOffsetMs.current)}</span>}
             <span className="restaurant-compact-icon" aria-hidden="true">{bill?<ReceiptText size={17}/>:waiter?<BellRing size={17}/>:quick?<BellRing size={17}/>:t.status==='BLOCKED'?<LockKeyhole size={17}/>:t.occupancy_id?<UsersRound size={17}/>:<Armchair size={17}/>}</span>
            </span>
           </span>
          :<>
           <span className="restaurant-tile-top">
            <span className="restaurant-tile-symbol">{bill?<ReceiptText size={20}/>:waiter?<BellRing size={20}/>:quick?<BellRing size={20}/>:t.status==='BLOCKED'?<LockKeyhole size={20}/>:t.occupancy_id?<UsersRound size={20}/>:<Armchair size={20}/>}</span>
            <ChevronRight size={16} className="restaurant-tile-arrow"/>
           </span>
           <strong className="restaurant-tile-number">{t.label}</strong>
           <span className="restaurant-tile-state">{state}</span>
           {identifiedName&&<span className="restaurant-tile-customer" title={identifiedName}>Cliente: {identifiedName}</span>}
           <span className="restaurant-tile-extra">{pending.length>0?pending.map(r=><span key={r.id}>{r.type==='BILL'?'Conta':r.type==='QUICK'?quickLabel(r):'Garçom'} · {waitTimeLabel(r.created_at,clockMs+serverOffsetMs.current)}</span>):t.occupancy_id&&t.opened_at?'Ocupada · '+waitTimeLabel(t.opened_at,clockMs+serverOffsetMs.current).replace('Aguardando há ',''):t.status==='BLOCKED'?'Acesso suspenso':'Pronta para atender'}</span>
          </>}
        </button>;
       })}
      </div>
      {!data.tables.length&&<div className="restaurant-empty"><Armchair size={26}/><p>Nenhuma mesa cadastrada neste restaurante.</p></div>}
     </section>
     <aside className="restaurant-calls-glass" aria-labelledby="restaurant-calls-title">
      <div className="restaurant-section-header calls-title">
       <div><div className="restaurant-eyebrow">ATENDIMENTO AO VIVO</div><h2 id="restaurant-calls-title">Chamados <span className="restaurant-call-count">{data.pendingRequests.length}</span></h2><p>Atrasados e urgentes primeiro, depois conta, garçom e pedidos rápidos.</p></div>
       <button type="button" className="restaurant-sound" onClick={()=>void activateSound(true)} aria-label={audioUnlocked?'Testar som':'Ativar som neste dispositivo'} title={audioUnlocked?'Testar som':'Ativar som'}>
        {audioUnlocked?<Volume2 size={19}/>:<VolumeX size={19}/>}<span>{audioUnlocked?'Testar som':'Ativar som'}</span>
       </button>
      </div>
      {settings.soundEnabled&&!audioUnlocked&&<p className="restaurant-sound-hint" role="status">Som não liberado neste dispositivo. Toque em “Ativar som” para receber alertas.</p>}
      <div className="restaurant-call-list" aria-live="polite">
       {data.pendingRequests.length?groupCalls(sortCalls(data.pendingRequests,clockMs+serverOffsetMs.current)).map(group=>{const nowMs=clockMs+serverOffsetMs.current;
        // Vários pedidos e solicitações rápidas da mesma mesa ficam num card só (pedido do proprietário, 07/12/2026).
        if(group.length>1){const first=group[0],names=[...new Set(group.flatMap(g=>g.customerNames??[]))],anyLate=group.some(g=>isLate(g,nowMs));
         return <article key={'mesa-'+first.table_id} className={'restaurant-call-item quick restaurant-call-group'+(anyLate?' is-late':'')} aria-label={`Mesa ${first.table_label}: ${group.length} pedidos`}>
          <div className="restaurant-call-head">
           <span className="restaurant-call-type"><BellRing size={16}/> {group.length} pedidos da mesa</span>
           <span className="restaurant-call-duration">{waitTimeLabel(group.reduce((a,g)=>g.created_at<a?g.created_at:a,first.created_at),nowMs)}</span>
          </div>
          <strong>Mesa {first.table_label}</strong>
          <ul className="restaurant-call-group-items">{group.map(r=>{const route=routingOf(r),overdue=isLate(r,nowMs);return <li key={r.id} className={overdue?'is-late':''}>
           <div><strong className="restaurant-quick-call-label">{quickLabel(r)}</strong>
            <span className="restaurant-call-tags"><span className="restaurant-call-sector">{SECTOR_LABEL[route.sector]}</span>{route.urgent&&<span className="restaurant-call-urgent">Urgente</span>}{overdue&&<span className="restaurant-call-late">Atrasado{lateMinutes(r,nowMs)>0?` ${lateMinutes(r,nowMs)} min`:''}</span>}</span>
            <small>Solicitado em {localized(r.created_at)}</small></div>
           <button type="button" className="btn secondary small" disabled={busy} aria-label={'Atender '+quickLabel(r)} onClick={()=>void complete(r.id)}><Check size={15}/> Atender</button>
          </li>;})}</ul>
          {operationalCustomerLabel(names)&&<p className="restaurant-call-customer">Cliente: <strong>{operationalCustomerLabel(names)}</strong></p>}
          <button type="button" className="restaurant-attend" disabled={busy} onClick={()=>void completeMany(group.map(g=>g.id),first.table_label)}><Check size={16}/> Atender todos ({group.length})</button>
         </article>;}
        const r=group[0];const route=routingOf(r),overdue=isLate(r,nowMs);return <article key={r.id} className={'restaurant-call-item '+(r.type==='BILL'?'bill':r.type==='QUICK'?'quick':'waiter')+(overdue?' is-late':'')}>
        <div className="restaurant-call-head">
         <span className="restaurant-call-type">{r.type==='BILL'?<ReceiptText size={16}/>:<BellRing size={16}/>} {r.type==='BILL'?'Pediram a conta':r.type==='QUICK'?'Solicitação rápida':'Chamaram o garçom'}</span>
         <span className="restaurant-call-duration">{waitTimeLabel(r.created_at,clockMs+serverOffsetMs.current)}</span>
        </div>
        <strong>Mesa {r.table_label}</strong>
        {r.type==='QUICK'&&<strong className="restaurant-quick-call-label">{quickLabel(r)}</strong>}
        <span className="restaurant-call-tags"><span className="restaurant-call-sector">{SECTOR_LABEL[route.sector]}</span>{route.urgent&&<span className="restaurant-call-urgent">Urgente</span>}{overdue&&<span className="restaurant-call-late">Atrasado{lateMinutes(r,clockMs+serverOffsetMs.current)>0?` ${lateMinutes(r,clockMs+serverOffsetMs.current)} min`:''}</span>}</span>
        {operationalCustomerLabel(r.customerNames)&&<p className="restaurant-call-customer">Cliente: <strong>{operationalCustomerLabel(r.customerNames)}</strong></p>}
        <p>Solicitado em {localized(r.created_at)}</p>
        <button type="button" className="restaurant-attend" disabled={busy} onClick={()=>void complete(r.id)}><Check size={16}/> Atender chamado</button>
       </article>;}):<div className="restaurant-call-empty"><Check size={26}/><strong>Tudo em ordem</strong><p>Não há chamados pendentes. Novas solicitações aparecem automaticamente aqui.</p></div>}
      </div>
     </aside>
    </div>
   </>)}
  {tab==='guest-info'&&<GuestContentEditor onDirtyChange={setGuestContentDirty}/>}
  {tab==='quick-catalog'&&<QuickCatalogEditor onDirtyChange={setQuickCatalogDirty}/>}
  {tab==='campaigns'&&<CampaignsEditor onDirtyChange={setCampaignsDirty} tableLabels={campaignTables}/>}
  {tab==='satisfaction'&&<SatisfactionPanel/>}
  {tab==='waitlist'&&<WaitlistPanel/>}
  {tab==='indicators'&&<IndicatorsPanel/>}
   {tab==='vertice-menu'&&verticeMenuEnabled&&<VerticeMenuEditor/>}
   {tab==='vertice-staff'&&verticeStaffEnabled&&<VerticeStaffEditor/>}
   {tab==='club'&&clubEnabled&&<RestaurantClub/>}
  {tab==='customers'&&<RestaurantCustomers/>}
  {tab==='history'&&<section className="panel"><div className="eyebrow">CONSULTA MENSAL</div><h2>Histórico de chamados</h2><p>Os chamados de um mês ficam aqui até o dia 4 do mês seguinte e são apagados a partir do dia 5. Exporte a planilha antes, se quiser guardar.</p><div className="inline-controls"><input type="month" value={month} onChange={e=>setMonth(e.target.value)}/><button className="btn small" onClick={()=>void loadHistory()}>Consultar</button><a className="btn secondary small" href={`/api/v1/restaurant/history/export.csv?month=${month}`}><Download size={16}/> Exportar planilha</a></div><div className="history-list" role="table" aria-label="Chamados do mês">{history.length>0&&<div className="history-row history-head" role="row"><span role="columnheader">Mesa</span><span role="columnheader">Chamado</span><span role="columnheader">Situação</span><span role="columnheader">Data e hora</span></div>}{history.map(r=><div className="history-row" role="row" key={r.id_chamado}><span role="cell">Mesa {r.mesa}</span><span role="cell">{r.tipo==='BILL'?'Conta':r.tipo==='QUICK'?'Rápido · '+r.item:'Garçom'}</span><span role="cell">{r.status==='ATTENDED'?'Atendido':'Encerrado'}</span><span role="cell">{new Date(r.criado_em).toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'})} · {localized(r.criado_em)}</span></div>)}{!history.length&&<p className="hint">Nenhum registro nesta consulta.</p>}</div></section>}
  {tab==='history'&&<ManagerReleaseHistory portal/>}
  {tab==='client-page'&&<><NfcButtonOrderEditor onDirtyChange={setNfcOrderDirty}/><GoogleReviewEditor onDirtyChange={setGoogleReviewDirty}/></>}
  {tab==='settings'&&<><section className="panel restaurant-table-preferences">
    <div className="eyebrow">VISUALIZAÇÃO DO SALÃO</div><h2>Tamanho dos cartões</h2>
    <p>O modo automático mostra cartões confortáveis até 12 mesas e compactos a partir de 13. A escolha manual fica salva para todos os dispositivos do restaurante.</p>
    <label>Preferência do mapa de mesas
     <select value={settings.tableViewMode} disabled={tableViewSaving||!settingsLoaded}
      onChange={e=>{if(isTableViewMode(e.target.value))void saveTableViewMode(e.target.value);}}>
      <option value="AUTO">Automático (recomendado)</option><option value="COMFORTABLE">Confortável</option><option value="COMPACT">Compacto</option>
     </select>
    </label>
    <p className="hint" role="status">{tableViewSaving?'Salvando preferência…':'Visualização efetiva: '+(effectiveTableView==='COMPACT'?'Compacta':'Confortável')}</p>
   </section><section className="panel"><div className="eyebrow">PREFERÊNCIAS</div><h2>Alertas sonoros</h2><p>O alerta visual estará sempre ativo. O navegador poderá exigir que o som seja liberado em cada dispositivo.</p><label className="toggle"><input type="checkbox" checked={settings.soundEnabled} onChange={e=>{if(e.target.checked)void activateSound();void saveSettings({...settings,soundEnabled:e.target.checked});}}/> Ativar alertas sonoros</label><label>Som do alerta<select value={settings.soundId} onChange={e=>{const id=e.target.value;void saveSettings({...settings,soundId:id});void activateSound(true,id);}}><option value="soft">Suave</option><option value="classic">Clássico</option><option value="discreet">Discreto</option></select></label><button className="btn secondary small" onClick={()=>void activateSound(true)}>{audioUnlocked?'Testar som':'Ativar e testar som'}</button></section>
    <section className="panel"><div className="eyebrow">SEGURANÇA DA CONTA</div><h2>Alterar senha operacional</h2><p>Use ao menos 14 caracteres, incluindo uma letra e um número. Ao salvar, todos os dispositivos serão desconectados e deverão entrar com a nova senha.</p>
     {!passwordFormOpen?<button type="button" className="btn secondary small" disabled={busy} onClick={openPasswordForm}>Iniciar alteração de senha</button>:
     <form autoComplete="off" onSubmit={e=>void changePassword(e)}>
      <label>Senha atual<input type="password" autoComplete="off" value={currentPassword} readOnly={!currentPasswordUnlocked}
       onFocus={e=>{if(!currentPasswordUnlocked){e.currentTarget.value='';setCurrentPassword('');setCurrentPasswordUnlocked(true);}}}
       onChange={e=>{if(currentPasswordUnlocked)setCurrentPassword(e.target.value);else e.currentTarget.value='';}} required/></label>
      <label>Nova senha<input type="password" autoComplete="new-password" minLength={14} maxLength={128} value={newPassword} onChange={e=>setNewPassword(e.target.value)} required/></label>
      <label>Confirmar nova senha<input type="password" autoComplete="new-password" minLength={14} maxLength={128} value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} required/></label>
      <button className="btn" disabled={busy||!currentPasswordUnlocked||!currentPassword||newPassword.length<14||newPassword!==confirmPassword}>Alterar senha e encerrar sessões</button>
      <button type="button" className="btn secondary small" disabled={busy} onClick={clearPasswordFields}>Cancelar alteração</button>
     </form>}</section></>}
  {tab==='devices'&&<section className="panel"><div className="eyebrow">SEGURANÇA OPERACIONAL</div><h2>Dispositivos conectados</h2><p>Máximo de três sessões simultâneas. Cada sessão expira após 24 horas. Diferentes abas do mesmo navegador podem compartilhar o mesmo login.</p>
    <div className="inline-controls"><button className="btn secondary small" disabled={busy} onClick={()=>void loadSessions()}>Atualizar lista</button>
     <button className="btn secondary small" disabled={busy||sessions.length<=1} onClick={()=>void revokeOtherSessions()}>Encerrar outros dispositivos</button></div>
    {sessions.map(s=><div className="device-row" key={s.id}><div><strong>{s.id===currentSession?'Este dispositivo':'Outra sessão autorizada'}</strong><p>Conectado em {new Date(s.created_at).toLocaleString('pt-BR')} · Válido até {new Date(s.expires_at).toLocaleString('pt-BR')}</p></div><button className="text-button danger-text" disabled={busy} onClick={()=>void revokeSession(s.id)}>Encerrar</button></div>)}
    {!sessions.length&&<p className="hint">Nenhuma sessão ativa encontrada.</p>}</section>}

   {tab==='dashboard'&&currentTable&&<div className="restaurant-modal-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)closeTableDialog();}}>
    <section ref={modalDialogRef} className="restaurant-table-dialog" role="dialog" aria-modal="true" aria-labelledby="restaurant-modal-title">
     <div className="restaurant-modal-heading">
      <div><div className="restaurant-eyebrow">DETALHES DA MESA</div><h2 id="restaurant-modal-title">Mesa {currentTable.label}</h2></div>
      <button ref={modalCloseRef} className="restaurant-dialog-close" type="button" onClick={closeTableDialog} aria-label="Fechar detalhes"><X size={20}/></button>
     </div>
     <div className="restaurant-modal-state"><span>{currentTable.status==='BLOCKED'?'Bloqueada':currentRequests.some(r=>r.type==='BILL')?'Solicitou a conta':currentRequests.length?'Chamado pendente':currentTable.occupancy_id?'Ocupada':'Livre'}</span>{currentTable.occupancy_id&&<small>Ocupação ativa</small>}</div>
     <div className="restaurant-modal-requests">
      {currentRequests.length?currentRequests.map(r=><div key={r.id} className={'restaurant-modal-request '+(r.type==='BILL'?'bill':r.type==='QUICK'?'quick':'waiter')}>
       <div><strong>{r.type==='BILL'?'Pedido de conta':r.type==='QUICK'?quickLabel(r):'Chamado de garçom'}</strong>{operationalCustomerLabel(r.customerNames)&&<span className="restaurant-modal-customer">Cliente: {operationalCustomerLabel(r.customerNames)}</span>}<span>{waitTimeLabel(r.created_at,clockMs+serverOffsetMs.current)}</span></div>
       <button type="button" className="restaurant-attend" disabled={busy} onClick={()=>void complete(r.id)}><Check size={16}/> Atender chamado</button>
      </div>):<div className="restaurant-modal-empty">Nenhum chamado pendente para esta mesa.</div>}
     </div>
     {currentTable.occupancy_id&&<button type="button" className="restaurant-dialog-release" disabled={busy} onClick={()=>void release(currentTable)}><DoorOpen size={17}/> Liberar mesa manualmente</button>}
    </section>
   </div>}
  </main>
  <nav className="restaurant-mobile-navigation" aria-label="Atalhos da operação">
   {mobileItems.map(([key,label,Icon])=><button type="button" key={key} aria-label={label} aria-current={tab===key?'page':undefined} onClick={()=>navigate(key)}><Icon size={19}/><span>{mobileShort[key]??label}</span></button>)}
   <button type="button" aria-label="Mais seções" aria-controls="restaurant-navigation" aria-expanded={!sidebarCollapsed} onClick={()=>setSidebarCollapsed(v=>!v)}><PanelLeftOpen size={19}/><span>Mais</span></button>
  </nav>
 </div>;
}
