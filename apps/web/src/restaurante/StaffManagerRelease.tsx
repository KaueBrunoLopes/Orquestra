import {useRef,useState} from 'react';
import {DoorOpen} from 'lucide-react';
import {api,post,ApiError,humanError,makeIdempotency} from '../shared/api';
type Manager={id:string;name:string};
const base='/vertice/manager-release';
export function StaffManagerRelease({occupancyId,label,csrfToken,disabled=false,onReleased,onPendingChange}:{occupancyId:string;label:string;csrfToken:string;disabled?:boolean;onReleased:()=>void;onPendingChange?:(v:boolean)=>void}){
 const [managers,setManagers]=useState<Manager[]>([]),[managerId,setManagerId]=useState(''),[pin,setPin]=useState(''),[reason,setReason]=useState('Atendimento encerrado pela gerência'),[busy,setBusy]=useState(false),[error,setError]=useState(''),[uncertain,setUncertain]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null),lock=useRef(false),attempt=useRef<{occupancyId:string;managerId:string;reason:string;idempotencyKey:string}|null>(null);
 async function open(){
  if(disabled||lock.current)return;
  dialog.current?.showModal();setError('');setPin('');setBusy(true);lock.current=true;
  try{const data=await api<{managers:Manager[]}>(base+'/managers');setManagers(data.managers);if(!attempt.current)setManagerId(data.managers.length===1?data.managers[0].id:'');}
  catch(e){setError(humanError(e));}finally{lock.current=false;setBusy(false);}
 }
 function close(){if(lock.current)return;setPin('');dialog.current?.close();trigger.current?.focus();}
 async function submit(){
  if(lock.current||disabled||!managerId||!/^\d{6,8}$/.test(pin)||reason.trim().length<5||!navigator.onLine)return;
  if(!attempt.current)attempt.current={occupancyId,managerId,reason:reason.trim(),idempotencyKey:makeIdempotency()};
  lock.current=true;setBusy(true);setError('');onPendingChange?.(true);
  try{
   const r=await post<{released:number}>(base,{...attempt.current,pin},{'X-CSRF-Token':csrfToken});
   if(r.released!==1)throw Error('Resposta de liberação não confirmada');
   attempt.current=null;setUncertain(false);setPin('');dialog.current?.close();onReleased();
  }catch(e){
   if(!(e instanceof ApiError)||e.status===0||e.status>=500){setUncertain(true);setError('Envio não confirmado. Digite o PIN novamente e toque em “Conferir se foi registrado”, ou atualize as mesas.');}
   else{if(!uncertain){attempt.current=null;setError(humanError(e));}else setError('A liberação anterior não foi confirmada. '+humanError(e)+' Atualize as mesas antes de iniciar outra ação.');}
  }finally{setPin('');lock.current=false;setBusy(false);onPendingChange?.(false);}
 }
 return <div className="staff-manager-release-action"><button ref={trigger} type="button" className="btn secondary small staff-manager-release-button" disabled={disabled||busy} onClick={()=>void open()}><DoorOpen size={17} aria-hidden="true"/> Liberar mesa (gerente)</button>
 <dialog ref={dialog} className="staff-manager-release-dialog" aria-label="Liberação gerencial de mesa" onCancel={e=>{e.preventDefault();close();}}>
 <h2>Liberar {label}</h2><p>Libera a mesa mesmo com saldo, taxa, desconto ou produção pendente. Não registra quitação nem apaga valores. A ocorrência ficará no histórico.</p>
 <form onSubmit={e=>{e.preventDefault();void submit();}}><fieldset disabled={busy}>
 <label>Gerente<select required value={managerId} disabled={uncertain} onChange={e=>setManagerId(e.target.value)}><option value="">Selecione</option>{managers.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
 <label>PIN do gerente<input type="password" inputMode="numeric" autoComplete="off" required minLength={6} maxLength={8} value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,'').slice(0,8))}/></label>
 <label>Motivo da liberação<input value={reason} disabled={uncertain} maxLength={200} minLength={5} required onChange={e=>setReason(e.target.value)}/></label>
 {error&&<p role="alert">{error}</p>}{!managers.length&&!busy&&<p>Nenhum gerente disponível. A gerência também pode liberar diretamente no painel do restaurante.</p>}
 <div className="inline-controls"><button type="button" className="btn secondary" onClick={close}>Voltar</button><button type="submit" className="btn" disabled={!managerId||pin.length<6||reason.trim().length<5}>{uncertain?'Conferir se foi registrado':'Confirmar liberação'}</button></div>
 </fieldset></form>{busy&&<p role="status">Verificando…</p>}</dialog></div>;
}
