import {useEffect,useRef,useState} from 'react';
import {BookOpen,RefreshCcw,X} from 'lucide-react';
import {OrderComposer} from '../shared/OrderComposer';
import {api,humanError} from '../shared/api';
import './VerticePublicMenu.css';

type Category={id:string;name:string;position:number};
type Product={id:string;categoryId:string;name:string;description:string;priceCents:number;
 photoUrl:string|null;availability:'AVAILABLE'|'SOLD_OUT';position:number;revision:number};
type MenuResponse={categories:Category[];products:Product[]};
const money=(cents:number)=>Number(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
/** Cardápio consultivo por padrão; pedidos apenas após autorização/contexto do servidor. */
/** E6 (06/12/2026): sem pedidos pelo celular, cada produto disponível tem "Tenho interesse", que avisa a equipe (chamado `mp_<produto>`). */
type Interest={pendingItems:string[];busy:string|null;disabled:boolean;onRequest:(itemId:string)=>void};
export function VerticePublicMenu({tagId,onClose,online,interest}:{tagId:string;onClose:()=>void;online:boolean;interest?:Interest}){
 const [menu,setMenu]=useState<MenuResponse|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 const [orderPending,setOrderPending]=useState(false),[ordersEnabled,setOrdersEnabled]=useState(false);
 const pendingRef=useRef(false);pendingRef.current=orderPending;
 const requestClose=()=>{if(!pendingRef.current)onClose();};
 const dialog=useRef<HTMLElement>(null),close=useRef<HTMLButtonElement>(null);
 const refresh=()=>{
  setLoading(true);setError('');
  void api<MenuResponse>('/public/tags/'+encodeURIComponent(tagId)+'/vertice/menu')
   .then(data=>setMenu(data))
   .catch(e=>setError(humanError(e)))
   .finally(()=>setLoading(false));
 };
 useEffect(()=>{
  const before=document.activeElement instanceof HTMLElement?document.activeElement:null;
  close.current?.focus();
  const onKey=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.preventDefault();if(!pendingRef.current)onClose();}
   if(e.key!=='Tab')return;
   const items=Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]')||[]);
   if(!items.length)return;
   if(e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items[items.length-1].focus();}
   else if(!e.shiftKey&&document.activeElement===items[items.length-1]){e.preventDefault();items[0].focus();}
  };
  document.addEventListener('keydown',onKey);
  return()=>{document.removeEventListener('keydown',onKey);before?.focus();};
 },[onClose]);
 useEffect(()=>{refresh();},[tagId]);
 return <div className="vertice-public-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)requestClose();}}>
  <section className="vertice-public-dialog" ref={dialog} role="dialog" aria-modal="true" aria-labelledby="vertice-menu-title">
   <header className="vertice-public-header">
    <div><span className="vertice-public-eyebrow">CARDÁPIO DO RESTAURANTE</span><h2 id="vertice-menu-title">Explore o cardápio</h2></div>
    <button ref={close} className="vertice-public-close" aria-label="Fechar cardápio" disabled={orderPending} onClick={requestClose}><X size={21}/></button>
   </header>
   <div className="vertice-public-body">
    {loading?<p role="status">Carregando produtos…</p>:error?<div className="notice error" role="alert"><p>{error}</p><button type="button" className="btn small" onClick={refresh}><RefreshCcw size={15}/> Tentar novamente</button></div>:!menu?.products.length?
     <div className="vertice-public-empty"><BookOpen size={28}/><p>O restaurante ainda não publicou produtos.</p></div>:
     <>{/* UX8 (07/12/2026): atalho de categorias preso no topo do cardápio. */}
     {menu.categories.filter(c=>menu.products.some(p=>p.categoryId===c.id)).length>1&&<nav className="vertice-public-chips" aria-label="Categorias do cardápio">
      {menu.categories.filter(c=>menu.products.some(p=>p.categoryId===c.id)).map(c=><button type="button" key={c.id} onClick={()=>dialog.current?.querySelector('#vmc-'+CSS.escape(c.id))?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}>{c.name}</button>)}
     </nav>}
     {menu.categories.map(c=>{
      const products=menu.products.filter(p=>p.categoryId===c.id);
      if(!products.length)return null;
      return <section key={c.id} className="vertice-public-category" id={'vmc-'+c.id}>
       <h3>{c.name}</h3>
       <div className="vertice-public-products">
        {products.map(p=><article className={'vertice-public-product '+(p.availability==='SOLD_OUT'?'is-sold-out':'')} key={p.id}>
         {p.photoUrl&&<img loading="lazy" alt="" src={p.photoUrl} referrerPolicy="no-referrer"/>}
         <div><h4>{p.name}</h4>{p.description&&<p>{p.description}</p>}
          <div className="vertice-public-price-row"><strong>{money(p.priceCents)}</strong>
          {p.availability==='SOLD_OUT'&&<span className="vertice-public-sold-out">Esgotado</span>}
          {interest&&!ordersEnabled&&p.availability==='AVAILABLE'&&(()=>{const id='mp_'+p.id,sent=interest.pendingItems.includes(id);
           return <button type="button" className="vertice-public-interest" disabled={!online||interest.disabled||!!interest.busy||sent}
            aria-label={(sent?'Equipe avisada sobre ':'Tenho interesse em ')+p.name} onClick={()=>interest.onRequest(id)}>
            {interest.busy===id?'Avisando…':sent?'Equipe avisada':'Tenho interesse'}</button>;})()}</div>
         </div>
        </article>)}
       </div>
      </section>;
     })}</>
    }
    {menu&&<OrderComposer endpoint={'/public/tags/'+encodeURIComponent(tagId)+'/vertice/orders'} products={menu.products} online={online} onRefresh={refresh} onPendingChange={setOrderPending} onEnabledChange={setOrdersEnabled}/>}
   </div>
   <footer className="vertice-public-footer">{ordersEnabled?'Os pedidos são vinculados à mesa.':interest?'Toque em “Tenho interesse” e a equipe vem até a mesa. Não é um pedido com valor.':'Cardápio informativo. Para solicitar atendimento, utilize a opção Chamar Garçom.'}</footer>
  </section>
 </div>;
}
