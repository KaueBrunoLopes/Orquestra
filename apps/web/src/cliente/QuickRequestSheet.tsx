import {useEffect,useRef} from 'react';
import {Check,ChevronRight,Clock3,GlassWater,Info,X} from 'lucide-react';

export type QuickPublicItem={id:string;label:string;featured?:boolean;options?:string[];suboptions?:string[][]};
/** Item da lista que abre outra lista (opção com subgrupo, 06/12/2026): nunca fica "pendente" e mostra quantos itens tem. */
type SheetItem=QuickPublicItem&{drill?:number};
/** Chamado de uma opção do botão próprio: mesmo id que o servidor grava (`<item>.o<n>`). */
export const quickOptionId=(itemId:string,index:number)=>`${itemId}.o${index+1}`;
/** Chamado de um item do subgrupo: `<item>.o<n>.s<m>`. */
export const quickSubId=(itemId:string,index:number,sub:number)=>`${itemId}.o${index+1}.s${sub+1}`;
export type QuickOwnRequest={id:string;itemId:string;label:string;status:'PENDING'|'ATTENDED'|'CLOSED';created_at:string};
export function QuickRequestSheet({items,pendingItems,requests,ready,online,busy,onRequest,onClose,title='Solicitações rápidas',kicker='PEÇA SEM PRECISAR CHAMAR',intro='Escolha um item. A equipe receberá seu pedido e poderá atendê-lo diretamente.'}:{
 items:SheetItem[];pendingItems:string[];requests:QuickOwnRequest[];
 ready:boolean;online:boolean;busy:string|null;
 onRequest:(itemId:string)=>void;onClose:()=>void;
 title?:string;kicker?:string;intro?:string;
}){
 const dialog=useRef<HTMLElement>(null),closeRef=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
  const onKey=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.preventDefault();onClose();}
   if(e.key!=='Tab')return;
   const focusable=Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href]')||[]);
   if(!focusable.length)return;
   if(e.shiftKey&&document.activeElement===focusable[0]){e.preventDefault();focusable[focusable.length-1].focus();}
   else if(!e.shiftKey&&document.activeElement===focusable[focusable.length-1]){e.preventDefault();focusable[0].focus();}
  };
  closeRef.current?.focus();
  document.addEventListener('keydown',onKey);
  return()=>{document.removeEventListener('keydown',onKey);previous?.focus();};
 },[onClose]);
 return <div className="client-guest-overlay client-quick-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
  <section ref={dialog} role="dialog" aria-modal="true" aria-labelledby="client-quick-title" className="client-guest-sheet client-quick-sheet">
   <div className="client-guest-titlebar">
    <div><span className="client-guest-kicker">{kicker}</span><h2 id="client-quick-title">{title}</h2></div>
    <button type="button" className="client-guest-close" onClick={onClose} ref={closeRef} aria-label={'Fechar '+title.toLocaleLowerCase('pt-BR')}><X size={21}/></button>
   </div>
   <div className="client-guest-body">
    <p className="client-quick-intro"><Info size={15}/> {intro}</p>
    <div className="client-quick-items">
     {items.map(item=>{
      const drill=item.drill??0,pending=!drill&&pendingItems.includes(item.id),ownPending=requests.some(r=>r.itemId===item.id&&r.status==='PENDING');
      const disabled=!ready||!online||!!busy||pending;
      return <button type="button" key={item.id} className={'client-quick-item '+(pending?'is-pending':'')}
       onClick={()=>onRequest(item.id)} disabled={disabled} aria-label={item.label+(drill?' — ver opções':pending?' — já solicitado por esta mesa':' — solicitar')}>
       <span className="client-quick-item-icon">{pending?<Clock3 size={20}/>:<GlassWater size={20}/>}</span>
       <span className="client-quick-item-copy"><strong>{item.label}</strong><small>{
        drill?(drill===1?'1 opção':drill+' opções'):busy===item.id?'Enviando…':!ready?'Preparando atendimento…':!online?'Sem conexão':pending?ownPending?'Sua solicitação está pendente':'Já solicitado por esta mesa':'Solicitar à equipe'
       }</small></span>
       {pending?<Check size={18}/>:<ChevronRight size={18}/>}
      </button>;
     })}
    </div>
   </div>
   <p className="client-guest-footnote" role="status">Pedidos iguais pendentes são agrupados por mesa. Para outros pedidos, utilize Chamar Garçom.</p>
  </section>
 </div>;
}
