import {Fragment,useCallback,useEffect,useRef,useState,type CSSProperties} from 'react';
import {BellRing,ChevronRight,Receipt,BookOpen,ClipboardList,ExternalLink,WifiOff,RefreshCw,Info,Gift,CupSoda,Wifi,ChevronDown} from 'lucide-react';
import {api,post,humanError,makeIdempotency,ApiError} from '../shared/api';
import {serviceStatusMessage,type ServiceType} from './waiterFeedback';
import {ClubSheet} from '../club/ClubSheet';
import {GuestInfoSheet,hasGuestInfo,type PublicGuestInfo} from './GuestInfoSheet';
import {WifiSheet} from './WifiSheet';
/** Informações além do Wi-Fi (o Wi-Fi tem botão próprio). */
const hasOtherGuestInfo=(info:PublicGuestInfo|null|undefined)=>!!info&&hasGuestInfo({...info,wifi:null});
import {QuickRequestSheet,quickOptionId,quickSubId,type QuickPublicItem,type QuickOwnRequest} from './QuickRequestSheet';
import {VerticePublicMenu} from './VerticePublicMenu';
import {BillThankYou} from './BillThankYou';
import {CustomerIdentificationSheet} from './CustomerIdentificationSheet';
import {FloatingBrand,useBrandOffscreen,useFadeUnderBrand} from './FloatingBrand';
import {ClientThemeDecor,themeRootProps,useThemeFont} from './ClientThemeDecor';
import {ClientCover} from './ClientCover';
import type {ClientTheme} from '../../../../services/api/src/clientTheme';
import '../shared/blueGray.css';
import './clienteBlueGray.css';
import './clientHighlight.css';
import './clientGlass.css';
import './clientMotion.css';
import {closeSheetSmoothly} from './sheetMotion';
import {ClientCampaigns,type PublicCampaign} from './ClientCampaigns';
import {useHeroScroll} from './heroScroll';
import {DEFAULT_NFC_BUTTON_ORDER,normalizeNfcButtonOrder,type NfcButtonId} from '../../../../services/api/src/nfcButtonOrder';
import {safeGoogleReviewUrl} from '../../../../services/api/src/googleReview';
import {safeTooruContactUrl} from '../../../../services/api/src/tooruContact';

export type PublicInfo={restaurant:string;logoUrl:string|null;coverUrl:string|null;menuUrl:string|null;table:string;primaryColor:string;accentColor:string;welcomeMessage:string;welcomeSubtitle:string;guestInfo?:PublicGuestInfo;quickItems?:QuickPublicItem[];buttonOrder?:NfcButtonId[];tooruContactUrl?:string|null;identificationEnabled?:boolean;nativeMenuEnabled?:boolean;clubName?:string|null;theme?:ClientTheme|null;campaigns?:PublicCampaign[]};
type MyRequest={id:string;type:ServiceType;status:'PENDING'|'ATTENDED'|'CLOSED'};
type TablePending=Record<ServiceType,boolean>;

/** Marca do restaurante: o logo já pode incorporar o nome na própria arte. */
function ClientIdentity({name,logoUrl}:{name:string;logoUrl:string|null}){
 const [failed,setFailed]=useState(false);
 return <div className="client-experience-brand" aria-label={name}>
  {logoUrl&&!failed
   ?<img src={logoUrl} alt={name} loading="eager" decoding="async" referrerPolicy="no-referrer"
      onError={()=>setFailed(true)}/>
   :<span className="client-experience-wordmark">{name}</span>}
 </div>;
}
export function Cliente({publicTagId,initialInfo}:{publicTagId:string;initialInfo?:Promise<PublicInfo>}){
 // Pedido do proprietário (06/12/2026): a página do cliente segue sempre as cores do restaurante,
 // sem acompanhar o modo claro/escuro do celular.
 const colorScheme='light';
 // Observa o cabeçalho inteiro (logo + "Atendimento digital"): o logo pequeno só aparece quando nada do cabeçalho
 // está mais na tela, para não sobrepor a legenda. Ref de função porque a tela de carregamento não tem cabeçalho.
 const [brandNode,setBrandNode]=useState<HTMLElement|null>(null);
 const brandFloating=useBrandOffscreen(brandNode);
 useFadeUnderBrand(brandFloating);
 const [heroNode,setHeroNode]=useState<HTMLDivElement|null>(null),[swipeHint,setSwipeHint]=useState(false);
 useHeroScroll(heroNode,brandFloating,setSwipeHint);
 const started=useRef(false);const opening=useRef(false);
 const blockedRef=useRef(false),closedRef=useRef(false),metadataSync=useRef(false);
 const loadVersion=useRef(0),sessionGeneration=useRef(0),reviewLookupVersion=useRef(0);
 const billThanksDismissed=useRef(false);
 const identityEnabledRef=useRef(false),identityChecked=useRef(false),identityChecking=useRef(false);
 const [restaurant,setRestaurant]=useState<PublicInfo|null>(null);
 const metadataSignature=useRef('');
 function applyMetadata(info:PublicInfo){
  // O GET continua sem cache e os controles de autorização são reavaliados em cada sincronização.
  // Evita remontar cálculos de tema e decoração quando o conteúdo não mudou.
  const signature=JSON.stringify(info);
  if(metadataSignature.current!==signature){metadataSignature.current=signature;setRestaurant(info);}
 }
 // Tema sugerido por IA e aplicado no Admin (06/12/2026): fonte carregada uma vez; só aparência.
 useThemeFont(restaurant?.theme);
 const [requests,setRequests]=useState<MyRequest[]>([]);
 const [tablePending,setTablePending]=useState<TablePending>({WAITER:false,BILL:false});
 const [feedback,setFeedback]=useState<Partial<Record<ServiceType,string>>>({});
 const [statusKnown,setStatusKnown]=useState(false);
 const [error,setError]=useState('');const [busy,setBusy]=useState<string|null>(null);
 const [ready,setReady]=useState(false);const [closed,setClosed]=useState(false);
 const [billThankYouOpen,setBillThankYouOpen]=useState(false);
 const [identityOpen,setIdentityOpen]=useState(false),[identityBusy,setIdentityBusy]=useState(false),[identityError,setIdentityError]=useState(''),[identityNotice,setIdentityNotice]=useState('');
  const [reviewUrl,setReviewUrl]=useState<string|null>(null),[survey,setSurvey]=useState<{answered:boolean}|null>(null);
 const [unavailable,setUnavailable]=useState(false);
 const [online,setOnline]=useState(navigator.onLine);
 const [initialLoading,setInitialLoading]=useState(true);
 const [guestOpen,setGuestOpen]=useState(false),[quickOpen,setQuickOpen]=useState(false);
 const [nativeMenuOpen,setNativeMenuOpen]=useState(false);
 const [clubOpen,setClubOpen]=useState(false);
 const closeClub=useCallback(()=>closeSheetSmoothly(()=>setClubOpen(false)),[]);
 const closeGuestInfo=useCallback(()=>closeSheetSmoothly(()=>setGuestOpen(false)),[]);
 const [wifiOpen,setWifiOpen]=useState(false),closeWifi=useCallback(()=>closeSheetSmoothly(()=>setWifiOpen(false)),[]);
 const closeQuickRequests=useCallback(()=>closeSheetSmoothly(()=>setQuickOpen(false)),[]);
 const [optionsFor,setOptionsFor]=useState<string|null>(null),closeQuickOptions=useCallback(()=>closeSheetSmoothly(()=>{setOptionsFor(null);setSubFor(null);setQuickQty({});}),[]);
 // Subgrupo aberto dentro do botão próprio (índice da opção); fechar volta para a lista de opções.
 const [subFor,setSubFor]=useState<number|null>(null),closeSubOptions=useCallback(()=>closeSheetSmoothly(()=>setSubFor(null)),[]);
 const closeNativeMenu=useCallback(()=>closeSheetSmoothly(()=>setNativeMenuOpen(false)),[]);
 const quickCatalogRef=useRef<QuickPublicItem[]>([]),quickLoadVersion=useRef(0);
 /** E6: interesse em produto do cardápio ou campanha também usa a fila de pedidos rápidos. */
 const interestRef=useRef(false);
 const [quickRequests,setQuickRequests]=useState<QuickOwnRequest[]>([]);
 const [quickPending,setQuickPending]=useState<string[]>([]);
 // Quantidade nas opções do botão próprio (07/12/2026): quanto já foi pedido e quantas unidades vão no próximo toque.
 const [pendingQuantities,setPendingQuantities]=useState<Record<string,number>>({}),[quickQty,setQuickQty]=useState<Record<string,number>>({});
 const [quickStatusKnown,setQuickStatusKnown]=useState(false);
 useEffect(()=>{if(closed||unavailable){setGuestOpen(false);setQuickOpen(false);setNativeMenuOpen(false);setClubOpen(false);setIdentityOpen(false);setQuickPending([]);setQuickRequests([]);setQuickStatusKnown(false);}},[closed,unavailable]);
 async function checkIdentification(){
  if(!identityEnabledRef.current||identityChecked.current||identityChecking.current||closedRef.current||blockedRef.current||!navigator.onLine)return;
  identityChecking.current=true;
  const generation=sessionGeneration.current;
  try{
   const response=await api<{enabled:boolean;completed:boolean;identified:boolean}>(`/public/tags/${encodeURIComponent(publicTagId)}/identification`);
   if(generation!==sessionGeneration.current||closedRef.current||blockedRef.current)return;
   identityChecked.current=true;
   if(response.enabled&&!response.completed)setIdentityOpen(true);
   else setIdentityOpen(false);
  }catch{/* Falha no perfil nunca impede solicitar atendimento. Pode reconsultar ao reconectar. */}
  finally{identityChecking.current=false;}
 }
 const skipIdentification=useCallback(()=>{
  setIdentityOpen(false);setIdentityError('');identityChecked.current=true;
  // Ignorar o formulário nunca pode bloquear o atendimento.
  void post(`/public/tags/${encodeURIComponent(publicTagId)}/identification`,{action:'SKIP'}).catch(()=>{});
 },[publicTagId]);
 async function submitIdentification(name:string,phone:string){
  if(identityBusy)return;
  setIdentityBusy(true);setIdentityError('');
  try{
   const response=await post<{identified:boolean}>(`/public/tags/${encodeURIComponent(publicTagId)}/identification`,{action:'IDENTIFY',name,phone});
   if(!response.identified){setIdentityOpen(false);return;}
   setIdentityOpen(false);identityChecked.current=true;setIdentityNotice('Obrigado, '+name.trim().split(/\s+/)[0]+'!');
  }catch(e){
   if(e instanceof ApiError&&e.code==='INVALID_CUSTOMER_IDENTITY')setIdentityError('Revise o nome e o número de telefone.');
   else if(e instanceof ApiError&&['CUSTOMER_VISIT_EXPIRED','CLIENT_SESSION_REVOKED'].includes(e.code)){
    setIdentityOpen(false);identityChecked.current=true;
   }else setIdentityError(humanError(e));
  }finally{setIdentityBusy(false);}
 }
 async function loadQuick(){
  if(!quickCatalogRef.current.length&&!interestRef.current){setQuickStatusKnown(true);setQuickPending([]);setQuickRequests([]);return;}
  const version=++quickLoadVersion.current,generation=sessionGeneration.current;
  try{
   const result=await api<{requests:QuickOwnRequest[];pendingItems:string[];pendingQuantities?:Record<string,number>}>(`/public/tags/${encodeURIComponent(publicTagId)}/quick-requests`);
   if(version!==quickLoadVersion.current||generation!==sessionGeneration.current)return;
   if(!Array.isArray(result.pendingItems)||!Array.isArray(result.requests))throw Error('INVALID_QUICK_RESPONSE');
   setQuickPending(result.pendingItems);setPendingQuantities(result.pendingQuantities&&typeof result.pendingQuantities==='object'?result.pendingQuantities:{});setQuickRequests(result.requests);setQuickStatusKnown(true);
  }catch{
   if(version!==quickLoadVersion.current||generation!==sessionGeneration.current)return;
   setQuickStatusKnown(false);
  }
 }
 
  // Lê apenas um eventual convite da sessão já REVOGADA por conta concluída.
  // Nunca chama /open novamente; GET não concede permissões operacionais.
  async function loadAfterVisit(){
   const version=++reviewLookupVersion.current,generation=sessionGeneration.current;
   try{
    const result=await api<{eligible:boolean;reviewUrl:string|null}>(`/public/tags/${encodeURIComponent(publicTagId)}/after-visit`);
    if(version!==reviewLookupVersion.current||generation!==sessionGeneration.current)return;
    setReviewUrl(result.eligible&&typeof result.reviewUrl==='string'&&safeGoogleReviewUrl(result.reviewUrl)?result.reviewUrl:null);
   }catch{
    if(version===reviewLookupVersion.current&&generation===sessionGeneration.current)setReviewUrl(null);
   }
  }
async function load(){
  const version=++loadVersion.current,generation=sessionGeneration.current;
  try{
   const result=await api<{requests:MyRequest[];tablePending:TablePending;reviewUrl?:string|null;survey?:{answered:boolean}|null}>(`/public/tags/${encodeURIComponent(publicTagId)}/requests`);
   if(version!==loadVersion.current||generation!==sessionGeneration.current||closedRef.current)return;
   if(!result.tablePending||typeof result.tablePending.WAITER!=='boolean'||typeof result.tablePending.BILL!=='boolean'){
    setStatusKnown(false);setError('Não foi possível consultar as solicitações desta mesa.');return;
   }
   setRequests(result.requests);setTablePending(result.tablePending);setStatusKnown(true);
   const ownsPendingBill=Array.isArray(result.requests)&&result.requests.some(item=>item.type==='BILL'&&item.status==='PENDING');
   // Resolver o link na mesma resposta que autoriza o agradecimento.
   // Ordem de estado preservada: primeiro o conteúdo, depois a tela animada.
   setReviewUrl(ownsPendingBill&&result.reviewUrl&&safeGoogleReviewUrl(result.reviewUrl)?result.reviewUrl:null);
   setSurvey(ownsPendingBill&&result.survey&&typeof result.survey.answered==='boolean'?{answered:result.survey.answered}:null);
   if(ownsPendingBill&&!billThanksDismissed.current)setBillThankYouOpen(true);
   setFeedback(previous=>({
    WAITER:result.tablePending.WAITER?previous.WAITER:undefined,
    BILL:result.tablePending.BILL?previous.BILL:undefined
   }));
   setError('');void loadQuick();
  }
  catch(e){
   if(version!==loadVersion.current||generation!==sessionGeneration.current)return;
   setStatusKnown(false);
   if(e instanceof ApiError&&e.code==='CLIENT_SESSION_TAG_BLOCKED'){
    // Bloqueio temporário não pode ser confundido com liberação definitiva da mesa.
    blockedRef.current=true;closedRef.current=false;opening.current=false;
    setClosed(false);setUnavailable(true);setReady(false);setIdentityOpen(false);setRequests([]);setTablePending({WAITER:false,BILL:false});setFeedback({});setStatusKnown(false);
    setError('Esta mesa está temporariamente indisponível.');
   }
   else if(e instanceof ApiError&&e.status===410){
    closedRef.current=true;setClosed(true);setReady(false);setIdentityOpen(false);setTablePending({WAITER:false,BILL:false});setFeedback({});setStatusKnown(false);
     setReviewUrl(null);setBillThankYouOpen(false);
     void loadAfterVisit();
    setError('Atendimento encerrado. Aproxime novamente o celular da tag NFC para iniciar uma nova visita.');
   }
   else if(e instanceof ApiError&&e.code==='TABLE_BLOCKED'){blockedRef.current=true;closedRef.current=false;opening.current=false;setUnavailable(true);setReady(false);setTablePending({WAITER:false,BILL:false});setFeedback({});setStatusKnown(false);setError('Esta mesa está temporariamente indisponível.');}
   else setError(humanError(e));
  }
 }
 useEffect(()=>{
  if(started.current)return;started.current=true;
  let mounted=true,metadataReady=false,initialOpened=false;
  const openWhenVisible=async()=>{
    if(!mounted||!metadataReady||initialOpened||opening.current||document.visibilityState!=='visible')return;
    opening.current=true;
    try{
      await post(`/public/tags/${encodeURIComponent(publicTagId)}/open`,{});
      if(mounted){
       initialOpened=true;blockedRef.current=false;closedRef.current=false;sessionGeneration.current++;identityChecked.current=false;setIdentityOpen(false);setIdentityNotice('');reviewLookupVersion.current++;setReviewUrl(null);billThanksDismissed.current=false;setBillThankYouOpen(false);setSurvey(null);
       setUnavailable(false);setClosed(false);setReady(true);setStatusKnown(false);setError('');
       await load();setInitialLoading(false);void checkIdentification();
      }
    }catch(e){
     if(mounted){
      if(e instanceof ApiError&&e.code==='TABLE_BLOCKED'){initialOpened=true;blockedRef.current=true;closedRef.current=false;setUnavailable(true);setReady(false);}
      setError(humanError(e));setInitialLoading(false);
     }
    }finally{
     // Nao deixar a abertura marcada como pendente: ela impede recuperacao apos suspensao.
     opening.current=false;
    }
  };
  const onVisible=()=>{void openWhenVisible();};
  document.addEventListener('visibilitychange',onVisible);
  (async()=>{
    try{
      // Previews usam apenas GET; o POST ocorre automaticamente na página visível.
      const info=await (initialInfo??api<PublicInfo>(`/public/tags/${encodeURIComponent(publicTagId)}`));
      if(!mounted)return;
      quickCatalogRef.current=info.quickItems||[];interestRef.current=!!info.nativeMenuEnabled||!!info.campaigns?.some(c=>c.interest);
      identityEnabledRef.current=!!info.identificationEnabled;
      applyMetadata(info);metadataReady=true;await openWhenVisible();
    }catch(e){
     if(mounted){
      if(e instanceof ApiError&&e.code==='TABLE_BLOCKED'){blockedRef.current=true;setUnavailable(true);}
      setError(humanError(e));setInitialLoading(false);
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
    quickCatalogRef.current=info.quickItems||[];interestRef.current=!!info.nativeMenuEnabled||!!info.campaigns?.some(c=>c.interest);
    identityEnabledRef.current=!!info.identificationEnabled;
    if(!identityEnabledRef.current)setIdentityOpen(false);
    applyMetadata(info);
    if(identityEnabledRef.current&&sessionGeneration.current>0&&!opening.current&&!closedRef.current&&!blockedRef.current)void checkIdentification();
    if(blockedRef.current&&!closedRef.current&&!opening.current){
     // O bloqueio revogou a sessão anterior. Somente após confirmar a reativação
     // iniciamos outra sessão; nunca fazemos isso após a liberação normal da mesa.
     opening.current=true;
     try{
      await post(`/public/tags/${encodeURIComponent(publicTagId)}/open`,{});
      if(active){
       blockedRef.current=false;closedRef.current=false;sessionGeneration.current++;identityChecked.current=false;setIdentityOpen(false);setIdentityNotice('');reviewLookupVersion.current++;setReviewUrl(null);billThanksDismissed.current=false;setBillThankYouOpen(false);setSurvey(null);
       setUnavailable(false);setClosed(false);setRequests([]);setTablePending({WAITER:false,BILL:false});setFeedback({});setStatusKnown(false);
       setReady(true);setError('');
       await load();void checkIdentification();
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
  // Frequência normal preservada (20s); durante bloqueio testar recuperação a cada 10s.
  const interval=setInterval(onResume,20_000);
  const blockedInterval=setInterval(()=>{if(blockedRef.current)onResume();},10_000);
  window.addEventListener('online',onResume);
  document.addEventListener('visibilitychange',onResume);
  return()=>{active=false;clearInterval(interval);clearInterval(blockedInterval);window.removeEventListener('online',onResume);document.removeEventListener('visibilitychange',onResume);};
 },[publicTagId]);
 useEffect(()=>{
  const connection=()=>setOnline(navigator.onLine);
  const refresh=()=>{if(document.visibilityState==='visible'&&ready&&navigator.onLine)void load();};
  window.addEventListener('online',connection);window.addEventListener('offline',connection);document.addEventListener('visibilitychange',refresh);
  const interval=setInterval(refresh,10_000);
  return()=>{clearInterval(interval);window.removeEventListener('online',connection);window.removeEventListener('offline',connection);document.removeEventListener('visibilitychange',refresh);};
 },[ready]);
 // UX8 (07/12/2026): "Pedir a Conta" espera 5 s no próprio celular; tocar de novo nesse tempo desfaz. O servidor não muda.
 const [billCountdown,setBillCountdown]=useState<number|null>(null);
 useEffect(()=>{
  if(billCountdown===null)return;
  if(billCountdown<=0){setBillCountdown(null);void request('BILL');return;}
  const timer=setTimeout(()=>setBillCountdown(n=>n===null?null:n-1),1000);
  return()=>clearTimeout(timer);
 },[billCountdown]);
 function toggleBill(){
  if(billCountdown!==null){setBillCountdown(null);return;}
  if(!ready||!online||busy||!statusKnown||tablePending.BILL)return;
  setError('');setBillCountdown(5);
 }
 async function request(type:ServiceType){
  // UI bloqueia preventivamente; D1 continua deduplicando cliques concorrentes.
  if(!ready||!online||busy||!statusKnown||tablePending[type])return;
  setBusy(type);setError('');
  try{
    const result=await post<{sharedOperationalRequest:boolean}>(`/public/tags/${encodeURIComponent(publicTagId)}/requests`,{type},{'Idempotency-Key':makeIdempotency()});
    // Só o POST confirmado da conta aciona o agradecimento.
    // A sessão e os chamados permanecem ativos até a equipe efetivamente encerrar.
    if(type==='BILL'){
     billThanksDismissed.current=false;
     setGuestOpen(false);setQuickOpen(false);
     // Aguarda link + status do próprio BILL; ambos entram na MESMA renderização.
     // Não aguarda a equipe concluir a conta e não reabre a mesa.
     await load();
    }else await load();
    setFeedback(previous=>({...previous,[type]:serviceStatusMessage(type,true,!result.sharedOperationalRequest)}));
  }catch(e){setError(humanError(e));}finally{setBusy(null);}
 }
 async function requestQuick(itemId:string,option?:string,sub?:string){
  const item=quickCatalogRef.current.find(i=>i.id===itemId),index=option===undefined?-1:item?.options?.indexOf(option)??-1;
  const subIndex=sub===undefined||index<0?-1:item?.suboptions?.[index]?.indexOf(sub)??-1;
  const key=option===undefined?itemId:sub===undefined?quickOptionId(itemId,index):quickSubId(itemId,index,subIndex);
  // Opção do botão próprio pode ser pedida de novo: o servidor soma a quantidade no mesmo chamado da mesa.
  if(!ready||!online||busy||!quickStatusKnown||option===undefined&&quickPending.includes(key)||!item||option!==undefined&&index<0||sub!==undefined&&subIndex<0)return;
  const quantity=option===undefined?1:(quickQty[key]??1);
  setBusy(key);setError('');
  try{
   const extra=quantity>1?{quantity}:{};
   await post(`/public/tags/${encodeURIComponent(publicTagId)}/quick-requests`,option===undefined?{itemId}:sub===undefined?{itemId,option,...extra}:{itemId,option,sub,...extra},{'Idempotency-Key':makeIdempotency()});
   setQuickQty(prev=>({...prev,[key]:1}));
   await loadQuick();
  }catch(e){setError(humanError(e));}finally{setBusy(null);}
 }
 /** "Quero aproveitar" (campanha) e "Tenho interesse" (cardápio): chamado para a equipe, sem preço nem pedido. */
 async function sendSurvey(rating:number,tags:string[]){
  try{await post(`/public/tags/${encodeURIComponent(publicTagId)}/satisfaction`,{rating,tags});}
  catch(e){throw new Error(humanError(e));}
  setSurvey({answered:true});
 }
 async function requestInterest(itemId:string){
  if(!ready||!online||busy||!quickStatusKnown||quickPending.includes(itemId))return;
  setBusy(itemId);setError('');
  try{
   await post(`/public/tags/${encodeURIComponent(publicTagId)}/quick-requests`,{itemId},{'Idempotency-Key':makeIdempotency()});
   await loadQuick();
  }catch(e){setError(humanError(e));}finally{setBusy(null);}
 }
 const hasPending=(type:ServiceType)=>requests.some(r=>r.type===type&&r.status==='PENDING');
 // Renderizar na ordem real do DOM preserva navegação por teclado e leitor de tela.
 const buttonOrder=normalizeNfcButtonOrder(restaurant?.buttonOrder)??[...DEFAULT_NFC_BUTTON_ORDER];
 const theme={'--restaurant-primary':restaurant?.primaryColor||'#8B0F14','--restaurant-accent':restaurant?.accentColor||'#F4EDE4'} as CSSProperties;
 const restaurantName=restaurant?.restaurant||'Restaurante';
 const themed=themeRootProps(restaurant?.theme,!!restaurant?.coverUrl);
 // UX19: a marca e a capa não dependem do POST /open nem da consulta de chamados.
 // Nenhuma ação que depende da sessão é liberada durante a inicialização.
 const interactive=ready&&!initialLoading&&!closed&&!unavailable;
 if(initialLoading&&!restaurant)return <div className="client-app client-experience client-loading" data-ui="blue-gray" data-ui-theme={colorScheme} role="status" aria-live="polite" aria-label="Preparando atendimento do restaurante">
  <div className="client-experience-overlay" aria-hidden="true"/>
  <div className="client-experience-surface">
   <div className="client-skeleton client-skeleton-logo" aria-hidden="true"/>
   <div className="client-skeleton client-skeleton-chip" aria-hidden="true"/>
   <div className="client-skeleton client-skeleton-heading" aria-hidden="true"/>
   <div className="client-skeleton client-skeleton-description" aria-hidden="true"/>
   <div className="client-skeleton client-skeleton-description short" aria-hidden="true"/>
   <div className="client-skeleton-actions" aria-hidden="true">
    <div className="client-skeleton client-skeleton-action"/>
    <div className="client-skeleton client-skeleton-action"/>
    <div className="client-skeleton client-skeleton-action"/>
   </div>
   <span className="client-skeleton-caption">Preparando sua experiência…</span>
  </div>
 </div>;
 if(!restaurant)return <div className="client-app client-experience client-load-error" data-ui="blue-gray" data-ui-theme={colorScheme}>
  <main className="client-load-error-content" role="alert">
   <img src="/tooru-mark.svg" alt="" width={44} height={44}/>
   <h1>{unavailable?'Mesa indisponível':'Não foi possível abrir a mesa'}</h1>
   <p>{unavailable?'Esta mesa está temporariamente indisponível. Tente novamente após a reativação.':error||'Confira sua conexão e tente novamente.'}</p>
   <button type="button" onClick={()=>window.location.reload()}><RefreshCw size={17}/> Tentar novamente</button>
  </main>
 </div>;
 return <div className="client-app client-experience" style={{...theme,...themed.style}} {...themed.attrs} data-ui="blue-gray" data-ui-theme={colorScheme} data-cover={restaurant?.coverUrl?'full':undefined} data-brand-floating={brandFloating?'true':'false'}>
  <ClientCover key={restaurant.coverUrl??'sem-capa'} src={restaurant.coverUrl}/>
  <div className="client-experience-overlay" aria-hidden="true"/>
  <ClientThemeDecor theme={restaurant?.theme}/>
  <FloatingBrand key={`flutuante-${restaurant?.logoUrl??'sem-logo'}`} name={restaurantName} logoUrl={restaurant?.logoUrl??null} visible={brandFloating}/>
  <div className="client-experience-surface">
   <header className="client-experience-header" ref={setBrandNode}>
    <ClientIdentity key={restaurant?.logoUrl??'sem-logo'} name={restaurantName} logoUrl={restaurant?.logoUrl??null}/>
    <span className="client-experience-caption">ATENDIMENTO DIGITAL</span>
   </header>
   <main className="client-experience-main" id="client-main">
    {!closed&&!billThankYouOpen&&<section className="client-experience-intro" aria-labelledby="client-welcome">
     <span className="client-table-chip">MESA {restaurant?.table||'—'}</span>
     <h1 id="client-welcome">{restaurant?.welcomeMessage||'Como podemos ajudar?'}</h1>
     {restaurant.welcomeSubtitle?.trim()&&<p className="client-experience-lead">{restaurant.welcomeSubtitle}</p>}
    </section>}
    {initialLoading&&online&&!unavailable&&!closed&&<div className="notice client-experience-notice" role="status" aria-live="polite">Conectando à sua mesa…</div>}
    {!initialLoading&&!ready&&!unavailable&&!closed&&error&&<button type="button" className="client-action client-action-light" onClick={()=>window.location.reload()}>Tentar novamente</button>}
    {!online&&<div className="notice warning client-experience-notice" role="status"><WifiOff size={18}/> Sem internet. Aguarde a reconexão antes de solicitar.</div>}
    {error&&<div className="notice error client-experience-notice" role="alert">{error}</div>}
    {identityNotice&&<div className="notice success client-experience-notice" role="status">{identityNotice}</div>}
    {unavailable?<div className="card centered client-experience-state" role="status"><WifiOff size={32}/><h2>Mesa indisponível</h2><p>Assim que o restaurante reativar a tag, esta página será atualizada automaticamente.</p></div>:
     closed?<BillThankYou restaurantName={restaurantName} reviewUrl={reviewUrl} completed/>:
     billThankYouOpen?<BillThankYou restaurantName={restaurantName} reviewUrl={reviewUrl} completed={false} survey={survey} onSurvey={sendSurvey} onReturn={()=>{billThanksDismissed.current=true;setBillThankYouOpen(false);}}/>:
     <>
      {(!!restaurant.campaigns?.length||!!restaurant.guestInfo?.highlight)&&<div className="client-hero" ref={setHeroNode}>
       {!!restaurant.campaigns?.length&&<ClientCampaigns campaigns={restaurant.campaigns} pendingItems={quickPending} busy={busy}
         disabled={!interactive||!online||!quickStatusKnown} onInterest={id=>void requestInterest(id)}/>}
       {restaurant.guestInfo?.highlight&&<section className="client-highlight" aria-labelledby="client-highlight-title">
        {restaurant.guestInfo.highlight.photoUrl&&<HighlightPhoto key={restaurant.guestInfo.highlight.photoUrl} src={restaurant.guestInfo.highlight.photoUrl}/>}
        <span className="client-highlight-kicker">DESTAQUE DA CASA</span>
        <h2 id="client-highlight-title">{restaurant.guestInfo.highlight.title}</h2>
        {restaurant.guestInfo.highlight.subtitle&&<p>{restaurant.guestInfo.highlight.subtitle}</p>}
       </section>}
      </div>}
      <div className={'client-swipe-hint'+(swipeHint?'':' is-hidden')} aria-hidden="true"><span>Deslize para ver as opções</span><ChevronDown size={14}/></div>
      <div className="client-experience-actions" aria-label="Opções de atendimento">
       {buttonOrder.map(action=>{
        if(action==='MENU')return <Fragment key={action}>{restaurant.nativeMenuEnabled&&<button type="button"
          className="menu-link client-action client-action-light" data-action="menu" disabled={!interactive}
          onClick={()=>{
           setNativeMenuOpen(true);
           if(interactive&&online)void post(`/public/tags/${encodeURIComponent(publicTagId)}/menu-view`,{}).catch(()=>{});
          }} aria-haspopup="dialog" aria-expanded={nativeMenuOpen}>
          <span className="client-action-icon"><BookOpen size={28} aria-hidden="true"/></span>
          <span className="client-action-copy"><strong>{restaurant.menuUrl?'Cardápio Orquestra':'Ver Cardápio'}</strong><small>Veja nossos produtos e disponibilidade.</small></span>
          <ChevronRight size={18} className="client-action-chevron" aria-hidden="true"/>
         </button>}
         {restaurant.menuUrl&&<a className="menu-link client-action client-action-light" data-action="menu" href={initialLoading?undefined:restaurant.menuUrl} aria-disabled={initialLoading||undefined} tabIndex={initialLoading?-1:undefined}
         target="_blank" rel="noopener noreferrer"
         onClick={event=>{if(initialLoading){event.preventDefault();return;}if(interactive&&online)void post(`/public/tags/${encodeURIComponent(publicTagId)}/menu-view`,{}).catch(()=>{/* cardápio continua disponível mesmo se o registro de atividade falhar */});}}>
         <span className="client-action-icon"><BookOpen size={28} aria-hidden="true"/></span>
         <span className="client-action-copy"><strong>{restaurant.nativeMenuEnabled?'Cardápio externo':'Ver Cardápio'}</strong><small>Conheça nossos pratos, bebidas e sobremesas.</small></span>
         <ExternalLink size={18} className="client-action-chevron" aria-hidden="true"/>
        </a>}</Fragment>;
        if(action==='WAITER')return <button type="button" key={action} className="service-tile client-action client-action-primary" data-action="waiter"
         disabled={!interactive||!online||!!busy||!statusKnown||tablePending.WAITER||hasPending('WAITER')}
         onClick={()=>request('WAITER')}>
         <span className="client-action-icon"><BellRing size={28} aria-hidden="true"/></span>
         <span className="client-action-copy"><strong>Chamar Garçom</strong><small>{busy==='WAITER'?'Enviando solicitação…':hasPending('WAITER')?'Solicitação enviada':tablePending.WAITER?'Garçom já solicitado por esta mesa':!statusKnown?'Consultando solicitações…':'Solicite atendimento na sua mesa.'}</small></span>
         <ChevronRight size={21} className="client-action-chevron" aria-hidden="true"/>
        </button>;
        if(action==='BILL')return <button type="button" key={action} className="service-tile client-action client-action-light" data-action="bill"
         disabled={!interactive||!online||!!busy||!statusKnown||tablePending.BILL||hasPending('BILL')}
         onClick={toggleBill} aria-live="polite">
         <span className="client-action-icon"><Receipt size={28} aria-hidden="true"/></span>
         <span className="client-action-copy"><strong>{billCountdown!==null?'Desfazer':'Pedir a Conta'}</strong><small>{billCountdown!==null?`Enviando em ${billCountdown} s. Toque para desfazer.`:busy==='BILL'?'Enviando solicitação…':hasPending('BILL')?'Solicitação enviada':tablePending.BILL?'Conta já solicitada por esta mesa':!statusKnown?'Consultando solicitações…':'Solicite o fechamento da sua conta.'}</small></span>
         <ChevronRight size={21} className="client-action-chevron" aria-hidden="true"/>
        </button>;
        if(action==='QUICK'&&restaurant.quickItems?.some(i=>i.featured))return <Fragment key={action}>
         {restaurant.quickItems.filter(i=>i.featured).map(item=>item.options?.length
          ?<button type="button" key={item.id} className="service-tile client-action client-action-light client-action-featured"
           disabled={!interactive} onClick={()=>{setSubFor(null);setOptionsFor(item.id);}} aria-haspopup="dialog" aria-expanded={optionsFor===item.id}>
           <span className="client-action-icon"><CupSoda size={28} aria-hidden="true"/></span>
           <span className="client-action-copy"><strong>{item.label}</strong><small>{quickPending.some(id=>id.startsWith(item.id+'.o'))?'Solicitação enviada. Toque para ver as opções.':'Escolha a opção e a equipe traz para você.'}</small></span>
           <ChevronRight size={21} className="client-action-chevron" aria-hidden="true"/>
          </button>
          :<button type="button" key={item.id} className="service-tile client-action client-action-light client-action-featured"
          disabled={!interactive||!online||!!busy||!quickStatusKnown||quickPending.includes(item.id)} onClick={()=>void requestQuick(item.id)}>
          <span className="client-action-icon"><CupSoda size={28} aria-hidden="true"/></span>
          <span className="client-action-copy"><strong>{item.label}</strong><small>{busy===item.id?'Enviando solicitação…':quickPending.includes(item.id)?'Solicitação enviada':!quickStatusKnown?'Consultando solicitações…':'Toque e a equipe traz para você.'}</small></span>
          <ChevronRight size={21} className="client-action-chevron" aria-hidden="true"/>
         </button>)}
         {restaurant.quickItems.some(i=>!i.featured)&&<button type="button" className="service-tile client-action client-action-light"
          disabled={!interactive} onClick={()=>setQuickOpen(true)} aria-haspopup="dialog" aria-expanded={quickOpen}>
          <span className="client-action-icon"><ClipboardList size={28} aria-hidden="true"/></span>
          <span className="client-action-copy"><strong>Solicitações rápidas</strong><small>Peça água, guardanapos e outros itens à equipe.</small></span>
          <ChevronRight size={21} className="client-action-chevron" aria-hidden="true"/>
         </button>}
        </Fragment>;
        if(action==='QUICK')return restaurant.quickItems?.length?<button type="button" key={action} className="service-tile client-action client-action-light"
         disabled={!interactive} onClick={()=>setQuickOpen(true)}
         aria-haspopup="dialog" aria-expanded={quickOpen}>
         <span className="client-action-icon"><ClipboardList size={28} aria-hidden="true"/></span>
         <span className="client-action-copy"><strong>Solicitações rápidas</strong><small>Peça água, guardanapos e outros itens à equipe.</small></span>
         <ChevronRight size={21} className="client-action-chevron" aria-hidden="true"/>
        </button>:null;
        return null;
       })}
       {restaurant.clubName&&<button type="button" className="service-tile client-action client-action-light client-action-club" disabled={!interactive}
        onClick={()=>setClubOpen(true)} aria-haspopup="dialog" aria-expanded={clubOpen}>
        <span className="client-action-icon"><Gift size={28} aria-hidden="true"/></span>
        <span className="client-action-copy"><strong>{restaurant.clubName}</strong><small>Veja seus pontos e recompensas.</small></span>
        <ChevronRight size={21} className="client-action-chevron" aria-hidden="true"/>
       </button>}
      </div>
      {/* Fim da página: Wi-Fi e Informações lado a lado (pedido do proprietário, 06/12/2026). */}
      {interactive&&(restaurant.guestInfo?.wifi||hasOtherGuestInfo(restaurant.guestInfo))&&<div className={'client-bottom-row'+(restaurant.guestInfo?.wifi&&hasOtherGuestInfo(restaurant.guestInfo)?'':' is-single')}>
       {restaurant.guestInfo?.wifi&&<button type="button" className="client-guest-launch client-wifi-launch" onClick={()=>setWifiOpen(true)}
        aria-haspopup="dialog" aria-expanded={wifiOpen}>
        <span className="client-bottom-icon"><Wifi size={22} aria-hidden="true"/></span>
        <span className="client-bottom-copy"><strong>Wi-Fi</strong><small>{restaurant.guestInfo.wifi.password?'Copie a senha e conecte':'Veja como conectar'}</small></span>
       </button>}
       {hasOtherGuestInfo(restaurant.guestInfo)&&<button type="button" className="client-guest-launch" onClick={()=>setGuestOpen(true)}
        aria-haspopup="dialog" aria-expanded={guestOpen}>
        <span className="client-bottom-icon"><Info size={22} aria-hidden="true"/></span>
        <span className="client-bottom-copy"><strong>Informações</strong><small>e redes sociais</small></span>
       </button>}
      </div>}
      {interactive&&requests.some(r=>r.type==='BILL'&&r.status==='PENDING')&&<button type="button" className="client-farewell-reopen" onClick={()=>{billThanksDismissed.current=false;setBillThankYouOpen(true);}}>Rever agradecimento e avaliação</button>}
      {interactive&&statusKnown&&(['WAITER','BILL'] as const).filter(type=>tablePending[type]).map(type=>
       <div className="notice success client-experience-notice" role="status" key={type}>
        {serviceStatusMessage(type,tablePending[type],hasPending(type),feedback[type])}
       </div>)}
     </>}

   </main>
   {identityOpen&&interactive&&!closed&&!unavailable&&<CustomerIdentificationSheet restaurant={restaurantName} online={online} busy={identityBusy} error={identityError} onIdentify={submitIdentification} onSkip={skipIdentification}/>}
   {guestOpen&&restaurant.guestInfo&&hasGuestInfo(restaurant.guestInfo)&&!closed&&!unavailable&&<GuestInfoSheet info={restaurant.guestInfo} onClose={closeGuestInfo} hideWifi/>}
   {wifiOpen&&restaurant.guestInfo?.wifi&&!closed&&!unavailable&&<WifiSheet wifi={restaurant.guestInfo.wifi} onClose={closeWifi}/>}
   {quickOpen&&restaurant.quickItems?.length&&interactive&&!closed&&!unavailable&&<QuickRequestSheet items={restaurant.quickItems.filter(i=>!(i.featured&&i.options?.length))}
    pendingItems={quickPending} requests={quickRequests} ready={quickStatusKnown} online={online} busy={busy}
    onRequest={id=>void requestQuick(id)} onClose={closeQuickRequests}/>}
   {(()=>{const item=optionsFor&&interactive&&!closed&&!unavailable?restaurant.quickItems?.find(i=>i.id===optionsFor&&i.featured&&i.options?.length):undefined;
    if(!item?.options)return null;const opts=item.options,subs=(i:number)=>item.suboptions?.[i]??[];
    if(subFor!==null&&subs(subFor).length){const list=subs(subFor),option=opts[subFor];
     return <QuickRequestSheet key={'sub-'+subFor} title={option} kicker="ESCOLHA O ITEM" intro="Escolha a quantidade de cada item e toque no item para enviar à equipe."
      items={list.map((label,m)=>({id:quickSubId(item.id,subFor,m),label}))} pendingItems={quickPending} requests={quickRequests} quantity={{values:quickQty,set:(id,n)=>setQuickQty(prev=>({...prev,[id]:n}))}} pendingQuantities={pendingQuantities}
      ready={quickStatusKnown} online={online} busy={busy} onClose={closeSubOptions}
      onRequest={id=>{const m=list.findIndex((_,n)=>quickSubId(item.id,subFor,n)===id);if(m>=0)void requestQuick(item.id,option,list[m]);}}/>;}
    return <QuickRequestSheet key="options" title={item.label} kicker="ESCOLHA UMA OPÇÃO" intro="Escolha a quantidade de cada bebida e toque na opção para enviar."
     items={opts.map((label,i)=>({id:quickOptionId(item.id,i),label,drill:subs(i).length}))} pendingItems={quickPending} requests={quickRequests} quantity={{values:quickQty,set:(id,n)=>setQuickQty(prev=>({...prev,[id]:n}))}} pendingQuantities={pendingQuantities}
     ready={quickStatusKnown} online={online} busy={busy} onClose={closeQuickOptions}
     onRequest={id=>{const i=opts.findIndex((_,n)=>quickOptionId(item.id,n)===id);if(i<0)return;if(subs(i).length)setSubFor(i);else void requestQuick(item.id,opts[i]);}}/>;})()}
    {clubOpen&&restaurant.clubName&&interactive&&!closed&&!unavailable&&<ClubSheet tagId={publicTagId} online={online} onClose={closeClub}/>}
    {nativeMenuOpen&&restaurant.nativeMenuEnabled&&interactive&&!closed&&!unavailable&&<VerticePublicMenu tagId={publicTagId} onClose={closeNativeMenu} online={online}
     interest={{pendingItems:quickPending,busy,disabled:!interactive||!quickStatusKnown,onRequest:id=>void requestInterest(id)}}/>}
   <footer className="client-footer client-experience-footer">
    <div className="client-footer-brand"><img src="/tooru-mark.svg" alt="" width={27} height={27}/><span>Orquestra Restaurante, uma experiência criada pela <strong>TOORU</strong></span></div>
    {restaurant.tooruContactUrl&&safeTooruContactUrl(restaurant.tooruContactUrl)&&<a className="client-tooru-contact" href={restaurant.tooruContactUrl}
     target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
     Fale conosco
    </a>}
    <a className="client-privacy-link" href="/privacidade" referrerPolicy="no-referrer">Privacidade</a>
   </footer>
  </div>
 </div>;
}

/** Foto do "Destaque da casa": link HTTPS; se não carregar, some sem deixar espaço vazio. */
function HighlightPhoto({src}:{src:string}){
 const [failed,setFailed]=useState(false);
 if(failed)return null;
 return <img className="client-highlight-photo" src={src} alt="" loading="eager" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>;
}
