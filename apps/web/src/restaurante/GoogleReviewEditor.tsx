import {useEffect,useState,type FormEvent} from 'react';
import {Check,ExternalLink,MessageSquareHeart,RefreshCcw,ShieldCheck} from 'lucide-react';
import {api,ApiError,humanError} from '../shared/api';
import {safeGoogleReviewUrl,type GoogleReviewSettings} from '../../../../services/api/src/googleReview';
import {askConfirm} from '../shared/confirmDialog';

type GoogleReviewResponse={settings:GoogleReviewSettings;version:number};
const empty=():GoogleReviewSettings=>({enabled:false,url:''});

/** Configuração por restaurante. O convite nunca é uma condição para pagar ou encerrar a conta. */
export function GoogleReviewEditor({onDirtyChange}:{onDirtyChange:(dirty:boolean)=>void}){
 const [draft,setDraft]=useState<GoogleReviewSettings>(empty);
 const [saved,setSaved]=useState<GoogleReviewSettings>(empty);
 const [version,setVersion]=useState(0);
 const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false);
 const [error,setError]=useState(''),[message,setMessage]=useState('');
 const dirty=JSON.stringify(draft)!==JSON.stringify(saved);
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
  void api<GoogleReviewResponse>('/restaurant/google-review')
   .then(result=>{if(active){setDraft(result.settings);setSaved(result.settings);setVersion(result.version);}})
   .catch(e=>{if(active)setError(humanError(e));})
   .finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[]);
 const reload=async()=>{
  if(dirty&&!await askConfirm('Descartar o link de avaliação não salvo e recarregar?'))return;
  setLoading(true);setError('');setMessage('');
  try{const result=await api<GoogleReviewResponse>('/restaurant/google-review');setDraft(result.settings);setSaved(result.settings);setVersion(result.version);}
  catch(e){setError(humanError(e));}finally{setLoading(false);}
 };
 const save=async(event:FormEvent)=>{
  event.preventDefault();if(!dirty||saving||loading)return;
  setSaving(true);setError('');setMessage('');
  try{
   const result=await api<GoogleReviewResponse>('/restaurant/google-review',{method:'PUT',body:JSON.stringify({version,settings:draft})});
   setDraft(result.settings);setSaved(result.settings);setVersion(result.version);
   setMessage('Preferência salva. O convite só poderá aparecer após a equipe concluir a conta.');
  }catch(e){
   if(e instanceof ApiError&&e.code==='GOOGLE_REVIEW_CONFLICT')setError('Outro dispositivo alterou o convite. Recarregue para verificar antes de salvar.');
   else if(e instanceof ApiError&&e.code==='INVALID_GOOGLE_REVIEW_SETTINGS')setError('Informe o link oficial de avaliação do Google (começando com https://) e confirme a opção de exibição.');
   else setError(humanError(e));
  }finally{setSaving(false);}
 };
 if(loading)return <section className="restaurant-google-review" role="status" aria-label="Carregando avaliação Google"><div className="restaurant-shimmer heading"/><div className="restaurant-shimmer kpi"/></section>;
 return <form className="restaurant-google-review" onSubmit={e=>void save(e)}>
  <div className="restaurant-guest-heading">
   <div><div className="restaurant-eyebrow">APÓS O ATENDIMENTO</div><h2>Convite para avaliar no Google</h2>
    <p>Uma sugestão discreta e totalmente opcional, mostrada somente depois de a equipe concluir a conta.</p></div>
   <button type="button" className="btn secondary small" disabled={saving} onClick={()=>void reload()}><RefreshCcw size={16}/> Recarregar</button>
  </div>
  {error&&<div className="notice error" role="alert">{error}</div>}
  {message&&<div className="notice success" role="status"><Check size={16}/>{message}</div>}
  <div className="restaurant-google-review-panel">
   <label className="toggle"><input type="checkbox" checked={draft.enabled} onChange={e=>setDraft(previous=>({...previous,enabled:e.target.checked}))}/> Ativar convite após a conta ser concluída</label>
   <label>Link oficial de avaliação do restaurante no Google
    <input inputMode="url" type="url" maxLength={500} placeholder="https://g.page/r/SEU-ID/review" value={draft.url}
      onChange={e=>setDraft(previous=>({...previous,url:e.target.value}))}/>
   </label>
   <p className="restaurant-google-review-hint"><MessageSquareHeart size={17}/> Copie o link em seu Perfil da Empresa no Google: “Ler avaliações” → “Receber mais avaliações”. Não é necessário conectar sua conta Google ao Orquestra Restaurante.</p>
   <p className="restaurant-google-review-hint"><ShieldCheck size={17}/> O convite não dá direito a novos pedidos, não registra notas ou opiniões e não influencia o encerramento da conta.</p>
   {draft.url&&safeGoogleReviewUrl(draft.url)&&<a href={draft.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="restaurant-google-review-test"><ExternalLink size={15}/> Conferir link no Google</a>}
  </div>
  <div className="restaurant-guest-form-footer">
   <span>Apenas as visitas encerradas com conta concluída poderão receber o convite.</span>
   <button type="submit" className="btn" disabled={loading||saving||!dirty}>{saving?'Salvando…':dirty?'Salvar convite':'Convite salvo'}</button>
  </div>
 </form>;
}
