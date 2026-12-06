import {useEffect,useRef,useState} from 'react';
import {Check,Copy,Wifi,X} from 'lucide-react';
import type {PublicGuestInfo} from './GuestInfoSheet';

/** Wi-Fi de visitantes (pedido do proprietário, 06/12/2026). O navegador não tem permissão para conectar o celular a
 * uma rede sozinho; o mais perto disso na web é mostrar a rede e copiar a senha com um toque. */
export function WifiSheet({wifi,onClose}:{wifi:NonNullable<PublicGuestInfo['wifi']>;onClose:()=>void}){
 const dialog=useRef<HTMLElement>(null),closeRef=useRef<HTMLButtonElement>(null);
 const [copied,setCopied]=useState<'ssid'|'password'|null>(null);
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
 async function copy(kind:'ssid'|'password',value:string){
  try{await navigator.clipboard.writeText(value);setCopied(kind);window.setTimeout(()=>setCopied(c=>c===kind?null:c),2500);}
  catch{setCopied(null);}
 }
 return <div className="client-guest-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
  <section ref={dialog} role="dialog" aria-modal="true" aria-labelledby="client-wifi-title" className="client-guest-sheet client-wifi-sheet">
   <div className="client-guest-titlebar">
    <div><span className="client-guest-kicker">WI-FI DE VISITANTES</span><h2 id="client-wifi-title">Conectar ao Wi-Fi</h2></div>
    <button type="button" ref={closeRef} className="client-guest-close" onClick={onClose} aria-label="Fechar Wi-Fi"><X size={21}/></button>
   </div>
   <div className="client-guest-body">
    {wifi.ssid&&<div className="client-wifi-field">
     <span>Rede</span><strong>{wifi.ssid}</strong>
     <button type="button" className="client-wifi-copy" onClick={()=>void copy('ssid',wifi.ssid)}>{copied==='ssid'?<><Check size={16}/> Copiado</>:<><Copy size={16}/> Copiar</>}</button>
    </div>}
    {wifi.password&&<div className="client-wifi-field">
     <span>Senha</span><strong className="client-wifi-password">{wifi.password}</strong>
     <button type="button" className="client-wifi-copy is-main" onClick={()=>void copy('password',wifi.password!)}>{copied==='password'?<><Check size={16}/> Senha copiada</>:<><Copy size={16}/> Copiar senha</>}</button>
    </div>}
    {wifi.note&&<p className="client-wifi-note">{wifi.note}</p>}
    <ol className="client-wifi-steps">
     {wifi.password&&<li>Toque em <strong>Copiar senha</strong>.</li>}
     <li>Abra os <strong>Ajustes</strong> do celular e toque em <strong>Wi-Fi</strong>.</li>
     <li>Escolha a rede{wifi.ssid?<> <strong>{wifi.ssid}</strong></>:''}{wifi.password?' e cole a senha.':'.'}</li>
    </ol>
   </div>
   <p className="client-guest-footnote" role="status"><Wifi size={14} aria-hidden="true"/> Por segurança, o navegador não pode conectar o Wi-Fi sozinho.</p>
  </section>
 </div>;
}
