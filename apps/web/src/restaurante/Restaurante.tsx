import {useCallback,useEffect,useRef,useState} from 'react';
import {Bell,Check,Clock3,LogOut,RefreshCcw,Settings2,Volume2,VolumeX,Wifi,WifiOff,Download,LockKeyhole,Monitor,DoorOpen} from 'lucide-react';
import {api,post,patch,humanError,localized,ApiError} from '../shared/api';
import {applyRestaurantEvent,parseStreamEvent,shouldRefreshSnapshot,type Dashboard,type Table} from './live';
import {serverClockOffset,waitTimeLabel} from './waitTime';
import {pendingForTable} from './tableWaits';
import {menuViewActive} from './menuActivity';
type Settings={soundEnabled:boolean;soundId:string;sounds:string[]};

function playTone(id:string){
 try{
  const Ctor=window.AudioContext||((window as any).webkitAudioContext as typeof AudioContext);
  if(!Ctor)return;
  const ctx=new Ctor();const osc=ctx.createOscillator();const gain=ctx.createGain();
  osc.type=id==='discreet'?'sine':id==='classic'?'triangle':'sine';osc.frequency.value=id==='classic'?830:id==='discreet'?440:620;
  gain.gain.setValueAtTime(0.0001,ctx.currentTime);gain.gain.exponentialRampToValueAtTime(0.07,ctx.currentTime+0.015);gain.gain.exponentialRampToValueAtTime(0.0001,ctx.currentTime+0.25);
  osc.connect(gain).connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+0.28);osc.onended=()=>void ctx.close();
 }catch{/* Áudio bloqueado pelo navegador: alerta visual continua */}
}
export function Restaurante(){
 const [auth,setAuth]=useState<boolean|null>(null),[slug,setSlug]=useState(''),[password,setPassword]=useState('');
 const [data,setData]=useState<Dashboard|null>(null),[settings,setSettings]=useState<Settings>({soundEnabled:true,soundId:'soft',sounds:['soft','classic','discreet']});
 const [tab,setTab]=useState<'dashboard'|'history'|'settings'|'devices'>('dashboard'),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [actionNotice,setActionNotice]=useState('');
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
 const serverOffsetMs=useRef(0),authGeneration=useRef(0);
 const ws=useRef<WebSocket|null>(null),snapshot=useRef<Dashboard|null>(null),lastSnapshotAt=useRef(0);
 const inFlight=useRef<Promise<void>|null>(null),queuedRefresh=useRef(false),syncTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const audioPrefs=useRef({unlocked:audioUnlocked,enabled:settings.soundEnabled,soundId:settings.soundId});
 useEffect(()=>{audioPrefs.current={unlocked:audioUnlocked,enabled:settings.soundEnabled,soundId:settings.soundId};},[audioUnlocked,settings.soundEnabled,settings.soundId]);
 // Coalescer de snapshots: nunca sobrescrever uma versão mais recente recebida via socket.
 const refresh=useCallback(():Promise<void>=>{
  if(inFlight.current){queuedRefresh.current=true;return inFlight.current;}
  const task=(async()=>{
   const generation=authGeneration.current;
   try{
    const dashboard=await api<Dashboard>('/restaurant/dashboard');
    if(generation!==authGeneration.current)return;
    if(!snapshot.current||dashboard.snapshotVersion>=snapshot.current.snapshotVersion){
     serverOffsetMs.current=serverClockOffset(dashboard.serverTime,Date.now());
     snapshot.current=dashboard;setData(dashboard);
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
 },[]);
 const scheduleSync=useCallback(()=>{
  if(syncTimer.current)return;
  syncTimer.current=setTimeout(()=>{syncTimer.current=null;void refresh();},180);
 },[refresh]);
 useEffect(()=>{void refresh();},[refresh]);
 useEffect(()=>{if(!auth)return;void api<Settings>('/restaurant/settings').then(setSettings).catch(()=>{});},[auth]);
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
     if(result.newRequest&&audioPrefs.current.unlocked&&audioPrefs.current.enabled)playTone(audioPrefs.current.soundId);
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
 },[auth,refresh,scheduleSync]);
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
 async function login(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');try{await post('/auth/login',{restaurantSlug:slug,password});setPassword('');authGeneration.current++;setAuth(true);await refresh();}catch(e){setError(humanError(e));}finally{setBusy(false);}}
 async function logout(){try{await post('/auth/logout',{});}finally{clearPasswordFields();authGeneration.current++;snapshot.current=null;setAuth(false);setData(null);}}
 async function complete(id:string){
  const item=data?.pendingRequests.find(r=>r.id===id);
  if(item?.type==='BILL'&&!confirm('Concluir a conta libera a mesa, encerra os outros chamados pendentes e invalida os acessos NFC anteriores. Confirmar?'))return;
  setBusy(true);setError('');setActionNotice('');
  try{
   const result=await post<{status:string;tableReleased:boolean}>(`/restaurant/requests/${id}/complete`,{});
   await refresh();
   setActionNotice(result.tableReleased?'Conta atendida. Mesa liberada e demais pendências encerradas.':'Chamado atendido.');
  }catch(e){setError(humanError(e));}finally{setBusy(false);}
 }
 async function release(table:Table){const reason=window.prompt(`Motivo da liberação manual da mesa ${table.label}:`,'Atendimento encerrado pela equipe');if(!reason)return;if(!confirm('Liberar a mesa e encerrar TODOS os chamados pendentes?'))return;setBusy(true);setActionNotice('');try{await post(`/restaurant/tables/${table.id}/release`,{reason});await refresh();setActionNotice(`Mesa ${table.label} liberada. Chamados pendentes encerrados e acessos NFC anteriores invalidados.`);}catch(e){setError(humanError(e));}finally{setBusy(false);}}
 async function releaseAllTables(){
  if(busy)return;
  const count=data?.tables.filter(t=>!!t.occupancy_id).length||0;
  setError('');setActionNotice('');
  if(!count){setActionNotice('Não há mesas ocupadas para liberar.');return;}
  if(!window.confirm(`1/2 — Deseja liberar TODAS as ${count} mesas ocupadas deste restaurante?`))return;
  if(!window.confirm('2/2 — ATENÇÃO: esta ação ENCERRARÁ todos os chamados pendentes e INVALIDARÁ as sessões NFC dessas mesas. Confirmar a liberação de TODAS as mesas?'))return;
  setBusy(true);
  try{
   const result=await post<{released:number;tableReleased:boolean}>('/restaurant/tables/release-all',{confirmation:'RELEASE_ALL_TABLES'});
   await refresh();
   setActionNotice(result.released>0?`${result.released} mesa(s) liberada(s). Chamados pendentes encerrados e sessões NFC anteriores invalidadas.`:'Nenhuma mesa ocupada foi encontrada.');
  }catch(e){setError(humanError(e));}finally{setBusy(false);}
 }
 async function loadHistory(){try{const r=await api<{requests:any[]}>(`/restaurant/history?month=${month}`);setHistory(r.requests);setError('');}catch(e){setHistory([]);setError(humanError(e));}}
 async function loadSessions(){try{const r=await api<{sessions:any[];currentSessionId:string}>('/restaurant/sessions');setSessions(r.sessions);setCurrentSession(r.currentSessionId);}catch(e){setError(humanError(e));}}
 async function revokeSession(id:string){
  if(!confirm(id===currentSession?'Encerrar a sessão deste dispositivo?':'Encerrar o acesso deste dispositivo?'))return;
  setBusy(true);setError('');
  try{
   await api(`/restaurant/sessions/${id}`,{method:'DELETE'});
   if(id===currentSession){authGeneration.current++;snapshot.current=null;setData(null);setAuth(false);}
   else await loadSessions();
  }catch(e){setError(humanError(e));}finally{setBusy(false);}
 }
 async function revokeOtherSessions(){
  if(!confirm('Encerrar todas as outras sessões operacionais? Este dispositivo permanecerá conectado.'))return;
  setBusy(true);setError('');
  try{await post('/restaurant/sessions/revoke-others',{});await loadSessions();}
  catch(e){setError(humanError(e));}finally{setBusy(false);}
 }
 async function changePassword(e:React.FormEvent){
  e.preventDefault();
  if(newPassword!==confirmPassword){
   clearPasswordFields();setError('A confirmação da nova senha não confere.');return;
  }
  if(!confirm('Alterar a senha e encerrar TODAS as sessões operacionais, inclusive esta?')){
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
 async function saveSettings(next:Settings){try{await patch('/restaurant/settings',next);setSettings(next);setError('');}catch(e){setError(humanError(e));}}
 if(auth===null)return <div className="loading-app">Carregando painel…</div>;
 if(!auth)return <div className="auth-screen"><div className="auth-card"><div className="brand"><img src="/tooru-mark.svg" alt=""/> TOORU</div><p className="eyebrow">PAINEL DO RESTAURANTE</p><h1>Bem-vindo de volta.</h1><p>Acesse o atendimento da sua equipe em tempo real.</p><form onSubmit={login}><label>Identificador do restaurante<input autoComplete="username" value={slug} onChange={e=>setSlug(e.target.value)} placeholder="ex.: restaurante-centro" required/></label><label>Senha<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required/></label><button className="btn" disabled={busy}>Entrar no painel</button></form>{error&&<div className="notice error">{error}</div>}</div></div>;
 return <div className="portal"><aside className="sidebar"><div className="brand"><img src="/tooru-mark.svg" alt=""/> TOORU</div><div className="sidebar-caption">ATENDIMENTO</div><nav className="nav">{([['dashboard','Visão geral',Monitor],['history','Histórico',Clock3],['settings','Configurações',Settings2],['devices','Dispositivos',LockKeyhole]] as const).map(([key,label,Icon])=><button key={key} className={tab===key?'active':''} onClick={()=>{if(key!=='settings')clearPasswordFields();setTab(key);if(key==='history')void loadHistory();if(key==='devices')void loadSessions();}}><Icon size={19}/>{label}</button>)}</nav><button className="logout" onClick={()=>void logout()}><LogOut size={18}/> Sair</button></aside>
  <main className="portal-main"><div className="portal-top"><div><div className="eyebrow">PAINEL OPERACIONAL</div><h1>{data?.restaurant||'Restaurante'}</h1></div><div className="top-actions"><span className={`connection ${connected?'on':'off'}`}>{connected?<Wifi size={16}/>:<WifiOff size={16}/>} {connected?'Tempo real conectado':'Sem conexão — chamados podem não chegar'}</span><button className="icon-button" title="Atualizar" onClick={()=>void refresh()}><RefreshCcw size={19}/></button></div></div>
  {minutes>0&&minutes<=15&&<div className="notice warning"><Clock3 size={18}/> Sua sessão expira em aproximadamente {minutes} minutos. Será necessário entrar novamente.</div>}
  {error&&<div className="notice error" role="alert">{error}</div>}
  {actionNotice&&<div className="notice success" role="status">{actionNotice}</div>}
  {tab==='dashboard'&&<><div className="stats"><div className="stat"><span>MESAS CADASTRADAS</span><strong>{data?.tables.length||0}</strong></div><div className="stat"><span>OCUPADAS</span><strong>{data?.tables.filter(t=>t.occupancy_id).length||0}</strong></div><div className="stat important"><span>CHAMADOS PENDENTES</span><strong>{data?.pendingRequests.length||0}</strong></div></div>
   <div className="section-heading"><div><div className="eyebrow">ATENDIMENTO AGORA</div><h2>Fila de solicitações</h2></div><button className="text-button" onClick={()=>{setAudioUnlocked(true);playTone(settings.soundId);}}>{audioUnlocked?<Volume2 size={18}/>:<VolumeX size={18}/>} {audioUnlocked?'Som liberado':'Ativar som neste dispositivo'}</button></div>
   <section className="queue">{data?.pendingRequests.length?data.pendingRequests.map(r=><div className={`queue-item ${r.type==='BILL'?'urgent':''}`} key={r.id}><div className="queue-symbol">{r.type==='BILL'?<span>R$</span>:<Bell size={20}/>}</div><div><strong>Mesa {r.table_label}</strong><p>{r.type==='BILL'?'Pedido de conta':'Chamando garçom'} · {localized(r.created_at)} · <span aria-label="Tempo de espera">{waitTimeLabel(r.created_at,clockMs+serverOffsetMs.current)}</span></p></div><button className="btn small" disabled={busy} onClick={()=>void complete(r.id)}><Check size={16}/> Atendido</button></div>):<div className="empty">Tudo tranquilo! Não há chamados pendentes.</div>}</section>
   <div className="section-heading"><div><div className="eyebrow">SALÃO</div><h2>Mesas</h2></div><div className="inline-controls"><span className="legend"> <i className="dot green"/> Livre <i className="dot blue"/> Ocupada <i className="dot red"/> Chamado</span><button type="button" className="btn secondary small danger-action" disabled={busy||!data} onClick={()=>void releaseAllTables()}><DoorOpen size={16}/> Liberar todas as mesas</button></div></div>
   <section className="table-grid">{data?.tables.map(t=><div className={`table-card ${t.pending_count?'has-request':t.occupancy_id?'occupied':'available'}`} key={t.id}><div className="table-top"><span>MESA</span><span className="table-state">{t.status==='BLOCKED'?'Bloqueada':t.pending_count?'Chamado pendente':menuViewActive(t.menu_viewed_at,t.occupancy_id,t.status,t.pending_count,clockMs+serverOffsetMs.current)?'Visualizando cardápio':t.occupancy_id?'Ocupada':'Livre'}</span></div><strong>{t.label}</strong>
    {pendingForTable(t.id,data.pendingRequests).map(r=><p className="hint" key={r.id} aria-label={r.type==='BILL'?'Espera da conta':'Espera do garçom'}>
     {r.type==='BILL'?'Conta':'Garçom'} · {waitTimeLabel(r.created_at,clockMs+serverOffsetMs.current)}
    </p>)}
    <div className="table-actions">{t.occupancy_id?<button disabled={busy} onClick={()=>void release(t)}><DoorOpen size={16}/> Liberar</button>:<span>Aguardando cliente</span>}</div></div>)}</section></>}
  {tab==='history'&&<section className="panel"><div className="eyebrow">CONSULTA MENSAL</div><h2>Histórico de chamados</h2><p>Os chamados encerrados de um mês ficam disponíveis até o dia 4 do mês seguinte. O expurgo começa no dia 5.</p><div className="inline-controls"><input type="month" value={month} onChange={e=>setMonth(e.target.value)}/><button className="btn small" onClick={()=>void loadHistory()}>Consultar</button><a className="btn secondary small" href={`/api/v1/restaurant/history/export.csv?month=${month}`}><Download size={16}/> Exportar CSV</a></div><div className="history-list">{history.map(r=><div className="history-row" key={r.id_chamado}><span>Mesa {r.mesa}</span><span>{r.tipo==='BILL'?'Conta':'Garçom'}</span><span>{r.status==='ATTENDED'?'Atendido':'Encerrado'}</span><span>{localized(r.criado_em)}</span></div>)}{!history.length&&<p className="hint">Nenhum registro nesta consulta.</p>}</div></section>}
  {tab==='settings'&&<><section className="panel"><div className="eyebrow">PREFERÊNCIAS</div><h2>Alertas sonoros</h2><p>O alerta visual estará sempre ativo. O navegador poderá exigir que o som seja liberado em cada dispositivo.</p><label className="toggle"><input type="checkbox" checked={settings.soundEnabled} onChange={e=>void saveSettings({...settings,soundEnabled:e.target.checked})}/> Ativar alertas sonoros</label><label>Som do alerta<select value={settings.soundId} onChange={e=>{void saveSettings({...settings,soundId:e.target.value});playTone(e.target.value);}}><option value="soft">Suave</option><option value="classic">Clássico</option><option value="discreet">Discreto</option></select></label><button className="btn secondary small" onClick={()=>{setAudioUnlocked(true);playTone(settings.soundId);}}>Testar som</button></section>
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
  </main></div>;
}
