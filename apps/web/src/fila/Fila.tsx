import {useCallback,useEffect,useRef,useState,type CSSProperties,type FormEvent} from 'react';
import {BellRing,Clock3,UsersRound,Utensils} from 'lucide-react';
import {api,post,humanError,ApiError} from '../shared/api';
import '../shared/blueGray.css';
import './fila.css';
import {askConfirm} from '../shared/confirmDialog';

/** Fila de espera (E7, 06/12/2026): página aberta pelo QR na porta do restaurante. Sem aplicativo nem login:
 *  o celular guarda só um cookie da própria entrada. Nome e telefone ficam no máximo 2 dias. */
type Mine={status:'WAITING'|'CALLED'|'SEATED'|'REMOVED'|'LEFT';name:string;partySize:number;position:number|null;calledAt:string|null};
type Queue={restaurant:string;logoUrl:string|null;primaryColor:string|null;accentColor:string|null;enabled:boolean;waiting:number;averageWaitMinutes?:number|null;mine:Mine|null};
const ordinal=(n:number)=>n+'º';

export function Fila({publicId}:{publicId:string}){
 const [queue,setQueue]=useState<Queue|null>(null),[error,setError]=useState(''),[missing,setMissing]=useState(false);
 const [name,setName]=useState(''),[party,setParty]=useState(2),[phone,setPhone]=useState(''),[busy,setBusy]=useState(false);
 const lastStatus=useRef<string|null>(null);
 const path='/public/queue/'+encodeURIComponent(publicId);
 const load=useCallback(async()=>{
  try{const q=await api<Queue>(path);setQueue(q);setError('');
   if(q.mine?.status==='CALLED'&&lastStatus.current&&lastStatus.current!=='CALLED')navigator.vibrate?.([200,100,200]);
   lastStatus.current=q.mine?.status??null;}
  catch(e){if(e instanceof ApiError&&e.code==='QUEUE_NOT_FOUND')setMissing(true);else setError(humanError(e));}
 },[path]);
 useEffect(()=>{
  void load();
  // Atualiza sozinho a cada 15 s com a página visível; volta a consultar ao reabrir a aba.
  const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void load();},15000);
  const onVisible=()=>{if(document.visibilityState==='visible')void load();};
  document.addEventListener('visibilitychange',onVisible);
  return()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);};
 },[load]);
 async function join(e:FormEvent){
  e.preventDefault();if(busy)return;
  setBusy(true);setError('');
  try{await post(path,{name:name.trim(),partySize:party,...(phone.trim()?{phone:phone.trim()}:{})});await load();}
  catch(err){setError(humanError(err));}finally{setBusy(false);}
 }
 async function leave(){
  if(busy||!await askConfirm('Sair da fila? Você perde o seu lugar.'))return;
  setBusy(true);setError('');
  try{await post(path+'/leave',{});await load();}catch(err){setError(humanError(err));}finally{setBusy(false);}
 }
 const theme={'--brand':queue?.primaryColor||'#0f4c81'} as CSSProperties;
 const mine=queue?.mine,active=mine&&(mine.status==='WAITING'||mine.status==='CALLED');
 return <main className="fila-page" data-ui="blue-gray" data-ui-theme="light" style={theme}>
  <header className="fila-header">
   {queue?.logoUrl?<img className="fila-logo" src={queue.logoUrl} alt={queue.restaurant} referrerPolicy="no-referrer"/>:<h1 className="fila-name">{queue?.restaurant??'Fila de espera'}</h1>}
   <span className="fila-kicker">FILA DE ESPERA</span>
  </header>
  {missing?<section className="fila-card"><h2>Fila não encontrada</h2><p>Confira o QR Code na entrada do restaurante.</p></section>:
   !queue?<section className="fila-card" aria-busy="true"><p>Carregando...</p></section>:
   mine?.status==='CALLED'?<section className="fila-card fila-called" role="status">
    <span className="fila-icon" aria-hidden="true"><BellRing size={30}/></span>
    <h2>Sua mesa está pronta!</h2>
    <p>{mine.name}, pode vir até a recepção.</p>
   </section>:
   mine?.status==='WAITING'?<section className="fila-card" role="status" aria-live="polite">
    <span className="fila-label">Sua posição</span>
    <strong className="fila-position">{ordinal(mine.position??1)}</strong>
    <p>{mine.position===1?'Você é o próximo.':`${(mine.position??1)-1} ${(mine.position??1)-1===1?'grupo':'grupos'} na sua frente.`}</p>
    <p className="fila-meta"><UsersRound size={16} aria-hidden="true"/> {mine.name} · {mine.partySize} {mine.partySize===1?'pessoa':'pessoas'}</p>
    {queue.averageWaitMinutes?<p className="fila-meta"><Clock3 size={16} aria-hidden="true"/> Espera estimada: cerca de {queue.averageWaitMinutes} min</p>:null}
    <p className="fila-hint"><Clock3 size={15} aria-hidden="true"/> Esta página atualiza sozinha. Deixe-a aberta.</p>
   </section>:
   mine?.status==='SEATED'?<section className="fila-card" role="status"><span className="fila-icon" aria-hidden="true"><Utensils size={28}/></span><h2>Bom apetite!</h2><p>Sua mesa foi liberada.</p></section>:
   !queue.enabled?<section className="fila-card"><h2>Fila fechada</h2><p>A fila de espera está fechada no momento. Fale com a recepção.</p></section>:
   <form className="fila-card fila-form" onSubmit={e=>void join(e)}>
    {mine&&<p className="fila-note">{mine.status==='LEFT'?'Você saiu da fila.':'Sua entrada foi encerrada pela recepção.'} Se quiser, entre de novo.</p>}
    <h2>Entre na fila</h2>
    <p>{queue.waiting===0?'Ninguém esperando agora.':queue.waiting===1?'1 grupo esperando.':`${queue.waiting} grupos esperando.`}{queue.waiting>0&&queue.averageWaitMinutes?` Espera média nas últimas horas: cerca de ${queue.averageWaitMinutes} min.`:''}</p>
    <label>Seu nome<input value={name} onChange={e=>setName(e.target.value)} minLength={2} maxLength={40} required autoComplete="given-name"/></label>
    <label>Quantas pessoas<span className="fila-stepper">
     <button type="button" aria-label="Menos uma pessoa" onClick={()=>setParty(n=>Math.max(1,n-1))} disabled={party<=1}>−</button>
     <output aria-live="polite">{party}</output>
     <button type="button" aria-label="Mais uma pessoa" onClick={()=>setParty(n=>Math.min(30,n+1))} disabled={party>=30}>+</button>
    </span></label>
    <label>WhatsApp (opcional)<input value={phone} onChange={e=>setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="(11) 90000-0000" maxLength={20}/>
     <small>Só para a equipe avisar quando a mesa estiver pronta.</small></label>
    <button className="fila-primary" type="submit" disabled={busy}>{busy?'Entrando...':'Entrar na fila'}</button>
    <small className="fila-privacy">Nome e telefone ficam guardados por até 2 dias, só para chamar você. <a href="/privacidade">Privacidade</a></small>
   </form>}
  {active&&<button className="fila-leave" type="button" onClick={()=>void leave()} disabled={busy}>Sair da fila</button>}
  {error&&<p className="fila-error" role="alert">{error}</p>}
  <footer className="fila-footer">Orquestra Restaurante · TOORU</footer>
 </main>;
}
