import {useEffect,useRef} from 'react';
import {Accessibility,Clock3,ExternalLink,Facebook,Globe2,Info,Instagram,MessageCircle,Music2,Wifi,X} from 'lucide-react';

type SocialNetwork='instagram'|'facebook'|'tiktok'|'whatsapp'|'website';
export type PublicGuestInfo={
 wifi:{ssid:string;note:string;password?:string}|null;
 hours:string|null;
 accessibility:string|null;
 notice:string|null;
 social:Partial<Record<SocialNetwork,string>>;
 highlight?:{title:string;subtitle:string;photoUrl?:string};
};
export function hasGuestInfo(info:PublicGuestInfo|null|undefined):boolean{
 if(!info)return false;
 return !!(info.wifi||info.hours||info.accessibility||info.notice||
  Object.values(info.social||{}).some(url=>typeof url==='string'&&url.length>0));
}
const socialItems=[
 ['instagram','Instagram',Instagram],
 ['facebook','Facebook',Facebook],
 ['tiktok','TikTok',Music2],
 ['whatsapp','WhatsApp',MessageCircle],
 ['website','Site oficial',Globe2]
] as const;
/** `hideWifi`: o Wi-Fi tem botão próprio no fim da página (06/12/2026). */
export function GuestInfoSheet({info,onClose,hideWifi=false}:{info:PublicGuestInfo;onClose:()=>void;hideWifi?:boolean}){
 const dialog=useRef<HTMLElement>(null),closeRef=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
  const onKey=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.preventDefault();onClose();}
   if(e.key!=='Tab')return;
   const focusable=Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href]')||[]);
   if(!focusable.length)return;
   if(e.shiftKey&&document.activeElement===focusable[0]){e.preventDefault();focusable[focusable.length-1].focus();}
   else if(!e.shiftKey&&document.activeElement===focusable[focusable.length-1]){e.preventDefault();focusable[0].focus();}
  };
  closeRef.current?.focus();
  document.addEventListener('keydown',onKey);
  return()=>{document.removeEventListener('keydown',onKey);previous?.focus();};
 },[onClose]);
 return <div className="client-guest-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
  <section ref={dialog} role="dialog" aria-modal="true" aria-labelledby="client-guest-title" className="client-guest-sheet">
   <div className="client-guest-titlebar">
    <div><span className="client-guest-kicker">INFORMAÇÕES PARA SUA VISITA</span><h2 id="client-guest-title">Informações e conexões</h2></div>
    <button type="button" ref={closeRef} className="client-guest-close" onClick={onClose} aria-label="Fechar informações"><X size={21}/></button>
   </div>
   <div className="client-guest-body">
    {info.wifi&&!hideWifi&&<section className="client-guest-section">
     <div className="client-guest-section-heading"><Wifi size={19}/><h3>Wi-Fi de visitantes</h3></div>
     {info.wifi.ssid&&<p><strong>Rede:</strong> {info.wifi.ssid}</p>}
     {info.wifi.note&&<p>{info.wifi.note}</p>}
    </section>}
    {info.hours&&<section className="client-guest-section">
     <div className="client-guest-section-heading"><Clock3 size={19}/><h3>Horário de funcionamento</h3></div><p>{info.hours}</p>
    </section>}
    {info.accessibility&&<section className="client-guest-section">
     <div className="client-guest-section-heading"><Accessibility size={19}/><h3>Acessibilidade</h3></div><p>{info.accessibility}</p>
    </section>}
    {info.notice&&<section className="client-guest-section">
     <div className="client-guest-section-heading"><Info size={19}/><h3>Informações úteis</h3></div><p>{info.notice}</p>
    </section>}
    {socialItems.some(([key])=>info.social[key])&&<section className="client-guest-section client-guest-socials">
     <div className="client-guest-section-heading"><Globe2 size={19}/><h3>Conecte-se com o restaurante</h3></div>
     <div className="client-guest-links">
      {socialItems.filter(([key])=>!!info.social[key]).map(([key,label,Icon])=>
       <a key={key} href={info.social[key]} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"><Icon size={19}/><span>{label}</span><ExternalLink size={15}/></a>)}
     </div>
    </section>}
   </div>
   <p className="client-guest-footnote">Informações disponibilizadas pelo estabelecimento.</p>
  </section>
 </div>;
}
