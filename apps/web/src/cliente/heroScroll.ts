import {useEffect} from 'react';

/** Destaque e campanhas ao rolar (pedido do proprietário, 06/12/2026).
 *  Causa do "espaço em branco": o efeito do logo pequeno apagava cada bloco inteiro assim que o TOPO dele chegava
 *  perto do logo; um cartão alto (com foto) sumia todo enquanto a maior parte dele ainda estava na tela.
 *  Decisão do Kaue: "não precisa apagar o Destaque, mantenha ele lá". O bloco rola normalmente com a página e só a
 *  faixa que passa por baixo do logo pequeno some (máscara em degradê, pixel a pixel); o resto continua visível.
 *  Funções puras testadas em services/api/test/vertice_nfc_hero_scroll.test.ts. */

/** Faixa do degradê, em px a partir do topo do bloco: transparente até `from`, visível a partir de `to`.
 *  Mesma régua do fadeUnderBrand: some 12 px acima da base do logo, inteiro 28 px abaixo. null = sem máscara. */
export function heroMask(top:number,band:number):{from:number;to:number}|null{
 if(band<=0)return null;
 const from=Math.round(band-12-top),to=Math.round(band+28-top);
 return to<=0?null:{from,to};
}
/** Mostra "deslize para ver as opções" só no topo da página e quando os botões ainda estão abaixo da dobra. */
export function showSwipeHint(scrollY:number,firstActionTop:number,viewport:number):boolean{
 return scrollY<24&&firstActionTop>viewport-72;
}

export function useHeroScroll(hero:HTMLElement|null,brandFloating:boolean,onHint:(show:boolean)=>void){
 useEffect(()=>{
  let frame=0;
  const clear=()=>{if(!hero)return;hero.classList.remove('is-masked');hero.style.removeProperty('--hero-fade-from');hero.style.removeProperty('--hero-fade-to');};
  const update=()=>{
   frame=0;
   const first=document.querySelector<HTMLElement>('.client-experience-actions')?.firstElementChild as HTMLElement|null;
   onHint(!!first&&showSwipeHint(window.scrollY,first.getBoundingClientRect().top,window.innerHeight));
   if(!hero)return;
   const brand=brandFloating?document.querySelector<HTMLElement>('.client-floating-brand'):null;
   const mask=brand?heroMask(hero.getBoundingClientRect().top,brand.offsetTop+brand.offsetHeight):null;
   if(!mask){clear();return;}
   hero.style.setProperty('--hero-fade-from',mask.from+'px');hero.style.setProperty('--hero-fade-to',mask.to+'px');
   hero.classList.add('is-masked');
  };
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};
  update();
  window.addEventListener('scroll',schedule,{passive:true});
  window.addEventListener('resize',schedule);
  return()=>{
   if(frame)cancelAnimationFrame(frame);
   window.removeEventListener('scroll',schedule);window.removeEventListener('resize',schedule);
   clear();
  };
 },[hero,brandFloating,onHint]);
}
