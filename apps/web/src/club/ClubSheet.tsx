import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Gift,Search,UserPlus,X} from 'lucide-react';
import {api,post,ApiError,humanError} from '../shared/api';
import {clubErrorText,clubRulesText,dateLabel,earnSummary,phoneDigitsOk,phoneForInput,pointsLabel,type ClubReward,type ClubRules} from './clubText';
import './club.css';

/** Clube no NFC: o cliente digita o WhatsApp e vê os pontos daquele número (decisão de 06/12/2026).
 * Sem nome nem valores em reais na resposta; o número digitado não fica guardado no aparelho. */
type Info=ClubRules&{rewards:ClubReward[];joinAvailable:boolean;prefill?:{name:string;phone:string}|null};
type Balance={member:true;balance:number;expiringSoon:{points:number;date:string|null};redeemedToday:boolean;
 history:{kind:string;label:string;delta:number;occurredAt:string;rewardName:string|null;expiresAt:string|null}[]};

function message(e:unknown){
 if(e instanceof ApiError)return clubErrorText[e.code]||humanError(e);
 return humanError(e);
}

export function ClubSheet({tagId,online,onClose}:{tagId:string;online:boolean;onClose:()=>void}){
 const base=`/public/tags/${encodeURIComponent(tagId)}/club`;
 const [info,setInfo]=useState<Info|null>(null),[phone,setPhone]=useState(''),[name,setName]=useState(''),[accept,setAccept]=useState(false);
 const [result,setResult]=useState<Balance|null>(null),[notMember,setNotMember]=useState(false),[showRules,setShowRules]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const dialog=useRef<HTMLElement>(null),closeRef=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
  const onKey=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.preventDefault();onClose();}
   if(e.key!=='Tab')return;
   const focusable=Array.from(dialog.current?.querySelectorAll<HTMLElement>('input:not(:disabled),button:not(:disabled),a[href],summary')||[]);
   if(!focusable.length)return;
   if(e.shiftKey&&document.activeElement===focusable[0]){e.preventDefault();focusable[focusable.length-1].focus();}
   else if(!e.shiftKey&&document.activeElement===focusable[focusable.length-1]){e.preventDefault();focusable[0].focus();}
  };
  closeRef.current?.focus();
  document.addEventListener('keydown',onKey);
  return()=>{document.removeEventListener('keydown',onKey);previous?.focus();};
 },[onClose]);
 useEffect(()=>{api<Info>(base).then(r=>{
  setInfo(r);
  // Identificado no NFC: nome e WhatsApp já vêm preenchidos e o saldo é consultado uma vez; entrar ainda pede o aceite e o toque.
  if(r.prefill){const p=r.prefill,shown=phoneForInput(p.phone);setName(p.name);setPhone(shown);void lookup(shown,true);}
 }).catch(e=>setError(message(e)));},[base]);
 async function run(fn:()=>Promise<void>){
  if(busy||!online)return;setBusy(true);setError('');
  try{await fn();}catch(e){setError(message(e));}finally{setBusy(false);}
 }
 async function lookup(value:string,auto=false){
  if(auto){if(!online)return;setBusy(true);setError('');}
  try{
   setResult(null);setNotMember(false);
   const r=await post<Balance|{member:false;joinAvailable:boolean}>(base+'/balance',{phone:value});
   if(r.member)setResult(r);else{setNotMember(true);setInfo(i=>i?{...i,joinAvailable:r.joinAvailable}:i);}
  }catch(e){if(!auto)throw e;setError(message(e));}finally{if(auto)setBusy(false);}
 }
 const check=(e:FormEvent)=>{e.preventDefault();void run(()=>lookup(phone));};
 const join=(e:FormEvent)=>{e.preventDefault();void run(async()=>{
  const r=await post<Balance>(base+'/join',{name,phone,acceptTerms:accept});
  setNotMember(false);setResult(r);
 });};
 const balance=result?.balance??0;
 return <div className="client-guest-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
  <section ref={dialog} role="dialog" aria-modal="true" aria-labelledby="club-sheet-title" className="client-guest-sheet club-sheet">
   <div className="client-guest-titlebar">
    <div><span className="client-guest-kicker">CLUBE DE BENEFÍCIOS</span><h2 id="club-sheet-title">{info?.programName||'Clube de Benefícios'}</h2></div>
    <button type="button" ref={closeRef} className="client-guest-close" onClick={onClose} aria-label="Fechar Clube de Benefícios"><X size={21}/></button>
   </div>
   <div className="client-guest-body">
    {error&&<p className="club-sheet-error" role="alert">{error}</p>}
    {!info&&!error&&<p role="status">Carregando…</p>}
    {info&&<>
     <p className="club-sheet-lead"><Gift size={18} aria-hidden="true"/> Ganhe {earnSummary(info)} e troque por recompensas.</p>
     <form className="club-sheet-form" onSubmit={check}>
      <label htmlFor="club-phone">Seu WhatsApp</label>
      <div className="club-sheet-inline">
       <input id="club-phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={26} required value={phone} placeholder="(11) 99999-9999"
        onChange={e=>{setPhone(e.target.value);setResult(null);setNotMember(false);}}/>
       <button type="submit" className="club-sheet-primary" disabled={busy||!online||!phoneDigitsOk(phone)}><Search size={17}/> Ver pontos</button>
      </div>
     </form>
     {result&&<section className="club-sheet-balance" aria-live="polite">
      <span>Seu saldo</span><strong>{pointsLabel(balance)}</strong>
      {result.expiringSoon.points>0&&result.expiringSoon.date&&<p className="club-sheet-warn">{pointsLabel(result.expiringSoon.points)} vencem em {dateLabel(result.expiringSoon.date)}. Use antes!</p>}
      {result.redeemedToday&&<p>Você já trocou uma recompensa hoje. Volte amanhã para a próxima.</p>}
     </section>}
     {notMember&&<section className="client-guest-section">
      <h3>Esse número ainda não está no Clube</h3>
      {info.joinAvailable?<form className="club-sheet-form" onSubmit={join}>
       <label htmlFor="club-name">Seu nome</label>
       <input id="club-name" type="text" autoComplete="name" required minLength={2} maxLength={70} value={name} onChange={e=>setName(e.target.value)}/>
       <label className="club-sheet-check"><input type="checkbox" checked={accept} onChange={e=>setAccept(e.target.checked)}/> Li e aceito o <button type="button" className="club-sheet-link" onClick={()=>setShowRules(true)}>regulamento</button></label>
       <button type="submit" className="club-sheet-primary" disabled={busy||!online||!accept||name.trim().length<2}><UserPlus size={17}/> Entrar no Clube</button>
       <p className="club-sheet-note">Usamos seu nome e WhatsApp só para o Clube deste restaurante. Nada de propaganda. <a href="/privacidade" target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Privacidade</a>.</p>
      </form>:<p>Peça para a equipe cadastrar você no balcão.</p>}
     </section>}
     {!!info.rewards.length&&<section className="client-guest-section">
      <h3>Recompensas</h3>
      <ul className="club-sheet-rewards">{info.rewards.map(r=>{const pct=result?Math.min(100,Math.round(balance/r.pointsCost*100)):0;return <li key={r.id}>
       <div><strong>{r.name}</strong>{r.description&&<small>{r.description}</small>}</div>
       <span>{pointsLabel(r.pointsCost)}</span>
       {result&&<div className="club-sheet-progress" role="progressbar" aria-label={'Progresso para '+r.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{width:pct+'%'}}/></div>}
       {result&&<small>{balance>=r.pointsCost?'Você já pode trocar: peça à equipe.':`Faltam ${pointsLabel(r.pointsCost-balance)}.`}</small>}
      </li>;})}</ul>
      <p className="club-sheet-note">Para trocar, peça à equipe. Você recebe um código pelo WhatsApp e informa ao atendente.</p>
     </section>}
     {result&&!!result.history.length&&<section className="client-guest-section">
      <h3>Últimas movimentações</h3>
      <ul className="club-sheet-history">{result.history.map((h,i)=><li key={i}><span>{h.label}{h.rewardName?': '+h.rewardName:''}<small>{dateLabel(h.occurredAt)}{h.expiresAt?' · vence em '+dateLabel(h.expiresAt):''}</small></span><b className={h.delta>=0?'up':'down'}>{h.delta>0?'+':''}{h.delta.toLocaleString('pt-BR')}</b></li>)}</ul>
     </section>}
     <details className="client-guest-section club-sheet-rules" open={showRules} onToggle={e=>setShowRules((e.target as HTMLDetailsElement).open)}>
      <summary>Regulamento</summary><ol>{clubRulesText(info).map((t,i)=><li key={i}>{t}</li>)}</ol>
     </details>
    </>}
   </div>
   <p className="client-guest-footnote">Quem sabe o número consegue ver só o saldo de pontos. Trocas sempre pedem o código enviado ao seu WhatsApp.</p>
  </section>
 </div>;
}
