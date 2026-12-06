import {ArrowUpRight,Check,ChevronLeft,Heart,MessageSquareHeart} from 'lucide-react';
import {SatisfactionSurvey} from './SatisfactionSurvey';

/** Transição visual pós-solicitação. Não encerra mesa, conta ou sessão. */
export function BillThankYou({restaurantName,reviewUrl,completed,onReturn,survey=null,onSurvey}:{
 restaurantName:string;reviewUrl:string|null;completed:boolean;onReturn?:()=>void;
 survey?:{answered:boolean}|null;onSurvey?:(rating:number,tags:string[])=>Promise<void>;
}){
 return <section className="client-farewell" aria-labelledby="client-farewell-title">
  <div className="client-farewell-decor" aria-hidden="true">
   <span className="client-farewell-spark client-farewell-spark-a"/>
   <span className="client-farewell-spark client-farewell-spark-b"/>
   <span className="client-farewell-spark client-farewell-spark-c"/>
  </div>
  <div className="client-farewell-symbol" aria-hidden="true"><Heart size={29} strokeWidth={1.9} fill="currentColor"/></div>
  <span className="client-farewell-kicker">UM MOMENTO ESPECIAL</span>
  <h2 id="client-farewell-title">Obrigado pela sua presença!</h2>
  <p className="client-farewell-intro">
   Foi um prazer receber você. Agradecemos por escolher <strong>{restaurantName}</strong> e fazer parte da nossa história.
  </p>
  <div className="client-farewell-account-status" role="status">
   <span className="client-farewell-status-icon"><Check size={17} strokeWidth={3}/></span>
   <div><strong>{completed?'Atendimento concluído':'Sua conta foi solicitada!'}</strong>
    <small>{completed?'Esperamos receber você novamente em breve.':'Nossa equipe recebeu o pedido e dará sequência ao atendimento.'}</small></div>
  </div>
  {survey&&onSurvey&&<SatisfactionSurvey answered={survey.answered} onSubmit={onSurvey}/>}
  {reviewUrl&&<div className="client-farewell-review">
   <span className="client-farewell-review-icon" aria-hidden="true"><MessageSquareHeart size={24} strokeWidth={1.7}/></span>
   <span className="client-farewell-review-kicker">SUA OPINIÃO IMPORTA</span>
   <h3>Como foi a sua experiência?</h3>
   <p>Se desejar, conte como foi sua visita. Sua avaliação espontânea nos ajuda a evoluir.</p>
   <a className="client-farewell-review-cta" href={reviewUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
    Avaliar no Google <ArrowUpRight size={21} aria-hidden="true"/>
   </a>
   <small>A avaliação é opcional e acontece diretamente no Google.</small>
  </div>}
  {completed?<p className="client-farewell-goodbye">Para uma nova visita, aproxime novamente o celular da tag NFC.</p>:
   <button className="client-farewell-back" type="button" onClick={onReturn}>
    <ChevronLeft size={17} aria-hidden="true"/> Voltar às opções de atendimento
   </button>}
 </section>;
}
