import {useEffect} from 'react';

/** Destaque e campanhas ao rolar (pedido do proprietário, 06/12/2026). Primeira versão deixava o bloco parado e
 *  sumindo aos poucos; o Kaue testou e pediu: "ainda está deixando espaço em branco, quero que ele saia para o lado e
 *  imediatamente os cards subam". Agora, ao começar a rolar para baixo, o bloco desliza para a esquerda e some,
 *  e a altura dele fecha logo em seguida: os botões sobem para o lugar, sem espaço vazio. Volta quando a pessoa
 *  retorna ao topo. Funções puras testadas em services/api/test/vertice_nfc_hero_scroll.test.ts. */

/** A partir de quantos pixels de rolagem para baixo o bloco sai. */
export const HERO_HIDE_AFTER=12;
/** Decide se o bloco fica escondido: sai ao rolar para baixo; volta só ao chegar no topo rolando para cima. */
export function heroHidden(scrollY:number,previousY:number,hidden:boolean):boolean{
 if(!hidden)return scrollY>HERO_HIDE_AFTER&&scrollY>previousY;
 return !(scrollY<=0&&previousY>0);
}
/** Mostra "deslize para ver as opções" só no topo da página e quando os botões ainda estão abaixo da dobra. */
export function showSwipeHint(scrollY:number,firstActionTop:number,viewport:number):boolean{
 return scrollY<24&&firstActionTop>viewport-72;
}

export function useHeroScroll(hero:HTMLElement|null,onHint:(show:boolean)=>void){
 useEffect(()=>{
  let frame=0,previousY=window.scrollY,hidden=false,lockedUntil=0;
  const root=document.documentElement;
  // Sem ancoragem de rolagem: quando a altura do bloco fecha, os botões precisam subir de verdade.
  root.classList.add('client-hero-no-anchor');
  const measure=()=>{if(hero&&!hidden)hero.style.setProperty('--hero-h',hero.scrollHeight+'px');};
  const setHidden=(value:boolean)=>{
   if(!hero||value===hidden)return;
   if(!value)measure();
   hidden=value;hero.classList.toggle('is-gone',value);hero.setAttribute('aria-hidden',value?'true':'false');
   if(value)hero.setAttribute('inert','');else hero.removeAttribute('inert');
   // Durante a animação a página muda de altura; ignorar a rolagem causada por isso evita ir e voltar.
   lockedUntil=performance.now()+480;
  };
  const update=()=>{
   frame=0;
   const y=Math.max(0,window.scrollY);
   const first=document.querySelector<HTMLElement>('.client-experience-actions')?.firstElementChild as HTMLElement|null;
   onHint(!!first&&!hidden&&showSwipeHint(y,first.getBoundingClientRect().top,window.innerHeight));
   if(performance.now()>=lockedUntil)setHidden(heroHidden(y,previousY,hidden));
   previousY=y;
  };
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};
  // No topo de uma página curta não há rolagem: puxar para baixo (toque) ou girar a roda para cima traz o bloco de volta.
  let touchY=0;
  const touchStart=(e:TouchEvent)=>{touchY=e.touches[0]?.clientY??0;};
  const touchMove=(e:TouchEvent)=>{if(hidden&&window.scrollY<=0&&(e.touches[0]?.clientY??0)-touchY>24)setHidden(false);};
  const wheel=(e:WheelEvent)=>{if(hidden&&window.scrollY<=0&&e.deltaY<0)setHidden(false);};
  measure();schedule();
  const resize=typeof ResizeObserver==='undefined'||!hero?null:new ResizeObserver(measure);
  if(hero)for(const child of Array.from(hero.children))resize?.observe(child);
  window.addEventListener('scroll',schedule,{passive:true});
  window.addEventListener('resize',measure);
  window.addEventListener('touchstart',touchStart,{passive:true});
  window.addEventListener('touchmove',touchMove,{passive:true});
  window.addEventListener('wheel',wheel,{passive:true});
  return()=>{
   if(frame)cancelAnimationFrame(frame);
   resize?.disconnect();
   window.removeEventListener('scroll',schedule);window.removeEventListener('resize',measure);
   window.removeEventListener('touchstart',touchStart);window.removeEventListener('touchmove',touchMove);window.removeEventListener('wheel',wheel);
   root.classList.remove('client-hero-no-anchor');
   if(hero){hero.classList.remove('is-gone');hero.removeAttribute('inert');hero.removeAttribute('aria-hidden');hero.style.removeProperty('--hero-h');}
  };
 },[hero,onHint]);
}
