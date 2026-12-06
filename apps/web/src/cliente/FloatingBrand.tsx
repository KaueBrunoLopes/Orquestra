import {useEffect,useState} from 'react';
import './floatingBrand.css';

/** Logo que acompanha a rolagem (pedido do proprietário, 06/12/2026).
 *  Quando o logo do cabeçalho sai da tela, uma versão menor aparece fixa no canto superior direito,
 *  "viajando" do centro com transição suave. Sem escutar cada rolagem: um IntersectionObserver só
 *  avisa quando o logo do cabeçalho entra ou sai da área visível. Com "reduzir movimento", só aparece. */
export function useBrandOffscreen(node:HTMLElement|null):boolean{
 const [offscreen,setOffscreen]=useState(false);
 useEffect(()=>{
  if(!node||typeof IntersectionObserver==='undefined'){setOffscreen(false);return;}
  const observer=new IntersectionObserver(([entry])=>{
   // Só conta como "saiu" quando passou pelo topo (rolando para baixo), nunca quando está abaixo da dobra.
   setOffscreen(!entry.isIntersecting&&entry.boundingClientRect.top<0);
  },{threshold:0,rootMargin:'-24px 0px 0px 0px'});
  observer.observe(node);
  return()=>observer.disconnect();
 },[node]);
 return offscreen;
}

export function FloatingBrand({name,logoUrl,visible}:{name:string;logoUrl:string|null;visible:boolean}){
 const [failed,setFailed]=useState(false);
 const backToTop=()=>{
  const reduce=typeof window.matchMedia==='function'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({top:0,behavior:reduce?'auto':'smooth'});
 };
 return <button type="button" className="client-floating-brand" data-visible={visible?'true':'false'}
  aria-hidden={!visible} tabIndex={visible?0:-1} aria-label={`${name}: voltar ao início`} onClick={backToTop}>
  {logoUrl&&!failed
   ?<img src={logoUrl} alt="" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>
   :<span>{name}</span>}
 </button>;
}
