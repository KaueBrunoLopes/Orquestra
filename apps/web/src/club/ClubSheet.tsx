import {useEffect,useRef,useState,type FormEvent,type CSSProperties} from 'react';
import {Gift,Search,UserPlus,X,Star,Sparkles,LockKeyhole,CheckCircle2,Clock3} from 'lucide-react';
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

// A cor principal vem da mesma configuração usada pela página NFC. Escolher
// preto/branco pelo contraste WCAG mantém texto legível inclusive em marcas claras.
function brandForeground(color:string){
 if(!/^#[0-9a-f]{6}$/i.test(color))return '#fff';
 const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
 return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]>.179?'#000':'#fff';
}
function rewardProgress(balance:number,cost:number){
 return cost>0?Math.max(0,Math.min(100,Math.floor(balance/cost*100))):100;
}

export function ClubSheet({tagId,online,onClose,primaryColor}:{tagId:string;online:boolean;onClose:()=>void;primaryColor:string}){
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
 const nextReward=result&&info?info.rewards.reduce<ClubReward|null>((next,r)=>r.pointsCost>balance&&(!next||r.pointsCost<next.pointsCost)?r:next,null):null;
 const allAvailable=!!result&&!!info?.rewards.length&&!nextReward;
 const latest=result?.history[0];
 return <div className="client-guest-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
  <section ref={dialog} role="dialog" aria-modal="true" aria-labelledby="club-sheet-title" className="client-guest-sheet club-sheet" style={{'--club-on-brand':brandForeground(primaryColor)} as CSSProperties}>
   <div className="client-guest-titlebar">
    <div><span className="client-guest-kicker">CLUBE DE BENEFÍCIOS</span><h2 id="club-sheet-title">{info?.programName||'Clube de Benefícios'}</h2></div>
    <button type="button" ref={closeRef} className="client-guest-close" onClick={onClose} aria-label="Fechar Clube de Benefícios"><X size={21}/></button>
   </div>
   <div className="client-guest-body">
    {error&&<p className="club-sheet-error" role="alert">{error}</p>}
    {!info&&!error&&<p role="status">Carregando…</p>}
    {info&&<>
     <p className="club-sheet-lead"><span className="club-sheet-lead-icon"><Gift size={20} aria-hidden="true"/></span><span>Ganhe {earnSummary(info)} e troque por recompensas.</span></p>
     <form className="club-sheet-form" onSubmit={check}>
      <label htmlFor="club-phone">Seu WhatsApp</label>
      <div className="club-sheet-inline">
       <input id="club-phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={26} required value={phone} placeholder="(11) 99999-9999"
        onChange={e=>{setPhone(e.target.value);setResult(null);setNotMember(false);}}/>
       <button type="submit" className="club-sheet-primary" disabled={busy||!online||!phoneDigitsOk(phone)}><Search size={17}/> Ver pontos</button>
      </div>
     </form>
     {result&&<div className="club-sheet-journey" aria-live="polite">
      <section className="club-sheet-balance">
       <span className="club-sheet-medal" aria-hidden="true"><Star size={29} strokeWidth={1.8}/><Sparkles size={15} className="club-sheet-medal-spark"/></span>
       <div className="club-sheet-balance-copy"><span>Seus pontos</span><strong>{pointsLabel(balance)}</strong><small>Seu saldo disponível</small></div>
      </section>
      {nextReward&&<section className="club-sheet-next">
       <span className="club-sheet-reward-icon" aria-hidden="true"><Gift size={25}/></span>
       <div className="club-sheet-next-copy">
        <span className="club-sheet-eyebrow">PRÓXIMA RECOMPENSA</span>
        <h3>{nextReward.name}</h3>
        <p>Faltam <strong>{pointsLabel(nextReward.pointsCost-balance)}</strong></p>
       </div>
       <div className="club-sheet-progress" role="progressbar" aria-label={'Progresso da próxima recompensa: '+nextReward.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={rewardProgress(balance,nextReward.pointsCost)}><i style={{width:rewardProgress(balance,nextReward.pointsCost)+'%'}}/></div>
       <div className="club-sheet-progress-caption"><span>{rewardProgress(balance,nextReward.pointsCost)>=80?'Quase lá!':'Seu progresso'}</span><span>{balance.toLocaleString('pt-BR')} / {nextReward.pointsCost.toLocaleString('pt-BR')} pontos</span></div>
      </section>}
      {allAvailable&&<section className="club-sheet-next club-sheet-all"><span className="club-sheet-reward-icon"><CheckCircle2 size={25} aria-hidden="true"/></span><div className="club-sheet-next-copy"><h3>{result.redeemedToday?'Recompensas alcançadas':'Você alcançou todas as recompensas!'}</h3><p>{result.redeemedToday?'Volte amanhã para trocar.':'Escolha uma recompensa e peça à equipe.'}</p></div></section>}
      {result.expiringSoon.points>0&&result.expiringSoon.date&&<p className="club-sheet-warn club-sheet-notice"><Clock3 size={18} aria-hidden="true"/><span>{pointsLabel(result.expiringSoon.points)} vencem em {dateLabel(result.expiringSoon.date)}. Use antes!</span></p>}
      {result.redeemedToday&&<p className="club-sheet-notice"><CheckCircle2 size={18} aria-hidden="true"/><span>Você já trocou uma recompensa hoje. Volte amanhã para a próxima.</span></p>}
      {latest&&latest.kind==='EARN'&&latest.delta>0&&<div className="club-sheet-latest"><span className="club-sheet-reward-icon"><Sparkles size={20} aria-hidden="true"/></span><div><strong>Último ganho</strong><small>{dateLabel(latest.occurredAt)}</small></div><b>+{pointsLabel(latest.delta)}</b></div>}
     </div>}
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
      <ul className="club-sheet-rewards">{info.rewards.map(r=>{
       const enough=!!result&&balance>=r.pointsCost,available=enough&&!result?.redeemedToday;
       const state=!result?'unknown':available?'available':enough?'tomorrow':'locked';
       const pct=result?rewardProgress(balance,r.pointsCost):0;
       return <li key={r.id} data-reward-state={state}>
        <span className="club-sheet-reward-icon" aria-hidden="true">{state==='locked'?<LockKeyhole size={22}/>:<Gift size={23}/>}</span>
        <div className="club-sheet-reward-copy"><strong>{r.name}</strong>{r.description&&<small>{r.description}</small>}<span className="club-sheet-cost">{pointsLabel(r.pointsCost)}</span></div>
        {result&&<span className="club-sheet-status">{available?<CheckCircle2 size={14} aria-hidden="true"/>:enough?<Clock3 size={14} aria-hidden="true"/>:<LockKeyhole size={14} aria-hidden="true"/>}{available?'Disponível':enough?'Amanhã':'Bloqueado'}</span>}
        {result&&<div className="club-sheet-progress" role="progressbar" aria-label={'Progresso para '+r.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{width:pct+'%'}}/></div>}
        {result&&<small>{available?'Você já pode trocar: peça à equipe.':enough?'Limite de hoje atingido.':`Faltam ${pointsLabel(r.pointsCost-balance)}.`}</small>}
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
