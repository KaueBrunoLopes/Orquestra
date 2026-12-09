import {useEffect,useRef,useState} from 'react';
import {api,post,ApiError,humanError,makeIdempotency} from '../shared/api';
import {askConfirm} from '../shared/confirmDialog';
import {StaffPdvPreferences} from './StaffPdvPreferences';
type Shift={id:string;registerLabel:string;openedAt:string;openingCents:number;revision:number;cashReceivedCents:number;supplyCents:number;withdrawalCents:number;expectedCents:number;methods:{method:string;netCents:number}[];movements:{id:string;kind:string;amountCents:number;reason:string;occurredAt:string}[]};
type State={enabled:boolean;settingsRevision:number;shift:Shift|null;last:{id:string;registerLabel:string;closedAt:string;expectedCents:number;countedCents:number;differenceCents:number}|null};
const base='/vertice/finance/shifts';
const money=(n:number)=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
function cents(v:string){const m=v.trim().match(/^(\d{1,10})(?:[,.](\d{1,2}))?$/);return m?Number(m[1])*100+Number((m[2]??'').padEnd(2,'0')):null;}
const names:Record<string,string>={PIX:'Pix',CARD:'Cartão',CASH:'Dinheiro',OTHER:'Outros'};
export function StaffCashShift({csrfToken,canConfigure,active,onPendingChange}:{csrfToken:string;canConfigure:boolean;active:boolean;onPendingChange:(p:boolean)=>void}){
 const [data,setData]=useState<State|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false);
 const [prefPending,setPrefPending]=useState(false);
 const [label,setLabel]=useState('01'),[opening,setOpening]=useState('0,00'),[movement,setMovement]=useState<'SUPPLY'|'WITHDRAWAL'>('SUPPLY'),[amount,setAmount]=useState(''),[reason,setReason]=useState(''),[counted,setCounted]=useState(''),[closingReason,setClosingReason]=useState('');
 const alive=useRef(true),lock=useRef(false),pending=useRef<{action:string;body:Record<string,unknown>}|null>(null);
 async function load(keepError=false){if(lock.current)return;lock.current=true;setBusy(true);if(!keepError)setError('');try{const v=await api<State>(base);if(alive.current)setData(v);}catch(e){if(alive.current){setError(humanError(e));setData(null);}}finally{lock.current=false;if(alive.current)setBusy(false);}}
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{if(active&&!uncertain)void load();},[active]);
 useEffect(()=>{onPendingChange(uncertain||prefPending);return()=>onPendingChange(false);},[uncertain,prefPending]);
 useEffect(()=>{if(!uncertain)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[uncertain]);
 async function execute(action?:string,body?:Record<string,unknown>){
  if(lock.current||prefPending||!navigator.onLine)return;
  if(action&&body&&!pending.current)pending.current={action,body:{...body,idempotencyKey:makeIdempotency()}};
  if(!pending.current)return;lock.current=true;setBusy(true);setError('');setNotice('');
  try{await post(base+'/'+pending.current.action,pending.current.body,{'X-CSRF-Token':csrfToken});pending.current=null;setUncertain(false);setNotice('Operação de caixa registrada.');setAmount('');setReason('');setCounted('');setClosingReason('');}
  catch(e){if(uncertain||!(e instanceof ApiError)||e.status===0||e.status>=500||e.status===429){setUncertain(true);setError('Registro não confirmado. Consulte o mesmo envio, sem repetir a operação.');}else{pending.current=null;setUncertain(false);setError(humanError(e));}}
  finally{lock.current=false;setBusy(false);if(!pending.current)await load(true);}
 }
 const shift=data?.shift,value=cents(amount),real=cents(counted),start=cents(opening);
 const blocked=busy||uncertain||prefPending;
 return <section aria-label="Turno de caixa" className="staff-cashier"><h2>Turno de caixa</h2><p>Abertura, movimentações em dinheiro e conferência do operador. Não encerra mesas.</p>{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 <button type="button" className="btn secondary small" disabled={blocked} onClick={()=>void load()}>Atualizar turno</button>
 {uncertain&&<button type="button" className="btn" disabled={busy} onClick={()=>void execute()}>Consultar mesma operação</button>}
 {data&&canConfigure&&!shift&&<button type="button" className="btn secondary" disabled={blocked} onClick={async()=>{if(await askConfirm(data.enabled?'Desativar controle de turnos? Todos os caixas precisam estar fechados.':'Ativar controle de turnos? Recebimentos passarão a exigir caixa aberto para o operador.'))void execute('configure',{enabled:!data.enabled,expectedRevision:data.settingsRevision});}}>{data.enabled?'Desativar controle de turnos':'Ativar controle de turnos'}</button>}
 {data&&!data.enabled&&<p>Controle de turnos desativado neste restaurante. Os recebimentos atuais continuam funcionando.</p>}
 {data?.enabled&&!shift&&<form onSubmit={e=>{e.preventDefault();if(start!==null)void execute('open',{registerLabel:label,openingCents:start});}}><fieldset disabled={blocked}><h3>Abrir caixa</h3><label>Identificação do caixa<input required maxLength={24} value={label} onChange={e=>setLabel(e.target.value)}/></label><label>Dinheiro inicial<input inputMode="decimal" required value={opening} onChange={e=>setOpening(e.target.value)}/></label><button className="btn" disabled={start===null||!label.trim()}>Abrir caixa</button></fieldset></form>}
 {shift&&<><h3>Caixa {shift.registerLabel} · aberto</h3><div className="staff-cash-kpis">{[[money(shift.openingCents),'Dinheiro inicial'],[money(shift.cashReceivedCents),'Recebimentos em dinheiro (líquidos)'],[money(shift.supplyCents),'Suprimentos'],[money(shift.withdrawalCents),'Sangrias'],[money(shift.expectedCents),'Dinheiro esperado']].map(([v,k])=><div key={String(k)}><strong>{v}</strong><span>{k}</span></div>)}</div>
 <h4>Recebimentos por meio</h4>{shift.methods.map(m=><p key={m.method}>{names[m.method]??m.method} · {money(m.netCents)}</p>)}
 <form onSubmit={e=>{e.preventDefault();if(value!==null&&value>0)void execute('movement',{shiftId:shift.id,expectedRevision:shift.revision,kind:movement,amountCents:value,reason:reason.trim()});}}><fieldset disabled={blocked}><h3>Movimentar dinheiro</h3><label>Tipo<select value={movement} onChange={e=>setMovement(e.target.value as 'SUPPLY'|'WITHDRAWAL')}><option value="SUPPLY">Suprimento — entrada</option><option value="WITHDRAWAL">Sangria — retirada</option></select></label><label>Valor da movimentação<input inputMode="decimal" required value={amount} onChange={e=>setAmount(e.target.value)}/></label><label>Motivo da movimentação<input required minLength={2} maxLength={160} value={reason} onChange={e=>setReason(e.target.value)}/></label><button className="btn" disabled={value===null||value<=0||reason.trim().length<2||movement==='WITHDRAWAL'&&value>shift.expectedCents}>Registrar movimentação</button></fieldset></form>
 <h4>Movimentações recentes</h4>{shift.movements.map(m=><p key={m.id}>{m.kind==='SUPPLY'?'Suprimento':'Sangria'} · {money(m.amountCents)} · {m.reason}</p>)}
 <form onSubmit={async e=>{e.preventDefault();if(real===null||!await askConfirm('Encerrar este turno de caixa? Mesas e comandas permanecem abertas.'))return;void execute('close',{shiftId:shift.id,expectedRevision:shift.revision,countedCents:real,reason:closingReason.trim()});}}><fieldset disabled={blocked}><h3>Fechar caixa</h3><label>Dinheiro contado<input inputMode="decimal" required value={counted} onChange={e=>setCounted(e.target.value)}/></label>{real!==null&&<p>Diferença da contagem: {money(real-shift.expectedCents)}</p>}<label>Justificativa da diferença<input maxLength={160} value={closingReason} onChange={e=>setClosingReason(e.target.value)}/></label><button className="btn" disabled={real===null||real!==shift.expectedCents&&closingReason.trim().length<2}>Fechar caixa</button></fieldset></form></>}
 {canConfigure&&<StaffPdvPreferences csrfToken={csrfToken} active={active} disabled={busy||uncertain} onPendingChange={setPrefPending}/>}
 {data?.last&&!shift&&<p>Último caixa {data.last.registerLabel} encerrado · contado {money(data.last.countedCents)} · diferença {money(data.last.differenceCents)}.</p>}
 </section>;
}
