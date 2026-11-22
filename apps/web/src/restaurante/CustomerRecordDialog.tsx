import {useEffect,useRef,useState,type FormEvent} from 'react';
import {AlertTriangle,Check,ShieldCheck,Trash2,X} from 'lucide-react';
import {api,ApiError,humanError} from '../shared/api';
import './CustomerRecordDialog.css';

export type CustomerRecord={id:string;name:string;phone:string;firstSeenAt:string;lastSeenAt:string;visitCount:number};

/** Acesso somente no painel autenticado; nunca publica PII no NFC nem em storage do navegador. */
export function CustomerRecordDialog({customer,onClose,onSaved}:{
 customer:CustomerRecord;onClose:()=>void;onSaved:()=>Promise<void>;
}){
 const [name,setName]=useState(customer.name),[phone,setPhone]=useState(customer.phone);
 const [deleteMode,setDeleteMode]=useState(false),[confirmName,setConfirmName]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const dialogRef=useRef<HTMLElement>(null),firstRef=useRef<HTMLInputElement>(null);
 useEffect(()=>{
  const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
  firstRef.current?.focus();
  const onKey=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.preventDefault();if(!busy)onClose();}
   if(e.key!=='Tab')return;
   const focusable=Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('input:not(:disabled),button:not(:disabled)')||[]);
   if(!focusable.length)return;
   if(e.shiftKey&&document.activeElement===focusable[0]){e.preventDefault();focusable[focusable.length-1].focus();}
   else if(!e.shiftKey&&document.activeElement===focusable[focusable.length-1]){e.preventDefault();focusable[0].focus();}
  };
  document.addEventListener('keydown',onKey);
  return()=>{document.removeEventListener('keydown',onKey);previous?.focus();};
 },[onClose,busy]);
 const save=async(e:FormEvent)=>{
  e.preventDefault();if(busy)return;
  setBusy(true);setError('');
  try{
   await api('/restaurant/customers/'+encodeURIComponent(customer.id),{
    method:'PATCH',body:JSON.stringify({intent:'CORRECT_CUSTOMER',name,phone})
   });
   await onSaved();onClose();
  }catch(e){
   if(e instanceof ApiError&&e.code==='CUSTOMER_UPDATE_CONFLICT')setError('O cadastro mudou em outra sessão ou o telefone já está associado a outro cliente. Atualize a lista.');
   else if(e instanceof ApiError&&e.code==='INVALID_CUSTOMER_IDENTITY')setError('Confira o nome e número de celular.');
   else setError(humanError(e));
  }finally{setBusy(false);}
 };
 const remove=async()=>{
  if(busy||confirmName!==customer.name)return;
  setBusy(true);setError('');
  try{
   await api('/restaurant/customers/'+encodeURIComponent(customer.id),{
    method:'DELETE',body:JSON.stringify({intent:'DELETE_CUSTOMER',confirmName})
   });
   await onSaved();onClose();
  }catch(e){
   if(e instanceof ApiError&&e.code==='CUSTOMER_UPDATE_CONFLICT')setError('Outro operador alterou o cadastro. Atualize os dados antes de excluir.');
   else setError(humanError(e));
  }finally{setBusy(false);}
 };
 return <div className="restaurant-customer-backdrop" onMouseDown={e=>{if(e.currentTarget===e.target&&!busy)onClose();}}>
  <section className="restaurant-customer-dialog" role="dialog" aria-modal="true" aria-labelledby="restaurant-customer-dialog-title" ref={dialogRef}>
   <button type="button" className="restaurant-customer-dialog-close" disabled={busy} aria-label="Fechar dados do cliente" onClick={onClose}><X size={19}/></button>
   <span className="restaurant-customer-eyebrow">BASE PRIVADA DO RESTAURANTE</span>
   <h2 id="restaurant-customer-dialog-title">Dados do cliente</h2>
   <p>Corrija informações mediante solicitação verificada. A alteração não modifica os chamados da mesa.</p>
   {error&&<div className="notice error" role="alert">{error}</div>}
   {!deleteMode?<form onSubmit={e=>void save(e)} className="restaurant-customer-dialog-form">
    <label>Nome<input ref={firstRef} type="text" autoComplete="off" maxLength={70} required minLength={2} value={name} onChange={e=>setName(e.target.value)}/></label>
    <label>Celular<input type="tel" inputMode="tel" autoComplete="off" maxLength={26} required value={phone} onChange={e=>setPhone(e.target.value)}/></label>
    <div className="restaurant-customer-dialog-hint"><ShieldCheck size={17}/> O número é autodeclarado. Antes de corrigir ou excluir dados a pedido do titular, confirme a identidade por um procedimento proporcional.</div>
    <div className="restaurant-customer-dialog-actions">
     <button className="btn secondary small" type="button" onClick={()=>setDeleteMode(true)}><Trash2 size={16}/> Excluir cadastro</button>
     <button className="btn small" type="submit" disabled={busy}><Check size={16}/>{busy?'Salvando…':'Salvar correção'}</button>
    </div>
   </form>:<div className="restaurant-customer-delete">
    <div className="restaurant-customer-delete-alert"><AlertTriangle size={20}/> A exclusão remove os dados de contato e as visitas agregadas deste cadastro no banco ativo. Não desfaz registros operacionais de chamados; backups seguem política própria.</div>
    <label>Para confirmar, digite exatamente <strong>{customer.name}</strong>
     <input ref={firstRef} type="text" autoComplete="off" value={confirmName} onChange={e=>setConfirmName(e.target.value)}/>
    </label>
    <div className="restaurant-customer-dialog-actions">
     <button className="btn secondary small" type="button" disabled={busy} onClick={()=>{setDeleteMode(false);setConfirmName('');}}>Cancelar</button>
     <button className="btn small restaurant-customer-danger" type="button" disabled={busy||confirmName!==customer.name} onClick={()=>void remove()}>
      <Trash2 size={16}/>{busy?'Excluindo…':'Excluir definitivamente'}
     </button>
    </div>
   </div>}
  </section>
 </div>;
}
