import {useState} from 'react';
import {Megaphone} from 'lucide-react';

/** Campanhas ativas agora nesta mesa (E6, 06/12/2026). O servidor já filtra dia, horário e mesa.
 * "Quero aproveitar" vira chamado `cp_<campanha>` para a equipe; o restaurante aplica a oferta no caixa. */
export type PublicCampaign={id:string;title:string;text:string;photoUrl?:string;interest:boolean};
export function ClientCampaigns({campaigns,pendingItems,busy,disabled,onInterest}:{campaigns:PublicCampaign[];pendingItems:string[];busy:string|null;disabled:boolean;onInterest:(itemId:string)=>void}){
 return <>{campaigns.map(c=>{
  const itemId='cp_'+c.id,sent=pendingItems.includes(itemId);
  return <section key={c.id} className="client-highlight client-campaign" aria-labelledby={'client-campaign-'+c.id}>
   {c.photoUrl&&<CampaignPhoto key={c.photoUrl} src={c.photoUrl}/>}
   <span className="client-highlight-kicker"><Megaphone size={13} aria-hidden="true"/> SÓ AGORA</span>
   <h2 id={'client-campaign-'+c.id}>{c.title}</h2>
   {c.text&&<p>{c.text}</p>}
   {c.interest&&<button type="button" className="client-campaign-cta" disabled={disabled||!!busy||sent} onClick={()=>onInterest(itemId)}>
    {busy===itemId?'Avisando a equipe…':sent?'Equipe avisada':'Quero aproveitar'}</button>}
  </section>;
 })}</>;
}
function CampaignPhoto({src}:{src:string}){
 const [failed,setFailed]=useState(false);
 if(failed)return null;
 return <img className="client-highlight-photo" src={src} alt="" loading="eager" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>;
}
