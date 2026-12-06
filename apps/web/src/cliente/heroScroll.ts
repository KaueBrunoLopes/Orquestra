import {useEffect} from 'react';

/** Destaque e campanhas ao rolar (pedido do proprietário, 06/12/2026): "quando descemos o destaque some de repente e
 *  deixa muito espaço; quero que ao rolar ele suma com animação e o restante suba, dando a sensação de que a tela está
 *  parada mas as coisas se movem". O bloco fica parado (sticky) no lugar em que nasceu e os botões sobem por cima dele;
 *  conforme é coberto, ele some aos poucos e encolhe um pouco. Um quadro de animação por rolagem, sem timers.
 *  Funções puras testadas em services/api/test/vertice_nfc_hero_scroll.test.ts. */

/** Quanto do bloco já foi coberto pelos botões (0 = nada, 1 = todo). */
export function heroProgress(heroBottom:number,heroHeight:number,actionsTop:number):number{
 if(heroHeight<=0)return 0;
 const value=(heroBottom-actionsTop)/heroHeight;
 return value<=0?0:value>=1?1:Math.round(value*1000)/1000;
}
/** Onde o bloco fica parado: no próprio lugar, ou mais acima se não couber inteiro na tela (assim nada fica escondido). */
export function heroStickyTop(naturalTop:number,heroHeight:number,viewport:number):number{
 return Math.round(Math.min(naturalTop,viewport-heroHeight-16));
}
/** Mostra "deslize para ver as opções" só no topo da página e quando os botões ainda estão abaixo da dobra. */
export function showSwipeHint(scrollY:number,firstActionTop:number,viewport:number):boolean{
 return scrollY<24&&firstActionTop>viewport-72;
}

export function useHeroScroll(hero:HTMLElement|null,onHint:(show:boolean)=>void){
 useEffect(()=>{
  const actions=()=>document.querySelector<HTMLElement>('.client-experience-actions');
  let frame=0,naturalTop:number|null=null;
  const measure=()=>{
   if(!hero){naturalTop=null;return;}
   // Posição de nascimento no documento, medida com o bloco fora do modo parado.
   hero.style.removeProperty('--hero-top');hero.classList.remove('is-sticky');
   naturalTop=hero.getBoundingClientRect().top+window.scrollY;
   const top=heroStickyTop(naturalTop,hero.offsetHeight,window.innerHeight);
   hero.style.setProperty('--hero-top',top+'px');hero.classList.add('is-sticky');
  };
  const update=()=>{
   frame=0;
   const list=actions(),first=list?.firstElementChild as HTMLElement|null;
   onHint(!!first&&showSwipeHint(window.scrollY,first.getBoundingClientRect().top,window.innerHeight));
   if(!hero||!list)return;
   const rect=hero.getBoundingClientRect();
   const p=heroProgress(rect.bottom,rect.height,list.getBoundingClientRect().top);
   hero.style.setProperty('--hero-progress',String(p));
   hero.classList.toggle('is-covered',p>=.67);
  };
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};
  const remeasure=()=>{measure();schedule();};
  remeasure();
  const resize=typeof ResizeObserver==='undefined'?null:new ResizeObserver(remeasure);
  if(hero&&resize)resize.observe(hero);
  window.addEventListener('scroll',schedule,{passive:true});
  window.addEventListener('resize',remeasure);
  return()=>{
   if(frame)cancelAnimationFrame(frame);
   resize?.disconnect();
   window.removeEventListener('scroll',schedule);window.removeEventListener('resize',remeasure);
   if(hero){hero.classList.remove('is-sticky','is-covered');hero.style.removeProperty('--hero-top');hero.style.removeProperty('--hero-progress');}
  };
 },[hero,onHint]);
}
