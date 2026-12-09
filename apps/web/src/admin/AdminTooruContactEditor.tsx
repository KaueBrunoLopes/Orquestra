import {useEffect,useState,type FormEvent} from 'react';
import {Check,ExternalLink,MessageCircle,RefreshCcw,ShieldCheck} from 'lucide-react';
import {api,ApiError,humanError} from '../shared/api';
import {EMPTY_TOORU_CONTACT,safeTooruContactUrl,type TooruContactSettings} from '../../../../services/api/src/tooruContact';
import {askConfirm} from '../shared/confirmDialog';

type TooruContactResponse={settings:TooruContactSettings;version:number};

/** Botão público único da marca TOORU, nunca administrado por um restaurante. */
export function AdminTooruContactEditor({onDirtyChange}:{onDirtyChange:(dirty:boolean)=>void}){
 const [draft,setDraft]=useState<TooruContactSettings>({...EMPTY_TOORU_CONTACT});
 const [saved,setSaved]=useState<TooruContactSettings>({...EMPTY_TOORU_CONTACT});
 const [version,setVersion]=useState(0);
 const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false);
 const [error,setError]=useState(''),[message,setMessage]=useState('');
 const dirty=draft.enabled!==saved.enabled||draft.url!==saved.url;
 const valid=(!draft.url.trim()||safeTooruContactUrl(draft.url.trim()))&&(!draft.enabled||!!draft.url.trim());
 useEffect(()=>{onDirtyChange(dirty);},[dirty,onDirtyChange]);
 useEffect(()=>()=>onDirtyChange(false),[onDirtyChange]);
 useEffect(()=>{
  if(!dirty)return;
  const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
  window.addEventListener('beforeunload',warn);
  return()=>window.removeEventListener('beforeunload',warn);
 },[dirty]);
 useEffect(()=>{
  let active=true;
  void api<TooruContactResponse>('/admin/tooru-contact')
   .then(result=>{if(active){setDraft(result.settings);setSaved(result.settings);setVersion(result.version);}})
   .catch(e=>{if(active)setError(humanError(e));})
   .finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[]);
 async function reload(){
  if(dirty&&!await askConfirm('Descartar alterações do link TOORU que ainda não foram salvas?'))return;
  setLoading(true);setError('');setMessage('');
  try{
   const result=await api<TooruContactResponse>('/admin/tooru-contact');
   setDraft(result.settings);setSaved(result.settings);setVersion(result.version);
  }catch(e){setError(humanError(e));}finally{setLoading(false);}
 }
 async function save(event:FormEvent){
  event.preventDefault();
  if(!dirty||saving||loading||!valid)return;
  setSaving(true);setError('');setMessage('');
  try{
   const result=await api<TooruContactResponse>('/admin/tooru-contact',{
    method:'PUT',body:JSON.stringify({settings:{enabled:draft.enabled,url:draft.url.trim()},version})
   });
   setSaved(result.settings);setDraft(result.settings);setVersion(result.version);
   setMessage(result.settings.enabled?'Link salvo! O botão Fale conosco já está habilitado nos rodapés NFC.':'Configuração salva. O botão está oculto nos rodapés NFC.');
  }catch(e){
   if(e instanceof ApiError&&e.code==='TOORU_CONTACT_CONFLICT')
    setError('O link foi atualizado por outro administrador. Recarregue para conferir antes de salvar.');
   else if(e instanceof ApiError&&e.code==='INVALID_TOORU_CONTACT_SETTINGS')
    setError('Informe um endereço HTTPS válido para ativar o botão.');
   else setError(humanError(e));
  }finally{setSaving(false);}
 }
 return <section className="panel admin-tooru-contact-card" aria-labelledby="admin-tooru-contact-title">
  <div className="admin-tooru-contact-heading">
   <div>
    <div className="eyebrow">DIVULGAÇÃO DA PLATAFORMA</div>
    <h2 id="admin-tooru-contact-title"><MessageCircle size={20} aria-hidden="true"/> Fale conosco — TOORU</h2>
    <p>Configure o botão de contato exibido abaixo do logotipo e da assinatura TOORU na página NFC dos clientes. É um endereço único para todos os restaurantes.</p>
   </div>
   <button type="button" className="btn secondary small" disabled={loading||saving} onClick={()=>void reload()}><RefreshCcw size={15}/> Recarregar</button>
  </div>
  {loading?<p role="status" className="hint">Carregando configuração de contato…</p>:<form className="admin-tooru-contact-form" onSubmit={e=>void save(e)}>
   {error&&<div className="notice error" role="alert">{error}</div>}
   {message&&<div className="notice success" role="status"><Check size={16}/>{message}</div>}
   <label>Endereço para contato
    <input type="url" inputMode="url" autoComplete="off" maxLength={500}
     placeholder="https://toorusolucoes.com.br"
     value={draft.url} onChange={event=>{
      const url=event.target.value;
      setDraft(previous=>({...previous,url,enabled:url.trim()?previous.enabled:false}));
     }}/>
   </label>
   <label className="toggle admin-tooru-contact-toggle">
    <input type="checkbox" checked={draft.enabled} disabled={!draft.url.trim()}
     onChange={event=>setDraft(previous=>({...previous,enabled:event.target.checked}))}/>
    Exibir o botão “Fale conosco” no rodapé das páginas NFC
   </label>
   {draft.url.trim()&&!safeTooruContactUrl(draft.url.trim())&&
    <p className="admin-tooru-contact-validation" role="alert">Use um endereço HTTPS válido, sem credenciais, IP local ou espaços.</p>}
   <div className="admin-tooru-contact-bottom">
    <span><ShieldCheck size={15} aria-hidden="true"/> O endereço é controlado apenas pelo Admin TOORU, com autenticação multifator.</span>
    <div className="admin-tooru-contact-actions">
     {draft.url&&safeTooruContactUrl(draft.url.trim())&&<a href={draft.url.trim()} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="btn secondary small">
      <ExternalLink size={15}/> Abrir link
     </a>}
     <button type="submit" className="btn" disabled={loading||saving||!dirty||!valid}>
      {saving?'Salvando…':dirty?'Salvar contato':'Contato salvo'}
     </button>
    </div>
   </div>
  </form>}
 </section>;
}
