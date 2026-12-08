import {useEffect,useState} from 'react';
import './floatingBrand.css';
import {FADE_UNDER_BRAND_SELECTOR,fadeForTop} from './fadeUnderBrand';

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
  },{threshold:0,rootMargin:'0px'});
  observer.observe(node);
  return()=>observer.disconnect();
 },[node]);
 return offscreen;
}

/** Quando o logo pequeno está visível, o conteúdo que sobe por baixo dele some aos poucos (opacidade por posição),
 *  em vez de pôr uma caixa atrás do logo (o proprietário não quer fundo atrás do logo, 06/12/2026). A capa não muda.
 *  Só roda enquanto o logo pequeno aparece; um quadro de animação por rolagem, sem trabalho fora disso. */
export function useFadeUnderBrand(active:boolean){
 useEffect(()=>{
  if(!active)return;
  let frame=0;
  const nodes=()=>Array.from(document.querySelectorAll<HTMLElement>(FADE_UNDER_BRAND_SELECTOR));
  const update=()=>{
   frame=0;
   const brand=document.querySelector('.client-floating-brand');
   if(!brand)return;
   // Posição final do logo pequeno (offset não sofre a transformação da animação de entrada).
   const band=(brand as HTMLElement).offsetTop+(brand as HTMLElement).offsetHeight;
   // Ler todas as posições antes de escrever estilos: evita layout síncrono repetido no scroll.
   const fades=nodes().map(node=>({node,fade:fadeForTop(node.getBoundingClientRect().top,band)}));
   for(const {node,fade} of fades){
    const opacity=fade===1?'':String(fade);
    if(node.style.opacity!==opacity)node.style.opacity=opacity;
   }
  };
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};
  update();
  window.addEventListener('scroll',schedule,{passive:true});
  window.addEventListener('resize',schedule);
  return()=>{
   if(frame)cancelAnimationFrame(frame);
   window.removeEventListener('scroll',schedule);
   window.removeEventListener('resize',schedule);
   for(const node of nodes())node.style.opacity='';
  };
 },[active]);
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
