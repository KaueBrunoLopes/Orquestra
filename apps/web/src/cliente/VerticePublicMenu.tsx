import {useEffect,useRef,useState} from 'react';
import {BookOpen,RefreshCcw,X} from 'lucide-react';
import {api,humanError} from '../shared/api';
import './VerticePublicMenu.css';

type Category={id:string;name:string;position:number};
type Product={id:string;categoryId:string;name:string;description:string;priceCents:number;
 photoUrl:string|null;availability:'AVAILABLE'|'SOLD_OUT';position:number};
type MenuResponse={categories:Category[];products:Product[]};
const money=(cents:number)=>Number(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
/** Consulta somente leitura; pedidos NFC serão habilitados no pacote P3. */
export function VerticePublicMenu({tagId,onClose}:{tagId:string;onClose:()=>void}){
 const [menu,setMenu]=useState<MenuResponse|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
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
   if(e.key==='Escape'){e.preventDefault();onClose();}
   if(e.key!=='Tab')return;
   const items=Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled)')||[]);
   if(!items.length)return;
   if(e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items[items.length-1].focus();}
   else if(!e.shiftKey&&document.activeElement===items[items.length-1]){e.preventDefault();items[0].focus();}
  };
  document.addEventListener('keydown',onKey);
  return()=>{document.removeEventListener('keydown',onKey);before?.focus();};
 },[onClose]);
 useEffect(()=>{refresh();},[tagId]);
 return <div className="vertice-public-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
  <section className="vertice-public-dialog" ref={dialog} role="dialog" aria-modal="true" aria-labelledby="vertice-menu-title">
   <header className="vertice-public-header">
    <div><span className="vertice-public-eyebrow">CARDÁPIO DO RESTAURANTE</span><h2 id="vertice-menu-title">Explore o cardápio</h2></div>
    <button ref={close} className="vertice-public-close" aria-label="Fechar cardápio" onClick={onClose}><X size={21}/></button>
   </header>
   <div className="vertice-public-body">
    {loading?<p role="status">Carregando produtos…</p>:error?<div className="notice error" role="alert"><p>{error}</p><button type="button" className="btn small" onClick={refresh}><RefreshCcw size={15}/> Tentar novamente</button></div>:!menu?.products.length?
     <div className="vertice-public-empty"><BookOpen size={28}/><p>O restaurante ainda não publicou produtos.</p></div>:
     menu.categories.map(c=>{
      const products=menu.products.filter(p=>p.categoryId===c.id);
      if(!products.length)return null;
      return <section key={c.id} className="vertice-public-category">
       <h3>{c.name}</h3>
       <div className="vertice-public-products">
        {products.map(p=><article className={'vertice-public-product '+(p.availability==='SOLD_OUT'?'is-sold-out':'')} key={p.id}>
         {p.photoUrl&&<img loading="lazy" alt="" src={p.photoUrl} referrerPolicy="no-referrer"/>}
         <div><h4>{p.name}</h4>{p.description&&<p>{p.description}</p>}
          <strong>{money(p.priceCents)}</strong>
          {p.availability==='SOLD_OUT'&&<span className="vertice-public-sold-out">Esgotado</span>}
         </div>
        </article>)}
       </div>
      </section>;
     })
    }
   </div>
   <footer className="vertice-public-footer">Cardápio informativo. Para solicitar atendimento, utilize a opção Chamar Garçom.</footer>
  </section>
 </div>;
}
