import {useState} from 'react';
import {MessageCircle,Wallet,CalendarClock,Gift,X} from 'lucide-react';
import {api,ApiError,humanError} from '../shared/api';
import {clubErrorText} from './clubText';

/** Mensagens do Clube pelo WhatsApp do próprio restaurante (06/12/2026): o servidor monta o texto e o link wa.me,
 * a equipe confere a prévia e toca em "Abrir WhatsApp". Nada é enviado sozinho e não há mensagem livre (sem marketing). */
type Kind='BALANCE'|'EXPIRING'|'REWARDS';
type Link={whatsappUrl:string;phoneMasked:string;text:string};
const OPTIONS:readonly [Kind,string,typeof Wallet][]=[['BALANCE','Saldo',Wallet],['EXPIRING','Pontos vencendo',CalendarClock],['REWARDS','Recompensas ao alcance',Gift]];

export function ClubMessages({path,csrfToken,disabled,headers,onAuthLost}:{path:string;csrfToken:string;disabled?:boolean;headers?:Record<string,string>;onAuthLost?:()=>void}){
 const [link,setLink]=useState<Link|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function prepare(kind:Kind){
  if(busy)return;setBusy(true);setError('');setLink(null);
  try{setLink(await api<Link>(path,{method:'POST',headers:{...headers,'X-CSRF-Token':csrfToken},body:JSON.stringify({kind})}));}
  catch(e){if(onAuthLost&&e instanceof ApiError&&e.code==='CLUB_DESK_PIN_REQUIRED'){onAuthLost();return;}setError(e instanceof ApiError?clubErrorText[e.code]||humanError(e):humanError(e));}
  finally{setBusy(false);}
 }
 return <div className="club-messages" aria-label="Mensagens pelo WhatsApp">
  <h4><MessageCircle size={16}/> Mandar mensagem no WhatsApp</h4>
  <div className="club-message-options">
   {OPTIONS.map(([kind,label,Icon])=><button key={kind} type="button" className="btn secondary small" disabled={disabled||busy} onClick={()=>void prepare(kind)}><Icon size={15}/> {label}</button>)}
  </div>
  {error&&<p className="notice warning" role="status">{error}</p>}
  {link&&<div className="club-message-preview" aria-live="polite">
   <p className="club-message-text">{link.text}</p>
   <div className="club-actions">
    <a className="btn club-whatsapp" href={link.whatsappUrl} target="_blank" rel="noopener noreferrer" onClick={()=>window.setTimeout(()=>setLink(null),300)}><MessageCircle size={16}/> Abrir WhatsApp para {link.phoneMasked}</a>
    <button type="button" className="btn secondary small" aria-label="Fechar prévia" onClick={()=>setLink(null)}><X size={15}/></button>
   </div>
   <p className="hint">Sai do WhatsApp deste aparelho, como uma conversa normal. Nada é enviado sem você tocar em enviar lá.</p>
  </div>}
 </div>;
}
