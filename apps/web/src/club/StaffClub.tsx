import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Gift,Search,MessageCircle,UserPlus,History,X} from 'lucide-react';
import {api,ApiError,humanError} from '../shared/api';
import {parseMoneyToCents} from '../restaurante/VerticeMenuEditor';
import {HistoryList,type Entry} from './RestaurantClub';
import {clubErrorText,dateLabel,earnSummary,phoneDigitsOk,pointsLabel,type ClubReward,type ClubRules} from './clubText';
import {ClubMessages} from './ClubMessages';
import './club.css';

/** Clube no /equipe (PIN individual): consultar pelo WhatsApp, lançar pontos, resgatar com código e, na gerência, desfazer.
 * O código de resgate só existe dentro do link do WhatsApp aberto pelo atendente para o número do cliente. */
type Info=ClubRules&{rewards:ClubReward[];canReverse:boolean;joinAvailable:boolean};
type Member={id:string;name:string;phoneMasked:string;balance:number;expiringSoon:{points:number;date:string|null};visitedToday:boolean;redeemedToday:boolean};
type Checkout={id:string;paidCents:number;closed:boolean;expectedCents:number};
type CodeSent={rewardId:string;whatsappUrl:string;expiresAt:string;phoneMasked:string};

function message(e:unknown){
 if(e instanceof ApiError)return clubErrorText[e.code]||humanError(e);
 return humanError(e);
}
const newOp=()=>crypto.randomUUID();

/** Onde o atendimento acontece: /equipe (sessão do funcionário) ou o balcão do painel do restaurante (passe do PIN). */
export type ClubCounterApi={base:string;infoPath:string;headers?:Record<string,string>;onAuthLost?:()=>void};
const STAFF_API:ClubCounterApi={base:'/vertice/staff/club',infoPath:'/vertice/staff/club'};

export function StaffClub({csrfToken,settledCheck}:{csrfToken:string;settledCheck?:Checkout}){
 return <ClubCounter csrfToken={csrfToken} endpoint={STAFF_API} settledCheck={settledCheck}/>;
}

export function ClubCounter({csrfToken,endpoint,embedded,settledCheck}:{csrfToken:string;endpoint:ClubCounterApi;embedded?:boolean;settledCheck?:Checkout}){
 const [info,setInfo]=useState<Info|null>(null),[paused,setPaused]=useState(false);
 const [identified,setIdentified]=useState<Member[]>([]),[credited,setCredited]=useState(false),[identError,setIdentError]=useState('');
 const [phone,setPhone]=useState(''),[member,setMember]=useState<Member|null>(null),[notFound,setNotFound]=useState<string|null>(null);
 const [newName,setNewName]=useState(''),[consent,setConsent]=useState(false);
 const [amount,setAmount]=useState(''),[reference,setReference]=useState('');
 const [rewardId,setRewardId]=useState(''),[sent,setSent]=useState<CodeSent|null>(null),[code,setCode]=useState('');
 const [history,setHistory]=useState<Entry[]|null>(null),[reversing,setReversing]=useState<Entry|null>(null),[reason,setReason]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 // Mesma operação reaproveitada se a rede cair no meio: o servidor não lança em dobro.
 const ops=useRef<Record<string,string>>({});
 const opFor=(k:string)=>ops.current[k]??=newOp();

 const authLost=(e:unknown)=>e instanceof ApiError&&e.code==='CLUB_DESK_PIN_REQUIRED'&&!!endpoint.onAuthLost;
 useEffect(()=>{
  api<Info>(endpoint.infoPath,{headers:endpoint.headers}).then(setInfo).catch(e=>{
   if(authLost(e))endpoint.onAuthLost!();
   else if(e instanceof ApiError&&e.code==='VERTICE_CLUB_PAUSED')setPaused(true);
   else if(!(e instanceof ApiError&&[403,404].includes(e.status)))setError(message(e));
  });
 },[endpoint]);
 useEffect(()=>{if(!settledCheck)return;let active=true;api<{members:Member[];credited:boolean}>(endpoint.base+'/checkout/'+encodeURIComponent(settledCheck.id),{headers:endpoint.headers}).then(r=>{if(!active)return;setIdentified(r.members);setCredited(r.credited);if(r.members.length===1&&!r.credited)setMember(prev=>prev??r.members[0]);}).catch(e=>{if(active)setIdentError(message(e));});return()=>{active=false;};},[endpoint,settledCheck?.id]);
 const post=<T,>(path:string,body:unknown)=>api<T>(endpoint.base+path,{method:'POST',headers:{...endpoint.headers,'X-CSRF-Token':csrfToken},body:JSON.stringify(body)});
 async function run(fn:()=>Promise<void>,opKey?:string){
  if(busy)return;setBusy(true);setError('');setNotice('');
  try{await fn();if(opKey)delete ops.current[opKey];}
  catch(e){
   // Erro definitivo (não de rede): a próxima tentativa é outra operação.
   if(opKey&&!(e instanceof ApiError&&e.status===0))delete ops.current[opKey];
   if(authLost(e)){endpoint.onAuthLost!();return;}
   setError(message(e));
  }finally{setBusy(false);}
 }
 const resetMember=()=>{setMember(null);setNotFound(null);setSent(null);setCode('');setRewardId('');setHistory(null);setReversing(null);setAmount('');setReference('');};
 const lookup=(e:FormEvent)=>{e.preventDefault();void run(async()=>{
  resetMember();
  const r=await post<{member:Member|null;phoneMasked?:string}>('/lookup',{phone});
  if(r.member)setMember(r.member);else{setNotFound(r.phoneMasked||'');setNewName('');setConsent(false);}
 });};
 const join=(e:FormEvent)=>{e.preventDefault();void run(async()=>{
  const r=await post<{member:Member}>('/members',{name:newName,phone,consent});
  setNotFound(null);setMember(r.member);setNotice('Cliente cadastrado no Clube.');
 });};
 const earn=(basis:'AMOUNT'|'VISIT')=>(e?:FormEvent)=>{e?.preventDefault();if(!member||settledCheck&&(!settledCheck.closed||credited))return;
  const cents=basis==='AMOUNT'?(settledCheck?settledCheck.paidCents:parseMoneyToCents(amount)):null;
  if(basis==='AMOUNT'&&!cents){setError('Digite o valor da compra, por exemplo 58,90.');return;}
  const key='earn:'+member.id+':'+basis+':'+(cents??'')+':'+(settledCheck?.id??reference.trim());
  void run(async()=>{
   const r=await post<{points:number;replayed:boolean;member:Member}>('/earn',{memberId:member.id,basis,amountCents:cents??undefined,reference:settledCheck?.id??(reference.trim()||null),...(settledCheck?{checkId:settledCheck.id}:{}),operationId:opFor(key)});
   setMember(r.member);if(settledCheck)setCredited(true);setAmount('');setReference('');if(history)await loadHistory(r.member.id);
   setNotice(`${pointsLabel(r.points)} lançados para ${r.member.name}. Saldo: ${pointsLabel(r.member.balance)}.`);
  },key);
 };
 const sendCode=()=>{if(!member||!rewardId)return;void run(async()=>{
  const r=await post<Omit<CodeSent,'rewardId'>>('/redeem-code',{memberId:member.id,rewardId});
  setSent({...r,rewardId});setCode('');
 });};
 const redeem=(e:FormEvent)=>{e.preventDefault();if(!member||!sent)return;
  const key='redeem:'+member.id+':'+sent.rewardId+':'+code;
  void run(async()=>{
   const r=await post<{rewardName?:string;pointsUsed?:number;member:Member}>('/redeem',{memberId:member.id,rewardId:sent.rewardId,code,operationId:opFor(key)});
   setMember(r.member);setSent(null);setCode('');setRewardId('');if(history)await loadHistory(r.member.id);
   setNotice(`Resgate confirmado${r.rewardName?': '+r.rewardName:''}. Saldo de ${r.member.name}: ${pointsLabel(r.member.balance)}.`);
  },key);
 };
 async function loadHistory(id:string){const r=await api<{history:Entry[]}>(`${endpoint.base}/members/${id}/history`,{headers:endpoint.headers});setHistory(r.history);}
 const reverse=(e:FormEvent)=>{e.preventDefault();if(!member||!reversing)return;
  const key='reverse:'+reversing.id;
  void run(async()=>{
   const r=await post<{member:Member}>('/reverse',{entryId:reversing.id,reason,operationId:opFor(key)});
   setMember(r.member);setReversing(null);setReason('');await loadHistory(r.member.id);setNotice('Lançamento desfeito.');
  },key);
 };

 if(paused)return <section className="club-staff" aria-labelledby="club-staff-title"><h2 id="club-staff-title"><Gift size={18}/> Clube de Benefícios</h2><p className="hint">O Clube está pausado pelo restaurante.</p></section>;
 if(!info)return error?<section className="club-staff"><h2>Clube de Benefícios</h2><p className="notice error" role="alert">{error}</p></section>:null;
 const reward=info.rewards.find(r=>r.id===(sent?.rewardId||rewardId));
 const canAmount=info.earnMode!=='VISIT',canVisit=info.earnMode!=='AMOUNT';
 return <section className={'club-staff'+(embedded?' is-embedded':'')} aria-labelledby={embedded?undefined:'club-staff-title'} aria-label={embedded?'Atendimento do Clube':undefined}>
  {embedded?<p className="hint club-counter-rules">{info.programName}: {earnSummary(info)}. Uma recompensa por cliente por dia.</p>:<header className="staff-section-header">
   <div><h2 id="club-staff-title"><Gift size={18}/> {info.programName}</h2><p>{earnSummary(info)}. Uma recompensa por cliente por dia.</p></div>
  </header>}
  {error&&<p className="notice error" role="alert">{error}</p>}
  {notice&&<p className="notice success" role="status">{notice}</p>}
  {settledCheck&&<><p className="hint">{settledCheck.closed?'Comanda quitada — confirme o lançamento dos pontos.':'Identifique o cliente antes de receber. O crédito só será permitido após a quitação.'}</p>{identError&&<p className="hint">Identificação automática indisponível. Consulte pelo WhatsApp.</p>}{identified.length>0&&<div className="club-checkout-identities" aria-label="Clientes identificados na mesa">{identified.map(m=><button type="button" key={m.id} className="btn secondary small" aria-pressed={member?.id===m.id} disabled={busy||credited} onClick={()=>{resetMember();setMember(m);}}>{m.name} · {m.phoneMasked}</button>)}</div>}{credited&&<p role="status">Esta comanda já recebeu pontos.</p>}</>}
  <form className="club-search" onSubmit={lookup}>
   <label>WhatsApp do cliente<input type="tel" inputMode="tel" autoComplete="off" maxLength={26} required value={phone} placeholder="(11) 99999-9999" onChange={e=>{setPhone(e.target.value);if(member||notFound!==null)resetMember();}}/></label>
   <button className="btn" type="submit" disabled={busy||!phoneDigitsOk(phone)}><Search size={16}/> Consultar</button>
  </form>
  {notFound!==null&&<div className="club-box">
   <p><strong>Esse número ({notFound}) ainda não está no Clube.</strong></p>
   {info.joinAvailable?<form onSubmit={join} className="club-form">
    <label>Nome do cliente<input required minLength={2} maxLength={70} value={newName} onChange={e=>setNewName(e.target.value)}/></label>
    <label className="club-toggle"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> O cliente leu e aceitou o regulamento do Clube</label>
    <button className="btn" type="submit" disabled={busy||!consent||newName.trim().length<2}><UserPlus size={16}/> Cadastrar no Clube</button>
   </form>:<p className="hint">O cadastro de novos clientes ainda não foi liberado neste ambiente.</p>}
  </div>}
  {member&&<div className="club-box">
   <div className="club-member-head">
    <div><strong>{member.name}</strong><small>WhatsApp {member.phoneMasked}</small></div>
    <span className="club-balance">{pointsLabel(member.balance)}</span>
    <button type="button" className="btn secondary small" aria-label="Fechar cliente" onClick={()=>{resetMember();setPhone('');}}><X size={15}/></button>
   </div>
   {member.expiringSoon.points>0&&member.expiringSoon.date&&<p className="notice warning">{pointsLabel(member.expiringSoon.points)} vencem em {dateLabel(member.expiringSoon.date)}.</p>}
   <ClubMessages key={member.id} path={`${endpoint.base}/members/${member.id}/message`} csrfToken={csrfToken} headers={endpoint.headers} onAuthLost={endpoint.onAuthLost} disabled={busy}/>

   <h3>Lançar pontos</h3>{settledCheck&&<><p className="hint">{settledCheck.closed?'Valor recebido':'Valor previsto para quitação'}: {(settledCheck.expectedCents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}. Um lançamento por comanda.</p><div className="club-checkout-preview"><div><span>Saldo atual</span><strong>{pointsLabel(member.balance)}</strong></div>{!credited&&canAmount&&<div><span>Pontos previstos pelo valor</span><strong>+{pointsLabel(settledCheck.expectedCents>10000000?0:Math.floor(settledCheck.expectedCents*info.pointsPerReal/100))}</strong></div>}{!credited&&canVisit&&<div><span>Pontos por visita {canAmount?'(alternativa)':''}</span><strong>+{pointsLabel(member.visitedToday?0:info.visitPoints)}</strong></div>}</div>{!settledCheck.closed&&<p className="hint">Prévia: o valor e as regras serão conferidos no servidor ao lançar os pontos.</p>}</>}
   {canAmount&&(!settledCheck||settledCheck.closed&&!credited)&&<form className="club-form club-row" onSubmit={earn('AMOUNT')}>
    <label>Valor da compra (R$)<input inputMode="decimal" autoComplete="off" required readOnly={!!settledCheck} value={settledCheck?(settledCheck.paidCents/100).toFixed(2):amount} placeholder="58,90" onChange={e=>setAmount(e.target.value)}/></label>
    {!settledCheck&&<label>Comanda (opcional)<input maxLength={40} value={reference} onChange={e=>setReference(e.target.value)}/></label>}
    <button className="btn" type="submit" disabled={busy||(settledCheck?settledCheck.paidCents<=0:!amount.trim())}>Lançar pelo valor</button>
   </form>}
   {canVisit&&(!settledCheck||settledCheck.closed&&!credited)&&<button type="button" className="btn secondary" disabled={busy||member.visitedToday} onClick={()=>earn('VISIT')()}>{member.visitedToday?'Visita de hoje já lançada':`Lançar visita (+${pointsLabel(info.visitPoints)})`}</button>}

   <h3>Trocar por recompensa</h3>
   {member.redeemedToday?<p className="hint">Este cliente já trocou uma recompensa hoje.</p>:!info.rewards.length?<p className="hint">O restaurante ainda não cadastrou recompensas.</p>:<>
    {!sent&&<div className="club-form">
     <label>Recompensa<select value={rewardId} onChange={e=>setRewardId(e.target.value)}>
      <option value="">Escolha…</option>
      {info.rewards.map(r=><option key={r.id} value={r.id} disabled={r.pointsCost>member.balance}>{r.name} · {pointsLabel(r.pointsCost)}{r.pointsCost>member.balance?' (saldo insuficiente)':''}</option>)}
     </select></label>
     <button type="button" className="btn" disabled={busy||!rewardId} onClick={sendCode}><MessageCircle size={16}/> Gerar código para o WhatsApp</button>
    </div>}
    {sent&&reward&&<form className="club-form" onSubmit={redeem}>
     <a className="btn club-whatsapp" href={sent.whatsappUrl} target="_blank" rel="noopener noreferrer"><MessageCircle size={16}/> Abrir WhatsApp e enviar o código para {sent.phoneMasked}</a>
     <p className="hint">Envie a mensagem e peça ao cliente o código de 6 números. Vale até {new Date(sent.expiresAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}.</p>
     <label>Código informado pelo cliente<input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))}/></label>
     <div className="club-confirm" aria-live="polite">
      <span>Cliente <strong>{member.name}</strong></span>
      <span>Recompensa <strong>{reward.name}</strong></span>
      <span>Usa <strong>{pointsLabel(reward.pointsCost)}</strong> de {member.balance.toLocaleString('pt-BR')}</span>
      <span>Fica com <strong>{pointsLabel(member.balance-reward.pointsCost)}</strong></span>
     </div>
     <div className="club-actions">
      <button className="btn" type="submit" disabled={busy||code.length!==6}>Confirmar resgate</button>
      <button type="button" className="btn secondary" disabled={busy} onClick={()=>{setSent(null);setCode('');}}>Cancelar</button>
     </div>
    </form>}
   </>}

   <button type="button" className="btn secondary small" aria-expanded={!!history} disabled={busy} onClick={()=>history?setHistory(null):void run(()=>loadHistory(member.id))}><History size={15}/> {history?'Esconder histórico':'Ver histórico'}</button>
   {history&&<HistoryList entries={history} busy={busy} onReverse={info.canReverse?(e)=>{setReversing(e);setReason('');}:undefined}/>}
   {reversing&&<form className="club-delete" onSubmit={reverse}>
    <p>Desfazer "{reversing.label}{reversing.rewardName?': '+reversing.rewardName:''}" ({reversing.delta>0?'+':''}{reversing.delta})?</p>
    <label>Motivo<input required minLength={3} maxLength={200} value={reason} placeholder="Exemplo: valor digitado errado" onChange={e=>setReason(e.target.value)}/></label>
    <div className="club-actions"><button className="btn" type="submit" disabled={busy}>Desfazer lançamento</button><button type="button" className="btn secondary" disabled={busy} onClick={()=>setReversing(null)}>Cancelar</button></div>
   </form>}
  </div>}
 </section>;
}
