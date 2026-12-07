import {useEffect,useState,type FormEvent} from 'react';
import {ArrowDown,ArrowUp,BellRing,BookOpen,Check,ClipboardList,Receipt,RefreshCcw,RotateCcw} from 'lucide-react';
import {api,ApiError,humanError} from '../shared/api';
import {DEFAULT_NFC_BUTTON_ORDER,type NfcButtonId} from '../../../../services/api/src/nfcButtonOrder';
import {askConfirm} from '../shared/confirmDialog';

type OrderResponse={order:NfcButtonId[];version:number};
const LABELS:Record<NfcButtonId,string>={MENU:'Ver Cardápio',WAITER:'Chamar Garçom',BILL:'Pedir a Conta',QUICK:'Solicitações rápidas'};
const ICONS={MENU:BookOpen,WAITER:BellRing,BILL:Receipt,QUICK:ClipboardList};

export function NfcButtonOrderEditor({onDirtyChange}:{onDirtyChange:(dirty:boolean)=>void}){
 const [draft,setDraft]=useState<NfcButtonId[]>([...DEFAULT_NFC_BUTTON_ORDER]);
 const [saved,setSaved]=useState<NfcButtonId[]>([...DEFAULT_NFC_BUTTON_ORDER]);
 const [version,setVersion]=useState(0);
 const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false);
 const [error,setError]=useState(''),[message,setMessage]=useState('');
 const dirty=JSON.stringify(draft)!==JSON.stringify(saved);
 useEffect(()=>{onDirtyChange(dirty);},[dirty,onDirtyChange]);
 useEffect(()=>()=>onDirtyChange(false),[onDirtyChange]);
 useEffect(()=>{
  if(!dirty)return;
  const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};
  window.addEventListener('beforeunload',warn);
  return()=>window.removeEventListener('beforeunload',warn);
 },[dirty]);
 useEffect(()=>{
  let mounted=true;
  void api<OrderResponse>('/restaurant/nfc-button-order')
   .then(r=>{if(mounted){setDraft(r.order);setSaved(r.order);setVersion(r.version);}})
   .catch(e=>{if(mounted)setError(humanError(e));})
   .finally(()=>{if(mounted)setLoading(false);});
  return()=>{mounted=false;};
 },[]);
 const reload=async()=>{
  if(dirty&&!await askConfirm('Descartar a ordem não salva e carregar a configuração atual?'))return;
  setLoading(true);setError('');setMessage('');
  try{const r=await api<OrderResponse>('/restaurant/nfc-button-order');setDraft(r.order);setSaved(r.order);setVersion(r.version);}
  catch(e){setError(humanError(e));}
  finally{setLoading(false);}
 };
 const move=(index:number,step:number)=>{
  setMessage('');
  setDraft(previous=>{
   const target=index+step;if(target<0||target>=previous.length)return previous;
   const next=[...previous];[next[index],next[target]]=[next[target],next[index]];return next;
  });
 };
 const save=async(e:FormEvent)=>{
  e.preventDefault();if(!dirty||loading||saving)return;
  setSaving(true);setError('');setMessage('');
  try{
   const r=await api<OrderResponse>('/restaurant/nfc-button-order',{method:'PUT',body:JSON.stringify({order:draft,version})});
   setDraft(r.order);setSaved(r.order);setVersion(r.version);
   setMessage('Ordem salva para todas as mesas deste restaurante.');
  }catch(e){
   if(e instanceof ApiError&&e.code==='NFC_BUTTON_ORDER_CONFLICT')setError('A ordem foi alterada em outro dispositivo. Recarregue antes de salvar novamente.');
   else if(e instanceof ApiError&&e.code==='INVALID_NFC_BUTTON_ORDER')setError('A ordem deve conter os quatro botões, sem repetições.');
   else setError(humanError(e));
  }finally{setSaving(false);}
 };
 return <form className="restaurant-nfc-order-config" onSubmit={e=>void save(e)}>
  <div className="restaurant-guest-heading">
   <div><div className="restaurant-eyebrow">EXPERIÊNCIA DO CLIENTE</div><h2>Ordem dos botões NFC</h2>
    <p>Organize os cartões na tela do cliente. Use as setas para mudar a posição e salve para aplicar em todas as mesas.</p></div>
   <button type="button" className="btn secondary small" onClick={()=>void reload()} disabled={loading||saving}><RefreshCcw size={16}/> Recarregar</button>
  </div>
  {error&&<div className="notice error" role="alert">{error}</div>}
  {message&&<div className="notice success" role="status"><Check size={16}/>{message}</div>}
  <div className="restaurant-nfc-order-content">
   <div className="restaurant-nfc-order-list" aria-label="Ordem dos botões na tela NFC">
    {draft.map((id,index)=>{
     const Icon=ICONS[id];
     return <div className="restaurant-nfc-order-row" key={id}>
      <span className="restaurant-nfc-order-number" aria-hidden="true">{index+1}</span>
      <Icon size={20} aria-hidden="true"/>
      <strong>{LABELS[id]}</strong>
      <div className="restaurant-nfc-order-controls">
       <button type="button" disabled={loading||saving||index===0} onClick={()=>move(index,-1)} title="Mover acima" aria-label={'Mover '+LABELS[id]+' para cima'}><ArrowUp size={18}/></button>
       <button type="button" disabled={loading||saving||index===draft.length-1} onClick={()=>move(index,1)} title="Mover abaixo" aria-label={'Mover '+LABELS[id]+' para baixo'}><ArrowDown size={18}/></button>
      </div>
     </div>;
    })}
   </div>
   <p className="restaurant-nfc-order-note">Cardápio e Solicitações rápidas continuam aparecendo somente quando disponíveis. A ordem não altera a prioridade de atendimento: Conta → Garçom → Rápidos.</p>
   <button type="button" className="btn secondary small" disabled={loading||saving} onClick={()=>{setDraft([...DEFAULT_NFC_BUTTON_ORDER]);setMessage('');}}><RotateCcw size={16}/> Restaurar ordem padrão</button>
  </div>
  <div className="restaurant-guest-form-footer">
   <span>{loading?'Carregando preferência…':dirty?'Alterações ainda não salvas':'Ordem atual salva'}</span>
   <button type="submit" className="btn" disabled={loading||saving||!dirty}>{saving?'Salvando…':'Salvar ordem'}</button>
  </div>
 </form>;
}
