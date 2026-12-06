import {useState} from 'react';
import {Check,Star} from 'lucide-react';
import './satisfaction.css';

/** Pesquisa de satisfação (E7, 06/12/2026): nota de 1 a 5 e até 3 marcadores, sem texto livre e sem identificação.
 *  Aparece só para quem pediu a conta, quando o restaurante ligou. O link do Google continua visível para todos,
 *  qualquer que seja a nota (nunca filtra quem avalia no Google). */
export const SATISFACTION_TAG_LABEL:Record<string,string>={ATENDIMENTO:'Atendimento',COMIDA:'Comida',BEBIDAS:'Bebidas',TEMPO:'Tempo de espera',AMBIENTE:'Ambiente',PRECO:'Preço'};
const RATING_TEXT=['','Muito ruim','Ruim','Regular','Boa','Excelente'];

export function SatisfactionSurvey({answered,onSubmit}:{answered:boolean;onSubmit:(rating:number,tags:string[])=>Promise<void>}){
 const [rating,setRating]=useState(0),[tags,setTags]=useState<string[]>([]),[sending,setSending]=useState(false),[error,setError]=useState(''),[done,setDone]=useState(false);
 if(answered||done)return <div className="client-survey is-done" role="status">
  <div className="client-survey-done-icon" aria-hidden="true"><Check size={18} strokeWidth={3}/></div>
  <div><strong>Obrigado pela resposta!</strong><small>Sua opinião ajuda a equipe a melhorar.</small></div>
 </div>;
 const toggle=(tag:string)=>setTags(list=>list.includes(tag)?list.filter(t=>t!==tag):list.length>=3?list:[...list,tag]);
 const choose=(value:number)=>{
  // Trocar entre "gostou" e "melhorar" zera os marcadores, para não misturar os dois sentidos.
  if((value>=4)!==(rating>=4))setTags([]);
  setRating(value);
 };
 async function send(){
  if(!rating||sending)return;
  setSending(true);setError('');
  try{await onSubmit(rating,tags);setDone(true);}
  catch(e){setError(e instanceof Error&&e.message?e.message:'Não foi possível enviar agora. Tente de novo.');}
  finally{setSending(false);}
 }
 return <div className="client-survey">
  <span className="client-survey-kicker">PESQUISA RÁPIDA</span>
  <h3 id="client-survey-title">Como foi a sua visita?</h3>
  <div className="client-survey-stars" role="radiogroup" aria-labelledby="client-survey-title">
   {[1,2,3,4,5].map(value=><button key={value} type="button" role="radio" aria-checked={rating===value} aria-label={value+' de 5: '+RATING_TEXT[value]}
    className={'client-survey-star'+(value<=rating?' is-on':'')} onClick={()=>choose(value)}>
    <Star size={30} strokeWidth={1.8} fill={value<=rating?'currentColor':'none'} aria-hidden="true"/>
   </button>)}
  </div>
  <p className="client-survey-rating" aria-live="polite">{rating?RATING_TEXT[rating]:'Toque nas estrelas'}</p>
  {rating>0&&<>
   <p className="client-survey-question">{rating>=4?'O que você mais gostou?':'O que podemos melhorar?'} <small>(opcional, até 3)</small></p>
   <div className="client-survey-tags">
    {Object.entries(SATISFACTION_TAG_LABEL).map(([tag,label])=><button key={tag} type="button" aria-pressed={tags.includes(tag)}
     className={'client-survey-tag'+(tags.includes(tag)?' is-on':'')} disabled={!tags.includes(tag)&&tags.length>=3} onClick={()=>toggle(tag)}>{label}</button>)}
   </div>
   <button type="button" className="client-survey-send" disabled={sending} onClick={()=>void send()}>{sending?'Enviando...':'Enviar resposta'}</button>
  </>}
  {error&&<div className="client-survey-error" role="alert">{error}</div>}
  <small className="client-survey-note">Anônima: guardamos só a nota e os marcadores.</small>
 </div>;
}
