import {useContext,useEffect,useRef,useState,type FormEvent} from 'react';
import {ClientStartupRevealed} from './ClientStartupGate';
import {Check,ShieldCheck,UserRound,X} from 'lucide-react';
import './CustomerIdentificationSheet.css';

/** Não exige cadastro para pedir atendimento. Sem persistência local de telefone. */
export function CustomerIdentificationSheet({restaurant,onIdentify,onSkip,busy,error,online}:{
 restaurant:string;onIdentify:(name:string,phone:string)=>Promise<void>;
 onSkip:()=>void;busy:boolean;error:string;online:boolean;
}){
 const [name,setName]=useState(''),[phone,setPhone]=useState('');
 const dialog=useRef<HTMLElement>(null),nameRef=useRef<HTMLInputElement>(null);
 const revealed=useContext(ClientStartupRevealed);
 useEffect(()=>{
  if(!revealed)return;
  const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
  const onKey=(event:KeyboardEvent)=>{
   if(event.key==='Escape'){event.preventDefault();onSkip();}
   if(event.key!=='Tab')return;
   const focusables=Array.from(dialog.current?.querySelectorAll<HTMLElement>('input:not(:disabled),button:not(:disabled),a[href]')||[]);
   if(!focusables.length)return;
   if(event.shiftKey&&document.activeElement===focusables[0]){event.preventDefault();focusables[focusables.length-1].focus();}
   if(!event.shiftKey&&document.activeElement===focusables[focusables.length-1]){event.preventDefault();focusables[0].focus();}
  };
  nameRef.current?.focus();
  document.addEventListener('keydown',onKey);
  return()=>{document.removeEventListener('keydown',onKey);previous?.focus();};
 },[onSkip,revealed]);
 const submit=(e:FormEvent)=>{
  e.preventDefault();
  if(busy||!online)return;
  void onIdentify(name,phone);
 };
 return <div className="client-identity-overlay">
  <section className="client-identity-sheet" ref={dialog} role="dialog" aria-modal="true" aria-labelledby="client-identify-title" aria-describedby="client-identify-description">
   <button type="button" className="client-identity-close" aria-label="Continuar sem se identificar" onClick={onSkip} disabled={busy}><X size={19}/></button>
   <div className="client-identity-icon"><UserRound size={25}/></div>
   <div className="client-identity-kicker">BEM-VINDO AO {restaurant.toLocaleUpperCase('pt-BR')}</div>
   <h2 id="client-identify-title">Vamos nos conhecer?</h2>
   <p id="client-identify-description">Compartilhe seu nome e celular para personalizar esta visita. É opcional e você pode continuar sem informar seus dados.</p>
   <form onSubmit={submit} className="client-identity-form">
    <label htmlFor="client-identify-name">Seu nome</label>
    <input id="client-identify-name" ref={nameRef} type="text" autoComplete="name" maxLength={70} required minLength={2}
     value={name} placeholder="Como podemos chamar você?" onChange={e=>setName(e.target.value)}/>
    <label htmlFor="client-identify-phone">Seu celular</label>
    <input id="client-identify-phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={26} required
     value={phone} placeholder="(11) 99999-9999" onChange={e=>setPhone(e.target.value)}/>
    {error&&<p className="client-identity-error" role="alert">{error}</p>}
    <p className="client-identity-privacy"><ShieldCheck size={15}/> Dados utilizados para identificar sua visita e manter cadastro com o restaurante, conforme sua política. Identificar-se não autoriza o envio de promoções. <a href="/privacidade" target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Privacidade</a>.</p>
    <button type="submit" className="client-identity-confirm" disabled={busy||!online||name.trim().length<2||phone.replace(/\D/g,'').length<10}><Check size={18}/> {busy?'Salvando…':'Continuar identificado'}</button>
    <button type="button" className="client-identity-skip" onClick={onSkip} disabled={busy}>Continuar sem identificar</button>
   </form>
  </section>
 </div>;
}
