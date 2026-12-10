import {useEffect,useRef,useState} from 'react';
import {RestaurantNotificationSound} from '../restaurante/sound';

/** Alertas do /equipe (parecer de UX de 10/12/2026, P1): som e vibração quando chega
 * chamado, pedido para aprovar ou item novo na cozinha. Só avisa; nunca grava nada,
 * nunca enfileira operação e não usa service worker (sem modo offline). */
const KEY='orquestra.equipe.alertas';
const sound=new RestaurantNotificationSound();
const listeners=new Set<(on:boolean)=>void>();
let lastAlert=0;

export type StaffAlertKind='call'|'order'|'kitchen';

/** Ligado por padrão, como nos sistemas de salão e cozinha. Desligar fica só neste aparelho. */
export function staffAlertsEnabled():boolean{
 try{return localStorage.getItem(KEY)!=='off';}catch{return true;}
}

export function setStaffAlertsEnabled(on:boolean):void{
 try{if(on)localStorage.removeItem(KEY);else localStorage.setItem(KEY,'off');}catch{/* aparelho sem armazenamento */}
 if(on)void sound.unlock();
 listeners.forEach(fn=>fn(on));
}

/** O navegador só libera áudio depois de um toque real: o próprio PIN já serve. */
function unlockOnGesture(){if(staffAlertsEnabled()&&!sound.ready)void sound.unlock();}
if(typeof window!=='undefined'){
 window.addEventListener('pointerdown',unlockOnGesture,{capture:true,passive:true});
 window.addEventListener('keydown',unlockOnGesture,{capture:true});
}

export function playStaffAlert(kind:StaffAlertKind):void{
 if(!staffAlertsEnabled())return;
 const now=Date.now();
 if(now-lastAlert<1500)return; // várias chegadas juntas tocam uma vez só
 lastAlert=now;
 void sound.play(kind==='kitchen'?'classic':'default');
 try{navigator.vibrate?.(kind==='kitchen'?[220,90,220]:[180,80,180]);}catch{/* iPhone não vibra pelo navegador */}
}

export function useStaffAlertsEnabled():[boolean,(on:boolean)=>void]{
 const [on,setOn]=useState(staffAlertsEnabled);
 useEffect(()=>{listeners.add(setOn);return()=>{listeners.delete(setOn);};},[]);
 return [on,setStaffAlertsEnabled];
}

/** Toca quando aparece um id que não estava no retrato anterior. O primeiro retrato
 * (ao abrir a tela) e trocas de filtro não tocam: a base guarda todos os ids. */
export function useArrivalAlert(items:{id:string;relevant:boolean}[]|null,kind:StaffAlertKind):void{
 const seen=useRef<Set<string>|null>(null);
 useEffect(()=>{
  if(!items){seen.current=null;return;}
  const previous=seen.current;
  seen.current=new Set(items.map(i=>i.id));
  if(previous&&items.some(i=>i.relevant&&!previous.has(i.id)))playStaffAlert(kind);
 },[items,kind]);
}

/** Mantém a tela acesa enquanto a tela estiver visível (ex.: tablet da cozinha). */
export function useScreenWakeLock(active:boolean):void{
 useEffect(()=>{
  const wl=(navigator as Navigator&{wakeLock?:{request(type:'screen'):Promise<{release():Promise<void>;addEventListener(t:'release',fn:()=>void):void}>}}).wakeLock;
  if(!active||!wl)return;
  let lock:{release():Promise<void>}|null=null,stopped=false,asking=false;
  const acquire=async()=>{
   if(stopped||document.hidden||lock||asking)return;
   asking=true;
   try{const s=await wl.request('screen');if(stopped){void s.release().catch(()=>{});return;}lock=s;s.addEventListener('release',()=>{if(lock===s)lock=null;});}
   catch{/* bateria fraca ou navegador sem permissão: segue sem travar a tela */}
   finally{asking=false;}
  };
  const onVisible=()=>{if(!document.hidden)void acquire();};
  void acquire();
  document.addEventListener('visibilitychange',onVisible);
  return()=>{stopped=true;document.removeEventListener('visibilitychange',onVisible);const l=lock;lock=null;void l?.release().catch(()=>{});};
 },[active]);
}
