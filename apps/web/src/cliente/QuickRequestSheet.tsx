import {useEffect,useMemo,useRef} from 'react';
import {Check,ChevronRight,Clock3,GlassWater,Info,Minus,Plus,X} from 'lucide-react';

export type QuickPublicItem={id:string;label:string;featured?:boolean;options?:string[];suboptions?:string[][]};
/** Item da lista que abre outra lista (opção com subgrupo, 06/12/2026): nunca fica "pendente" e mostra quantos itens tem. */
type SheetItem=QuickPublicItem&{drill?:number};
/** Chamado de uma opção do botão próprio: mesmo id que o servidor grava (`<item>.o<n>`). */
export const quickOptionId=(itemId:string,index:number)=>`${itemId}.o${index+1}`;
/** Chamado de um item do subgrupo: `<item>.o<n>.s<m>`. */
export const quickSubId=(itemId:string,index:number,sub:number)=>`${itemId}.o${index+1}.s${sub+1}`;
export type QuickOwnRequest={id:string;itemId:string;label:string;status:'PENDING'|'ATTENDED'|'CLOSED';created_at:string};
/** Quantidade por pedido nas opções do botão próprio (07/12/2026), mesmo limite do servidor. */
export const QUICK_MAX_QUANTITY=10;
export function QuickRequestSheet({items,pendingItems,requests,ready,online,busy,onRequest,onClose,quantity,pendingQuantities={},title='Solicitações rápidas',kicker='PEÇA SEM PRECISAR CHAMAR',intro='Escolha um item. A equipe receberá seu pedido e poderá atendê-lo diretamente.'}:{
 items:SheetItem[];pendingItems:string[];requests:QuickOwnRequest[];
 ready:boolean;online:boolean;busy:string|null;
 onRequest:(itemId:string)=>void;onClose:()=>void;
 quantity?:{values:Record<string,number>;set:(id:string,n:number)=>void};pendingQuantities?:Record<string,number>;
 title?:string;kicker?:string;intro?:string;
}){
 const dialog=useRef<HTMLElement>(null),closeRef=useRef<HTMLButtonElement>(null);
 const pendingSet=useMemo(()=>new Set(pendingItems),[pendingItems]);
 const ownPendingSet=useMemo(()=>new Set(requests.filter(r=>r.status==='PENDING').map(r=>r.itemId)),[requests]);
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
      const drill=item.drill??0,pending=!drill&&pendingSet.has(item.id),ownPending=ownPendingSet.has(item.id);
      // Com quantidade, um item já pedido continua tocável: soma no mesmo pedido da mesa.
      const repeat=!!quantity&&pending,already=pendingQuantities[item.id]??1,qty=quantity?.values[item.id]??1;
      const disabled=!ready||!online||!!busy||pending&&!repeat;
      return <div key={item.id} className={'client-quick-row'+(quantity&&!drill?' has-quantity':'')}><button type="button" className={'client-quick-item '+(pending?'is-pending':'')}
       onClick={()=>onRequest(item.id)} disabled={disabled} aria-label={item.label+(drill?' — ver opções':repeat?` — já pedido ${already}, pedir mais ${qty}`:pending?' — já solicitado por esta mesa':quantity?` — pedir ${qty}`:' — solicitar')}>
       <span className="client-quick-item-icon">{pending?<Clock3 size={20}/>:<GlassWater size={20}/>}</span>
       {/* UX8 (07/12/2026): sem a legenda repetida "Solicitar à equipe" em cada item; só aparece quando diz algo novo. */}
       {(()=>{const caption=drill?(drill===1?'1 opção':drill+' opções'):busy===item.id?'Enviando…':!ready?'Preparando atendimento…':!online?'Sem conexão':repeat?`Já pedido: ${already}. Toque para pedir mais ${qty}`:pending?ownPending?'Sua solicitação está pendente':'Já solicitado por esta mesa':quantity&&qty>1?`Pedir ${qty}`:'';
        return <span className="client-quick-item-copy"><strong>{item.label}</strong>{caption&&<small>{caption}</small>}</span>;})()}
       {pending&&!repeat?<Check size={18}/>:<ChevronRight size={18}/>}
      </button>{quantity&&!drill&&<div className="client-quick-qty" role="group" aria-label={'Quantidade de '+item.label}><span>Quantidade</span><button type="button" className="client-quick-qty-btn" aria-label={'Diminuir quantidade de '+item.label} disabled={qty<=1||!!busy||!online||!ready} onClick={()=>quantity.set(item.id,Math.max(1,qty-1))}><Minus size={18}/></button><output aria-live="polite" aria-label={'Quantidade de '+item.label+': '+qty}>{qty}</output><button type="button" className="client-quick-qty-btn" aria-label={'Aumentar quantidade de '+item.label} disabled={qty>=QUICK_MAX_QUANTITY||!!busy||!online||!ready} onClick={()=>quantity.set(item.id,Math.min(QUICK_MAX_QUANTITY,qty+1))}><Plus size={18}/></button></div>}</div>;
     })}
    </div>
   </div>
   <p className="client-guest-footnote" role="status">{quantity?'Pedidos iguais da mesa são somados num só pedido para a equipe.':'Pedidos iguais pendentes são agrupados por mesa. Para outros pedidos, utilize Chamar Garçom.'}</p>
  </section>
 </div>;
}
