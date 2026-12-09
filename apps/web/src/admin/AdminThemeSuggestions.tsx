import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {Sparkles,BellRing,Receipt,BookOpen,CheckCircle2,RotateCcw} from 'lucide-react';
import {api,humanError} from '../shared/api';
import {ClientThemeDecor,themeRootProps,useThemeFont} from '../cliente/ClientThemeDecor';
import {THEME_FONTS,THEME_MOTIONS,THEME_BUTTONS,type ClientTheme} from '../../../../services/api/src/clientTheme';
import './adminTheme.css';
import {askConfirm} from '../shared/confirmDialog';

type ThemeState={theme:ClientTheme|null;updatedAt:string|null;aiAvailable:boolean;model:string|null;csrfToken:string};
type SuggestionsResult={suggestions:ClientTheme[];basedOnLogo:boolean;notice:string|null};

const MOTION_LABEL:Record<keyof typeof THEME_MOTIONS,string>={flutuar:'Flutuando',chamas:'Chamas',brilho:'Brilho',ondas:'Ondas',confete:'Confete',pulso:'Pulsando',parado:'Sem movimento'};
const BUTTON_LABEL:Record<keyof typeof THEME_BUTTONS,string>={vidro:'Vidro',solido:'Sólidos',contorno:'Contorno'};

/** Miniatura da página do cliente com o tema aplicado (botões ilustrativos, sem ação). */
function ThemeMiniPreview({theme,name,logoUrl,coverUrl}:{theme:ClientTheme;name:string;logoUrl:string;coverUrl:string}){
 useThemeFont(theme);
 const themed=themeRootProps(theme,!!coverUrl);
 const style={'--restaurant-primary':theme.primaryColor,'--restaurant-accent':theme.accentColor,...themed.style} as CSSProperties;
 return <div className="client-app client-experience brand-preview admin-theme-mini" style={style} {...themed.attrs} data-ui="blue-gray" data-ui-theme="light" data-cover={coverUrl?'full':undefined} aria-hidden="true">
  <div className="client-experience-backdrop" style={coverUrl?{backgroundImage:`url(${JSON.stringify(coverUrl)})`}:undefined}/>
  <div className="client-experience-overlay"/>
  <ClientThemeDecor theme={theme}/>
  <div className="client-experience-surface">
   <header className="client-experience-header">
    <div className="client-experience-brand">{logoUrl?<img src={logoUrl} alt="" referrerPolicy="no-referrer"/>:<span className="client-experience-wordmark">{name||'Restaurante'}</span>}</div>
   </header>
   <main className="client-experience-main">
    <div className="client-experience-intro"><span className="client-table-chip">MESA 01</span><h1>Como podemos ajudar?</h1></div>
    <div className="client-experience-actions">
     <div className="menu-link client-action client-action-light" data-action="menu"><span className="client-action-icon"><BookOpen size={22}/></span><span className="client-action-copy"><strong>Ver Cardápio</strong></span></div>
     <div className="service-tile client-action client-action-primary" data-action="waiter"><span className="client-action-icon"><BellRing size={22}/></span><span className="client-action-copy"><strong>Chamar Garçom</strong></span></div>
     <div className="service-tile client-action client-action-light" data-action="bill"><span className="client-action-icon"><Receipt size={22}/></span><span className="client-action-copy"><strong>Pedir a Conta</strong></span></div>
    </div>
   </main>
  </div>
 </div>;
}

/** Botão "Personalizar com IA" (pedido do proprietário, 06/12/2026): a IA estuda a logo e propõe 3 temas
 *  (cores, fonte parecida com a da logo, ícones e emojis relacionados, animação). Nada muda até escolher um. */
export function AdminThemeSuggestions({restaurantId,restaurantName,logoUrl,savedLogoUrl,coverUrl,onApplied,onThemeLoaded}:{
 restaurantId:string;restaurantName:string;logoUrl:string;savedLogoUrl:string;coverUrl:string;
 onApplied:(theme:ClientTheme)=>void;onThemeLoaded:(theme:ClientTheme|null)=>void;
}){
 const [state,setState]=useState<ThemeState|null>(null);
 const [result,setResult]=useState<SuggestionsResult|null>(null);
 const [busy,setBusy]=useState<'generate'|'apply'|'remove'|null>(null);
 const [error,setError]=useState(''),[notice,setNotice]=useState('');
 const loaded=useRef('');
 const base=`/admin/restaurants/${restaurantId}/client-theme`;
 useEffect(()=>{
  let active=true;loaded.current=restaurantId;
  setState(null);setResult(null);setError('');setNotice('');
  api<ThemeState>(base).then(data=>{if(active&&loaded.current===restaurantId){setState(data);onThemeLoaded(data.theme);}})
   .catch(e=>{if(active)setError(humanError(e));});
  return()=>{active=false;};
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[restaurantId]);
 async function generate(){
  if(!state||busy)return;
  setBusy('generate');setError('');setNotice('');setResult(null);
  try{
   const body=logoUrl.trim()&&logoUrl.trim()!==savedLogoUrl?{logoUrl:logoUrl.trim()}:{};
   const data=await api<SuggestionsResult>(base+'/suggestions',{method:'POST',headers:{'X-CSRF-Token':state.csrfToken},body:JSON.stringify(body)});
   setResult(data);
  }catch(e){setError(humanError(e));}
  finally{setBusy(null);}
 }
 async function apply(theme:ClientTheme){
  if(!state||busy)return;
  if(!await askConfirm(`Aplicar o tema "${theme.name}" na página do cliente? As cores principal e de apoio também serão trocadas.`))return;
  setBusy('apply');setError('');
  try{
   const saved=await api<{theme:ClientTheme;updatedAt:string}>(base,{method:'PUT',headers:{'X-CSRF-Token':state.csrfToken},body:JSON.stringify({theme})});
   setState({...state,theme:saved.theme,updatedAt:saved.updatedAt});setResult(null);
   setNotice(`Tema "${saved.theme.name}" aplicado. Os clientes veem a mudança em até 20 segundos.`);
   onApplied(saved.theme);
  }catch(e){setError(humanError(e));}
  finally{setBusy(null);}
 }
 async function remove(){
  if(!state?.theme||busy)return;
  if(!await askConfirm('Remover o tema da página do cliente? As cores atuais continuam; somem a fonte, os ícones, os emojis e a animação.'))return;
  setBusy('remove');setError('');
  try{
   await api(base,{method:'DELETE',headers:{'X-CSRF-Token':state.csrfToken}});
   setState({...state,theme:null,updatedAt:null});setNotice('Tema removido. A página do cliente voltou ao visual padrão.');onThemeLoaded(null);
  }catch(e){setError(humanError(e));}
  finally{setBusy(null);}
 }
 return <section className="panel admin-theme-ai" aria-labelledby="admin-theme-ai-title">
  <div className="admin-theme-ai-head">
   <div>
    <p className="eyebrow"><Sparkles size={14} aria-hidden="true"/> PERSONALIZAR COM IA</p>
    <h2 id="admin-theme-ai-title">Tema da página do cliente a partir da logo</h2>
    <p>A IA estuda as cores, os símbolos e a letra da logo e propõe 3 temas, com fonte parecida, ícones e emojis relacionados e uma animação. Nada muda até você escolher um.</p>
   </div>
   <button type="button" className="btn admin-theme-ai-generate" disabled={!state||!state.aiAvailable||!!busy} onClick={()=>void generate()}>
    <Sparkles size={17} aria-hidden="true"/> {busy==='generate'?'Gerando sugestões…':result?'Gerar outras 3':'Gerar 3 sugestões com IA'}
   </button>
  </div>
  {state&&!state.aiAvailable&&<p className="hint" role="status">A IA ainda não está ligada neste ambiente.</p>}
  {busy==='generate'&&<p className="hint" role="status" aria-live="polite">A IA está estudando a logo. Isso leva de 10 a 40 segundos.</p>}
  {state?.theme&&<div className="admin-theme-ai-current">
   <CheckCircle2 size={18} aria-hidden="true"/>
   <span>Tema aplicado: <strong>{state.theme.name}</strong></span>
   <button type="button" className="btn secondary small" disabled={!!busy} onClick={()=>void remove()}><RotateCcw size={15} aria-hidden="true"/> Remover tema</button>
  </div>}
  {error&&<div className="notice error" role="alert">{error}</div>}
  {notice&&<div className="notice success" role="status">{notice}</div>}
  {result?.notice&&<p className="hint admin-theme-ai-logo-notice" role="status">{result.notice}</p>}
  {result&&<div className="admin-theme-ai-grid">
   {result.suggestions.map((theme,index)=><article className="admin-theme-ai-card" key={index+theme.name}>
    <ThemeMiniPreview theme={theme} name={restaurantName} logoUrl={logoUrl} coverUrl={coverUrl}/>
    <div className="admin-theme-ai-copy">
     <span className="admin-theme-ai-index">Sugestão {index+1}</span>
     <h3>{theme.name}</h3>
     {theme.description&&<p>{theme.description}</p>}
     <div className="admin-theme-ai-swatches" aria-label="Cores do tema">
      {[theme.primaryColor,theme.accentColor,...theme.background.colors].map((color,i)=><span key={i} title={color} style={{background:color}}/>)}
     </div>
     <ul className="admin-theme-ai-tags">
      <li>Fonte {THEME_FONTS[theme.font].family}</li>
      <li>{MOTION_LABEL[theme.motion]}</li>
      <li>Botões: {BUTTON_LABEL[theme.buttons]}</li>
      <li aria-label="Emojis">{theme.emojis.join(' ')}</li>
     </ul>
     <button type="button" className="btn small" disabled={!!busy} onClick={()=>void apply(theme)}>{busy==='apply'?'Aplicando…':'Aplicar este tema'}</button>
    </div>
   </article>)}
  </div>}
 </section>;
}
