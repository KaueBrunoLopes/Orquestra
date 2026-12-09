import {createContext,useEffect,useRef,useState,type ReactNode,type CSSProperties} from 'react';
export const ClientStartupRevealed=createContext(true);
import type {PublicInfo} from './Cliente';
import {THEME_FONTS} from '../../../../services/api/src/clientTheme';
import './clientStartup.css';

const MEDIA_LIMIT=5000,SESSION_NOTICE=12000,MIN_SPLASH=450;
function SplashBrand({info}:{info:PublicInfo|null}){
 const [failed,setFailed]=useState(false);
 return <div className="client-startup-logo" aria-hidden="true">
  {info?.logoUrl&&!failed?<img src={info.logoUrl} alt="" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>:<span className="client-startup-initial">{info?.restaurant?.trim().slice(0,1).toUpperCase()||'O'}</span>}
 </div>;
}
/** A página real fica montada, mas invisível e inerte; aguardamos as próprias imagens
 * (não uma segunda requisição de preload), sessão e fontes antes de uma única revelação. */
export function ClientStartupGate({info,initialLoading,onOmit,children}:{info:PublicInfo|null;initialLoading:boolean;onOmit:(urls:string[])=>void;children?:ReactNode}){
 const content=useRef<HTMLDivElement>(null),[revealed,setRevealed]=useState(false),[slow,setSlow]=useState(false),[fontFallback,setFontFallback]=useState(false);
 const current=useRef({info,initialLoading,onOmit});current.current={info,initialLoading,onOmit};
 useEffect(()=>{
  if(revealed)return;
  const born=performance.now(),decoded=new WeakMap<HTMLImageElement,string>(),decoding=new WeakSet<HTMLImageElement>();
  let mediaBorn=0,visibleBorn=0,stable=0,disposed=false,fontStarted=false,fontSettled=false;
  const omitted=new Set<string>();
  function inspect(){
   if(disposed)return;
   const t=performance.now(),v=current.current;
   if(document.visibilityState==='visible'){
    if(!visibleBorn)visibleBorn=t;
    if(v.initialLoading&&t-visibleBorn>=SESSION_NOTICE)setSlow(true);
   }
   if(!v.info||!content.current)return;
   if(!mediaBorn)mediaBorn=t;
   const root=content.current;
   const pending=Array.from(root.querySelectorAll<HTMLImageElement>('img:not([data-startup-omit])')).filter(img=>{
    const url=img.currentSrc||img.src;
    if(img.complete&&img.naturalWidth>0){
     if(decoded.get(img)===url)return false;
     if(!decoding.has(img)){
      decoding.add(img);
      const done=()=>{decoding.delete(img);decoded.set(img,url);};
      if(typeof img.decode==='function')void img.decode().then(done,done);else done();
     }
    }
    return true;
   });
   const retry=Array.from(root.querySelectorAll<HTMLElement>('[data-client-cover-pending]'));
   const links=Array.from(document.querySelectorAll<HTMLLinkElement>('#client-base-fonts,link[id^="client-theme-font-"]'));
   const stylesReady=links.every(l=>l.dataset.fontStatus==='error'||l.dataset.fontStatus==='loaded'||!!l.sheet);
   if(stylesReady&&!fontStarted){
    fontStarted=true;
    const families=['DM Sans','Manrope',...(v.info.theme?[THEME_FONTS[v.info.theme.font].family]:[])];
    const text=(root.textContent||'Restaurante').slice(0,2000);
    if(document.fonts)void Promise.allSettled([...new Set(families)].flatMap(family=>[400,500,600,700,800].map(weight=>document.fonts.load(weight+' 16px '+JSON.stringify(family),text)))).then(()=>{fontSettled=true;});
    else fontSettled=true;
   }
   const fontsReady=stylesReady&&fontSettled&&(!document.fonts||document.fonts.status==='loaded');
   const expired=t-mediaBorn>=MEDIA_LIMIT;
   if(expired){
    const urls:string[]=[];
    for(const img of pending){img.setAttribute('data-startup-omit','');const u=img.getAttribute('src');if(u&&!omitted.has(u)){omitted.add(u);urls.push(u);}}
    for(const node of retry){const u=node.dataset.clientCoverPending;if(u&&!omitted.has(u)){omitted.add(u);urls.push(u);}}
    if(urls.length)v.onOmit(urls);
    if(!fontsReady)setFontFallback(true);
   }
   if(v.initialLoading||(!expired&&(pending.length>0||retry.length>0||!fontsReady))||t-born<MIN_SPLASH){stable=0;return;}
   // Duas inspeções após os fallbacks e o último commit React evitam revelar
   // um estado intermediário quando onError ou a resposta final altera o DOM.
   if(pending.length&&expired){stable=0;return;}
   if(++stable>=2){setRevealed(true);clearInterval(timer);}
  }
  const timer=window.setInterval(inspect,60);
  return()=>{disposed=true;clearInterval(timer);};
 },[revealed]);
 return <>
  {info&&<div ref={content} className="client-startup-content" data-preparing={!revealed} data-revealed={revealed} data-font-fallback={fontFallback} inert={!revealed} aria-hidden={!revealed||undefined}><ClientStartupRevealed.Provider value={revealed}>{children}</ClientStartupRevealed.Provider></div>}
  {!revealed&&<div className="client-startup-screen" data-ui="blue-gray" data-ui-theme="light" style={{'--restaurant-primary':info?.primaryColor||'#8b0f14'} as CSSProperties} role="status" aria-live="polite" aria-label="Preparando atendimento do restaurante">
   <div className="client-startup-inner">
    <SplashBrand key={info?.logoUrl??info?.restaurant??'initial'} info={info}/>
    <h1 className="client-startup-name">{info?.restaurant||'Orquestra Restaurante'}</h1>
    <p className="client-startup-copy">{slow&&initialLoading?'A conexão está demorando. Confira sua internet e tente novamente.':'Preparando sua experiência…'}</p>
    {slow&&initialLoading?<button className="client-startup-retry" type="button" onClick={()=>window.location.reload()}>Tentar novamente</button>:<span className="client-startup-track" aria-hidden="true"/>}
   </div>
  </div>}
 </>;
}
