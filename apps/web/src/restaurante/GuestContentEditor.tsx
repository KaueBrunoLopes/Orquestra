import {useEffect,useState,type FormEvent} from 'react';
import {Check,Globe2,Info,Link2,RefreshCcw,ShieldAlert,Sparkles,Wifi} from 'lucide-react';
import {api,ApiError,humanError} from '../shared/api';
import {askConfirm} from '../shared/confirmDialog';

type TextField={enabled:boolean;text:string};
type SocialField={enabled:boolean;url:string};
type SocialKey='instagram'|'facebook'|'tiktok'|'whatsapp'|'website';
export type GuestContent={
 wifi:{enabled:boolean;ssid:string;note:string;password?:string};
 hours:TextField;
 accessibility:TextField;
 notice:TextField;
 social:Record<SocialKey,SocialField>;
 highlight:{enabled:boolean;title:string;subtitle:string;photoUrl?:string};
};
type GuestContentResponse={content:GuestContent;version:number};
const socials=[
 ['instagram','Instagram','https://www.instagram.com/seuperfil'],
 ['facebook','Facebook','https://www.facebook.com/suapagina'],
 ['tiktok','TikTok','https://www.tiktok.com/@seuperfil'],
 ['whatsapp','WhatsApp','https://wa.me/5567999999999'],
 ['website','Site oficial','https://seurestaurante.com.br']
] as const;
const empty=():GuestContent=>({
 wifi:{enabled:false,ssid:'',note:''},
 hours:{enabled:false,text:''},accessibility:{enabled:false,text:''},notice:{enabled:false,text:''},
 social:{instagram:{enabled:false,url:''},facebook:{enabled:false,url:''},tiktok:{enabled:false,url:''},whatsapp:{enabled:false,url:''},website:{enabled:false,url:''}},
 highlight:{enabled:false,title:'',subtitle:''}
});
/** Conteúdo salvo antes do destaque (06/12/2026) não tem o campo: completa com desligado. */
const withHighlight=(c:Omit<GuestContent,'highlight'>&{highlight?:GuestContent['highlight']}):GuestContent=>({...c,highlight:c.highlight??{enabled:false,title:'',subtitle:''}});
export function GuestContentEditor({onDirtyChange}:{onDirtyChange:(dirty:boolean)=>void}){
 const [draft,setDraft]=useState<GuestContent>(empty);
 const [saved,setSaved]=useState<GuestContent>(empty);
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
 const load=async(allowDiscard=false)=>{
  if(!allowDiscard&&dirty&&!await askConfirm('Descartar as alterações não salvas e carregar os dados atuais?'))return;
  setLoading(true);setError('');setMessage('');
  try{
   const result=await api<GuestContentResponse>('/restaurant/guest-content');
   const c=withHighlight(result.content);setDraft(c);setSaved(c);setVersion(result.version);
  }catch(e){setError(humanError(e));}finally{setLoading(false);}
 };
 useEffect(()=>{
  let active=true;
  void api<GuestContentResponse>('/restaurant/guest-content').then(result=>{
   if(active){const c=withHighlight(result.content);setDraft(c);setSaved(c);setVersion(result.version);}
  }).catch(e=>{if(active)setError(humanError(e));}).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[]);
 const setHighlight=(fields:Partial<GuestContent['highlight']>)=>setDraft(p=>({...p,highlight:{...p.highlight,...fields}}));
 const toggleWifi=(enabled:boolean)=>setDraft(p=>({...p,wifi:{...p.wifi,enabled}}));
 const setWifi=(key:'ssid'|'note'|'password',value:string)=>setDraft(p=>({...p,wifi:{...p.wifi,[key]:value}}));
 const toggleText=(key:'hours'|'accessibility'|'notice',enabled:boolean)=>setDraft(p=>({...p,[key]:{...p[key],enabled}}));
 const setText=(key:'hours'|'accessibility'|'notice',text:string)=>setDraft(p=>({...p,[key]:{...p[key],text}}));
 const toggleSocial=(key:SocialKey,enabled:boolean)=>setDraft(p=>({...p,social:{...p.social,[key]:{...p.social[key],enabled}}}));
 const setSocial=(key:SocialKey,url:string)=>setDraft(p=>({...p,social:{...p.social,[key]:{...p.social[key],url}}}));
 const save=async(e:FormEvent)=>{
  e.preventDefault();
  if(saving||loading||!dirty)return;
  setSaving(true);setError('');setMessage('');
  try{
   const result=await api<GuestContentResponse>('/restaurant/guest-content',{
    method:'PUT',body:JSON.stringify({version,content:draft})
   });
   const c=withHighlight(result.content);setVersion(result.version);setDraft(c);setSaved(c);
   setMessage('Informações atualizadas. A tela NFC já poderá mostrar o conteúdo habilitado.');
  }catch(e){
   if(e instanceof ApiError&&e.code==='GUEST_CONTENT_CONFLICT'){
    setError('Outro dispositivo atualizou este conteúdo. Recarregue para conferir a versão mais recente antes de salvar novamente.');
   }else if(e instanceof ApiError&&e.code==='INVALID_GUEST_CONTENT'){
    setError('Revise os campos ligados. Preencha o texto ou o link (começando com https://) e use links oficiais das redes sociais.');
   }else setError(humanError(e));
  }finally{setSaving(false);}
 };
 if(loading)return <section className="restaurant-guest-config" role="status" aria-label="Carregando informações para visitantes">
  <div className="restaurant-shimmer heading"/><div className="restaurant-shimmer kpi"/><div className="restaurant-shimmer kpi"/>
 </section>;
 return <form className="restaurant-guest-config" onSubmit={e=>void save(e)}>
  <div className="restaurant-guest-heading">
   <div><div className="restaurant-eyebrow">EXPERIÊNCIA DO CLIENTE</div><h2>Informações e redes sociais</h2>
    <p>Escolha o destaque da casa e o que aparece na opção “Informações” da tela NFC. Campos desligados não serão publicados.</p></div>
   <button type="button" className="btn secondary small" disabled={saving} onClick={()=>void load()}><RefreshCcw size={15}/> Recarregar</button>
  </div>
  <div className="restaurant-guest-security"><ShieldAlert size={20}/>
   <span>Estes dados ficam acessíveis a qualquer pessoa que abrir a página da mesa. Use apenas a rede Wi-Fi de visitantes; não informe senhas de redes internas nem informações confidenciais.</span>
  </div>
  {error&&<div className="notice error" role="alert">{error}</div>}
  {message&&<div className="notice success" role="status"><Check size={18}/>{message}</div>}
  <div className="restaurant-guest-config-grid">
   <section className="restaurant-guest-card restaurant-guest-highlight">
    <div className="restaurant-guest-card-title"><Sparkles size={20}/><h3>Destaque da casa</h3></div>
    <p className="hint">Aparece em destaque no alto da página do cliente, acima dos botões. Exemplo: "Experimente nosso combo especial".</p>
    <label className="toggle"><input type="checkbox" checked={draft.highlight.enabled} onChange={e=>setHighlight({enabled:e.target.checked})}/> Mostrar o destaque</label>
    <label>Título<input maxLength={60} value={draft.highlight.title} placeholder="Ex.: Experimente nosso combo especial" onChange={e=>setHighlight({title:e.target.value})}/></label>
    <label>Subtítulo (opcional)<input maxLength={120} value={draft.highlight.subtitle} placeholder="Ex.: Burger + fritas + bebida" onChange={e=>setHighlight({subtitle:e.target.value})}/></label>
    <label>Link da foto (opcional)<input type="url" inputMode="url" maxLength={500} value={draft.highlight.photoUrl??''} placeholder="https://..." onChange={e=>setHighlight({photoUrl:e.target.value})}/></label>
    <p className="hint">Cole o link de uma foto que já está na internet (começa com https://), como nas fotos do cardápio. Para tirar a foto, deixe o campo vazio.</p>
    {/^https:\/\/\S+$/.test(draft.highlight.photoUrl??'')&&<img className="restaurant-guest-highlight-preview" src={draft.highlight.photoUrl} alt="Prévia da foto do destaque" referrerPolicy="no-referrer"/>}
   </section>
   <section className="restaurant-guest-card">
    <div className="restaurant-guest-card-title"><Wifi size={20}/><h3>Wi-Fi de visitantes</h3></div>
    <label className="toggle"><input type="checkbox" checked={draft.wifi.enabled} onChange={e=>toggleWifi(e.target.checked)}/> Mostrar informações de Wi-Fi</label>
    <label>Nome da rede Wi-Fi<input maxLength={64} value={draft.wifi.ssid} placeholder="Ex.: Restaurante_Visitantes" onChange={e=>setWifi('ssid',e.target.value)}/></label>
    <label>Senha da rede de visitantes (opcional)<input maxLength={63} autoComplete="off" value={draft.wifi.password??''} placeholder="Ex.: bemvindo2026" onChange={e=>setWifi('password',e.target.value)}/></label>
    <p className="hint">O cliente vê a senha no botão Wi-Fi e copia com um toque. Use só a senha da rede de visitantes.</p>
    <label>Instruções ao visitante<textarea rows={2} maxLength={220} value={draft.wifi.note} placeholder="Ex.: Solicite a senha de convidados à equipe" onChange={e=>setWifi('note',e.target.value)}/></label>
   </section>
   {([
    ['hours','Horário de funcionamento','Ex.: Segunda a sábado, das 11h às 23h',350],
    ['accessibility','Acessibilidade','Ex.: Entrada sem degraus, banheiro acessível',350],
    ['notice','Outras informações','Ex.: Nosso espaço aceita animais na área externa',400]
   ] as const).map(([key,title,placeholder,max])=><section className="restaurant-guest-card" key={key}>
    <div className="restaurant-guest-card-title"><Info size={19}/><h3>{title}</h3></div>
    <label className="toggle"><input type="checkbox" checked={draft[key].enabled} onChange={e=>toggleText(key,e.target.checked)}/> Mostrar aos clientes</label>
    <label>Informação pública<textarea rows={3} maxLength={max} value={draft[key].text} placeholder={placeholder} onChange={e=>setText(key,e.target.value)}/></label>
   </section>)}
  </div>
  <section className="restaurant-guest-card restaurant-guest-social-panel">
   <div className="restaurant-guest-card-title"><Globe2 size={20}/><h3>Redes sociais e site</h3></div>
   <p>Adicione os links completos. Somente links oficiais (começando com https://) e habilitados aparecerão no celular.</p>
   <div className="restaurant-guest-social-grid">
    {socials.map(([key,label,placeholder])=><div className="restaurant-guest-social-row" key={key}>
      <label className="toggle"><input type="checkbox" checked={draft.social[key].enabled} onChange={e=>toggleSocial(key,e.target.checked)}/> {label}</label>
      <label>Link<input inputMode="url" maxLength={500} value={draft.social[key].url} placeholder={placeholder} onChange={e=>setSocial(key,e.target.value)}/></label>

    </div>)}
   </div>
  </section>
  <div className="restaurant-guest-form-footer">
   <span><Link2 size={16}/> Somente dados habilitados são exibidos ao público.</span>
   <button type="submit" className="btn" disabled={saving||!dirty}>{saving?'Salvando…':dirty?'Salvar informações':'Informações salvas'}</button>
  </div>
 </form>;
}
