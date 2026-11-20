import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {BellRing,CheckCircle2,Receipt,UtensilsCrossed,ExternalLink,WifiOff,RefreshCw} from 'lucide-react';
import {api,post,humanError,makeIdempotency,ApiError} from '../shared/api';

type PublicInfo={restaurant:string;logoUrl:string|null;coverUrl:string|null;menuUrl:string|null;table:string;primaryColor:string;accentColor:string;welcomeMessage:string};
type MyRequest={id:string;type:'BILL'|'WAITER';status:'PENDING'|'ATTENDED'|'CLOSED'};
export function Cliente({publicTagId}:{publicTagId:string}){
 const started=useRef(false);const opening=useRef(false);
 const blockedRef=useRef(false),closedRef=useRef(false),metadataSync=useRef(false);
 const [restaurant,setRestaurant]=useState<PublicInfo|null>(null);
 const [requests,setRequests]=useState<MyRequest[]>([]);
 const [error,setError]=useState('');const [busy,setBusy]=useState<string|null>(null);
 const [ready,setReady]=useState(false);const [closed,setClosed]=useState(false);
 const [unavailable,setUnavailable]=useState(false);
 const [online,setOnline]=useState(navigator.onLine);
 async function load(){
  try{const result=await api<{requests:MyRequest[]}>(`/public/tags/${encodeURIComponent(publicTagId)}/requests`);setRequests(result.requests);setError('');}
  catch(e){
   if(e instanceof ApiError&&e.code==='CLIENT_SESSION_TAG_BLOCKED'){
    // Bloqueio temporário não pode ser confundido com liberação definitiva da mesa.
    blockedRef.current=true;closedRef.current=false;opening.current=false;
    setClosed(false);setUnavailable(true);setReady(false);setRequests([]);
    setError('Esta mesa está temporariamente indisponível.');
   }
   else if(e instanceof ApiError&&e.status===410){
    closedRef.current=true;setClosed(true);setReady(false);
    setError('Atendimento encerrado. Aproxime novamente o celular da tag NFC para iniciar uma nova visita.');
   }
   else if(e instanceof ApiError&&e.code==='TABLE_BLOCKED'){blockedRef.current=true;opening.current=false;setUnavailable(true);setReady(false);setError('Esta mesa está temporariamente indisponível.');}
   else setError(humanError(e));
  }
 }
 useEffect(()=>{
  if(started.current)return;started.current=true;
  let mounted=true,metadataReady=false;
  const openWhenVisible=async()=>{
    if(!mounted||!metadataReady||opening.current||document.visibilityState!=='visible')return;
    opening.current=true;
    try{
      await post(`/public/tags/${encodeURIComponent(publicTagId)}/open`,{});
      if(mounted){setReady(true);await load();}
    }catch(e){
     if(mounted){
      if(e instanceof ApiError&&e.code==='TABLE_BLOCKED'){blockedRef.current=true;setUnavailable(true);setReady(false);}
      setError(humanError(e));
     }
     opening.current=false;
    }
  };
  const onVisible=()=>{void openWhenVisible();};
  document.addEventListener('visibilitychange',onVisible);
  (async()=>{
    try{
      // Previews usam apenas GET; o POST ocorre automaticamente na página visível.
      const info=await api<PublicInfo>(`/public/tags/${encodeURIComponent(publicTagId)}`);
      if(!mounted)return;
      setRestaurant(info);metadataReady=true;await openWhenVisible();
    }catch(e){
     if(mounted){
      if(e instanceof ApiError&&e.code==='TABLE_BLOCKED'){blockedRef.current=true;setUnavailable(true);}
      setError(humanError(e));
     }
    }
  })();
  return()=>{mounted=false;document.removeEventListener('visibilitychange',onVisible);};
 },[publicTagId]);
 // Sincroniza disponibilidade e cardápio sem exigir F5; nunca reabre sessão encerrada pela equipe.
 useEffect(()=>{
  let active=true;
  const syncMetadata=async()=>{
   if(!active||!navigator.onLine||document.visibilityState!=='visible'||metadataSync.current||closedRef.current)return;
   metadataSync.current=true;
   try{
    const info=await api<PublicInfo>(`/public/tags/${encodeURIComponent(publicTagId)}`);
    if(!active)return;
    setRestaurant(info);
    if(blockedRef.current&&!closedRef.current&&!opening.current){
     // O bloqueio revogou a sessão anterior. Somente após confirmar a reativação
     // iniciamos outra sessão; nunca fazemos isso após a liberação normal da mesa.
     opening.current=true;
     try{
      await post(`/public/tags/${encodeURIComponent(publicTagId)}/open`,{});
      if(active){
       blockedRef.current=false;
       setUnavailable(false);setClosed(false);setRequests([]);setReady(true);setError('');
       await load();
      }
     }catch(e){
      if(active){
       if(e instanceof ApiError&&e.code==='TABLE_BLOCKED'){blockedRef.current=true;setUnavailable(true);setReady(false);}
       setError(humanError(e));
      }
     }finally{opening.current=false;}
    }
   }catch(e){
    if(!active)return;
    if(e instanceof ApiError&&e.code==='TABLE_BLOCKED'){
     blockedRef.current=true;opening.current=false;
     setUnavailable(true);setReady(false);setError('Esta mesa está temporariamente indisponível.');
    }
    // Falha transitória de rede não invalida sessão existente.
   }finally{metadataSync.current=false;}
  };
  const onResume=()=>void syncMetadata();
  const interval=setInterval(onResume,20_000);
  window.addEventListener('online',onResume);
  document.addEventListener('visibilitychange',onResume);
  return()=>{active=false;clearInterval(interval);window.removeEventListener('online',onResume);document.removeEventListener('visibilitychange',onResume);};
 },[publicTagId]);
 useEffect(()=>{
  const connection=()=>setOnline(navigator.onLine);
  const refresh=()=>{if(document.visibilityState==='visible'&&ready&&navigator.onLine)void load();};
  window.addEventListener('online',connection);window.addEventListener('offline',connection);document.addEventListener('visibilitychange',refresh);
  const interval=setInterval(refresh,12000);
  return()=>{clearInterval(interval);window.removeEventListener('online',connection);window.removeEventListener('offline',connection);document.removeEventListener('visibilitychange',refresh);};
 },[ready]);
 async function request(type:'BILL'|'WAITER'){
  setBusy(type);setError('');
  try{
    await post(`/public/tags/${encodeURIComponent(publicTagId)}/requests`,{type},{'Idempotency-Key':makeIdempotency()});
    await load();
  }catch(e){setError(humanError(e));}finally{setBusy(null);}
 }
 const hasPending=(type:'BILL'|'WAITER')=>requests.some(r=>r.type===type&&r.status==='PENDING');
 const theme={'--restaurant-primary':restaurant?.primaryColor||'#8B0F14','--restaurant-accent':restaurant?.accentColor||'#F4EDE4'} as CSSProperties;
 return <div className="client-app" style={theme}><header className="client-header"><div className="brand"><img src={restaurant?.logoUrl||'/tooru-mark.svg'} alt=""/> <span>{restaurant?.restaurant||'TOORU'}</span></div><span className="header-caption">ATENDIMENTO DIGITAL</span></header>
  {restaurant?.coverUrl&&<div className="client-cover" role="img" aria-label="Imagem de capa do restaurante" style={{backgroundImage:`linear-gradient(0deg,rgba(0,0,0,.12),rgba(0,0,0,.12)),url(${JSON.stringify(restaurant.coverUrl)})`}}/>}
  <main className="client-main"><div className="table-label">SUA MESA</div><div className="table-number">{restaurant?.table||'—'}</div>
   <h1>{restaurant?.welcomeMessage||'Como podemos ajudar?'}</h1><p className="lead">Escolha uma opção abaixo. Nossa equipe receberá seu pedido diretamente.</p>
   {!online&&<div className="notice warning"><WifiOff size={18}/> Sem internet. Aguarde a reconexão antes de solicitar.</div>}
   {error&&<div className="notice error" role="alert">{error}</div>}
   {unavailable?<div className="card centered"><WifiOff size={36}/><h2>Mesa indisponível</h2><p>Assim que o restaurante reativar a tag, esta página será atualizada automaticamente.</p></div>:
   closed?<div className="card centered"><CheckCircle2 size={36}/><h2>Atendimento encerrado</h2><p>Para uma nova visita, aproxime o celular da tag NFC.</p></div>:
   <div className="client-options">
    <button className="service-tile" disabled={!ready||!online||!!busy||hasPending('WAITER')} onClick={()=>request('WAITER')}><span className="service-icon"><BellRing size={30}/></span><strong>Chamar garçom</strong><span>{hasPending('WAITER')?'Solicitação enviada':'Precisando de ajuda? Estamos aqui.'}</span></button>
    <button className="service-tile" disabled={!ready||!online||!!busy||hasPending('BILL')} onClick={()=>request('BILL')}><span className="service-icon"><Receipt size={30}/></span><strong>Pedir a conta</strong><span>{hasPending('BILL')?'Solicitação enviada':'Avise a equipe quando desejar fechar.'}</span></button>
   </div>}
   {!unavailable&&!closed&&restaurant?.menuUrl&&<a className="menu-link" href={restaurant.menuUrl} target="_blank" rel="noopener noreferrer"><UtensilsCrossed size={19}/> Ver cardápio <ExternalLink size={15}/></a>}
   {requests.length>0&&!closed&&<section className="client-status"><div className="section-heading"><h2>Suas solicitações</h2><button className="text-button" onClick={()=>void load()}><RefreshCw size={16}/> Atualizar</button></div>{requests.map(r=><div className="status-line" key={r.id}><span>{r.type==='BILL'?'Conta':'Garçom'}</span><span className={`status-chip ${r.status.toLowerCase()}`}>{r.status==='PENDING'?'Aguardando':r.status==='ATTENDED'?'Atendido':'Encerrado'}</span></div>)}</section>}
   <div className="client-footer">Uma experiência simples, criada pela <strong>TOORU</strong>.</div>
  </main></div>;
}
