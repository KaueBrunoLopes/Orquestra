import {useEffect,useId,useMemo,useRef,useState,type CSSProperties} from 'react';
import {ArrowLeft,BookOpen,ChevronDown,ChevronRight,ChevronUp,Image,Maximize2,Minus,Moon,MoreVertical,Plus,RefreshCcw,Search,ShoppingBag,Sun,Trash2,X} from 'lucide-react';
import {OptionFields,estimateOptions,type OptionGroup,type Selection} from '../shared/MenuOptionFields';
import {OrderComposer} from '../shared/OrderComposer';
import {api,humanError} from '../shared/api';
import type {PublicInfo} from './Cliente';
import './VerticePublicMenu.css';

type Category={id:string;name:string;position:number};
type Product={id:string;categoryId:string;name:string;description:string;priceCents:number;
 photoUrl:string|null;availability:'AVAILABLE'|'SOLD_OUT';position:number;revision:number;optionGroups?:OptionGroup[];featured?:boolean;kind?:'COMBO';offerRef?:string;regularPriceCents?:number;offerEndsAt?:string};
type MenuResponse={categories:Category[];products:Product[]};
type Branding=Pick<PublicInfo,'restaurant'|'logoUrl'|'coverUrl'|'table'|'primaryColor'|'accentColor'|'guestInfo'>;
type View='catalog'|'categories'|'detail'|'info'|'photo'|'bag'|'review'|'status';
const normalizeSearch=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').trim();
const money=(cents:number)=>(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
function contrast(color:string){
 if(!/^#[0-9a-f]{6}$/i.test(color))return '#fff';
 const [r,g,b]=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
 return .2126*r+.7152*g+.0722*b>.179?'#000':'#fff';
}
function MenuPhoto({src,alt='',eager=false,kind='product'}:{src:string|null;alt?:string;eager?:boolean;kind?:'product'|'logo'|'cover'}){
 const [failed,setFailed]=useState(false);
 return <span className={'vm-photo vm-photo-'+kind}>{src&&!failed?<img src={src} alt={alt} loading={eager?'eager':'lazy'} decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>:<Image size={28} aria-hidden="true"/>}</span>;
}
function QuantityControl({label,value,disabled,onChange}:{label:string;value:number;disabled:boolean;onChange:(n:number)=>void}){const id=useId();return <div className="vm-quantity"><label htmlFor={id}>{label}</label><div className="vm-stepper"><button type="button" aria-label={'Diminuir '+label.toLocaleLowerCase('pt-BR')} disabled={disabled||value<=1} onClick={()=>onChange(Math.max(1,value-1))}><Minus size={19}/></button><input id={id} type="number" aria-label={label} min={1} max={99} value={value} disabled={disabled} onChange={e=>onChange(Number(e.target.value))}/><button type="button" aria-label={'Aumentar '+label.toLocaleLowerCase('pt-BR')} disabled={disabled||value>=99} onClick={()=>onChange(Math.min(99,value+1))}><Plus size={19}/></button></div></div>;}
/** MENU-P1B: catálogo visual. O compositor existente continua montado; sem novo motor, endpoint ou autorização. */
export function VerticePublicMenu({tagId,onClose,online,branding,initialDark=false}:{tagId:string;onClose:()=>void;online:boolean;branding:Branding;initialDark?:boolean}){
 const [menu,setMenu]=useState<MenuResponse|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 const [query,setQuery]=useState(''),[searchOpen,setSearchOpen]=useState(false);
 const [view,setView]=useState<View>('catalog'),[selected,setSelected]=useState<string|null>(null);
 const [detailQty,setDetailQty]=useState(1),[detailNote,setDetailNote]=useState('');
 const [myOrders,setMyOrders]=useState<{items:{roundId:string;id:string;name:string;quantity:number;state:string;options:string[];createdAt?:string;note?:string;lineValueCents?:number}[];truncated:boolean}|null>(null),[statusError,setStatusError]=useState(''),[statusLoading,setStatusLoading]=useState(false);
 const statusGeneration=useRef(0);
 const [detailSelections,setDetailSelections]=useState<Selection[]>([]);
 const [dark,setDark]=useState(initialDark),[active,setActive]=useState(''),[collapsed,setCollapsed]=useState<Set<string>>(()=>new Set());
 const [orderPending,setOrderPending]=useState(false),[draft,setDraft]=useState(false),[editingLine,setEditingLine]=useState<string|null>(null);
 const draftRef=useRef(false);draftRef.current=draft;
 const editingRef=useRef<string|null>(null);editingRef.current=editingLine;
 const pendingRef=useRef(false);pendingRef.current=orderPending;
 const viewRef=useRef(view);viewRef.current=view;
 const dialog=useRef<HTMLElement>(null),close=useRef<HTMLButtonElement>(null),body=useRef<HTMLDivElement>(null),nav=useRef<HTMLElement>(null),search=useRef<HTMLInputElement>(null);
 const scrollPos=useRef(0),detailPos=useRef(0),detailBody=useRef<HTMLDivElement>(null),previousFocus=useRef<HTMLElement|null>(null),jump=useRef<string|null>(null);
 const generation=useRef(0);
 const searchIndex=useMemo(()=>{const names=new Map(menu?.categories.map(c=>[c.id,c.name])||[]);return (menu?.products||[]).map(p=>({p,search:normalizeSearch([p.name,p.description,names.get(p.categoryId)||''].join(' '))}));},[menu]);
 const grouped=useMemo(()=>{
  const words=normalizeSearch(query).split(/\s+/).filter(Boolean),groups=new Map<string,Product[]>();
  for(const {p,search} of searchIndex){
   if(words.every(w=>search.includes(w))){
    const list=groups.get(p.categoryId)||[];list.push(p);groups.set(p.categoryId,list);
   }
  }
  return (menu?.categories||[]).flatMap(c=>{const products=groups.get(c.id)||[];return products.length?[{category:c,products}]:[];});
 },[menu,query,searchIndex]);
 const product=menu?.products.find(p=>p.id===selected);
 const estimated=product?estimateOptions(product,detailSelections):null;
 const activeId=grouped.some(g=>g.category.id===active)?active:grouped[0]?.category.id||'';
 const primary=branding.primaryColor;
 const info=branding.guestInfo;
 const hasInfo=!!(info?.hours||info?.notice||info?.accessibility||Object.values(info?.social||{}).some(Boolean)||branding.coverUrl);
 const refreshStatus=()=>{const n=++statusGeneration.current;setStatusLoading(true);setStatusError('');setMyOrders(null);void api<NonNullable<typeof myOrders>>('/public/tags/'+encodeURIComponent(tagId)+'/vertice/orders/status').then(d=>{if(n===statusGeneration.current)setMyOrders(d);}).catch(e=>{if(n===statusGeneration.current)setStatusError(humanError(e));}).finally(()=>{if(n===statusGeneration.current)setStatusLoading(false);});};
 useEffect(()=>{if(view==='status'&&online)refreshStatus();return()=>{statusGeneration.current++;};},[view,tagId,online]);
 const refresh=()=>{
  const n=++generation.current;setLoading(true);setError('');
  void api<MenuResponse>('/public/tags/'+encodeURIComponent(tagId)+'/vertice/menu')
   .then(data=>{if(n===generation.current)setMenu(data);})
   .catch(e=>{if(n===generation.current)setError(humanError(e));})
   .finally(()=>{if(n===generation.current)setLoading(false);});
 };
 function openView(next:View,id?:string){
  if(pendingRef.current)return;
  if(viewRef.current==='catalog'){scrollPos.current=body.current?.scrollTop||0;previousFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;}
  if(next==='photo')detailPos.current=detailBody.current?.scrollTop||0;
  if(id){setSelected(id);setEditingLine(null);setDetailQty(1);setDetailNote('');setDetailSelections([]);}
  setView(next);
 }
 function back(){
  if(pendingRef.current)return;
  if(viewRef.current==='photo'){setView('detail');return;}
  if(viewRef.current==='review'){setView('bag');return;}
  if(viewRef.current==='detail'&&editingRef.current){setEditingLine(null);setView('bag');return;}
  if(viewRef.current!=='catalog'){setView('catalog');return;}
  if(draftRef.current&&!window.confirm('Sua sacola ainda não foi enviada. Fechar e descartar os itens?'))return;
  onClose();
 }
 function selectCategory(id:string){
  setCollapsed(v=>{const next=new Set(v);next.delete(id);return next;});
  setActive(id);jump.current=id;setView('catalog');
  // Same-view category clicks do not require a rerender to scroll.
  if(view==='catalog')requestAnimationFrame(()=>scrollCategory(id));
 }
 function scrollCategory(id:string){
  const el=dialog.current?.querySelector('#vmc-'+CSS.escape(id));if(!el)return;
  jump.current=null;el.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
 }
 function syncCategory(){
  if(viewRef.current!=='catalog'||!body.current)return;
  const threshold=(nav.current?.getBoundingClientRect().bottom||body.current.getBoundingClientRect().top)+10;
  let id=grouped[0]?.category.id||'';
  for(const g of grouped){const el=dialog.current?.querySelector('#vmc-'+CSS.escape(g.category.id));if(el&&el.getBoundingClientRect().top<=threshold)id=g.category.id;else break;}
  if(body.current.scrollHeight-body.current.scrollTop-body.current.clientHeight<4&&grouped.length)id=grouped[grouped.length-1].category.id;
  if(id)setActive(id);
 }
 useEffect(()=>{
  const before=document.activeElement instanceof HTMLElement?document.activeElement:null;
  close.current?.focus();
  const onKey=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.preventDefault();back();return;}
   if(e.key!=='Tab')return;
   const items=Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]')||[]).filter(el=>el.getClientRects().length>0);
   if(!items.length)return;
   if(e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items[items.length-1].focus();}
   else if(!e.shiftKey&&document.activeElement===items[items.length-1]){e.preventDefault();items[0].focus();}
  };
  document.addEventListener('keydown',onKey);
  return()=>{document.removeEventListener('keydown',onKey);before?.focus();};
 },[onClose]);
 useEffect(()=>{setQuery('');setSelected(null);setView('catalog');refresh();return()=>{generation.current++;};},[tagId]);
 useEffect(()=>{
  if(view==='catalog'){if(body.current)body.current.scrollTop=scrollPos.current;if(jump.current)scrollCategory(jump.current);else previousFocus.current?.focus({preventScroll:true});}
  else {close.current?.focus({preventScroll:true});if(view==='detail'&&detailBody.current)detailBody.current.scrollTop=detailPos.current;}
 },[view]);
 useEffect(()=>{if(searchOpen&&view==='catalog')search.current?.focus({preventScroll:true});},[searchOpen,view]);
 useEffect(()=>{const el=nav.current?.querySelector<HTMLElement>('[aria-current="true"]');if(el&&nav.current){const track=el.parentElement;if(track){const dx=el.offsetLeft-track.offsetLeft-(track.clientWidth-el.offsetWidth)/2;track.scrollTo({left:Math.max(0,dx),behavior:'auto'});}}},[activeId,view]);
 return <OrderComposer key={tagId} endpoint={'/public/tags/'+encodeURIComponent(tagId)+'/vertice/orders'} products={menu?.products??[]} online={online&&(!loading&&!error||orderPending)} onRefresh={refresh} onPendingChange={setOrderPending} onDraftChange={setDraft} renderPublic={order=><div className="vertice-public-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)back();}}>
  <section className="vertice-public-dialog vm-menu" ref={dialog} role="dialog" aria-modal="true" aria-label="Explore o cardápio" data-ui="blue-gray" data-ui-theme={dark?'dark':'light'} style={{'--brand':primary,'--brand-hover':primary,'--on-brand':contrast(primary),'--vm-accent':branding.accentColor} as CSSProperties}>
   <header className="vertice-public-header vm-toolbar">
    <button ref={close} type="button" className="vertice-public-close vm-round" aria-label={view==='catalog'?'Fechar cardápio':'Voltar ao cardápio'} disabled={orderPending} onClick={back}><ArrowLeft size={23}/></button>
    <h2 className="vm-toolbar-title">{view==='detail'||view==='photo'?product?.name||'Produto':view==='categories'?'Menu':view==='info'?'Informações':view==='bag'?'Sacola':view==='review'?'Revisar pedido':view==='status'?'Meus pedidos':'Cardápio'}</h2>
    {view==='catalog'&&<><button type="button" className="vm-round vm-primary" aria-label="Buscar produtos" aria-expanded={searchOpen} onClick={()=>{if(searchOpen)setQuery('');setSearchOpen(v=>!v);}}><Search size={21}/></button><button type="button" className="vm-round" aria-label={dark?'Ativar modo claro':'Ativar modo escuro'} onClick={()=>setDark(v=>!v)}>{dark?<Sun size={21}/>:<Moon size={21}/>}</button></>}
   </header>
   <div className="vertice-public-body vm-catalog" ref={body} hidden={view!=='catalog'} onScroll={syncCategory}>
    <div className="vm-brand">
     <MenuPhoto key={branding.logoUrl||'logo'} src={branding.logoUrl} alt="" kind="logo" eager/>
     <div><h2>{branding.restaurant}</h2><p>Mesa {branding.table}</p></div>
     {hasInfo&&<button type="button" className="vm-round" aria-label="Informações do restaurante" disabled={orderPending} onClick={()=>openView('info')}><ChevronRight size={23}/></button>}
    </div>
    <div className="vm-order-mode" role="status">{order.enabled?(order.nfcNeedsApproval?'Monte sua sacola · envio para aprovação da equipe':'Monte sua sacola · revise e envie seu pedido'):order.availability==='CHECKING'?'Verificando se a mesa pode fazer pedidos…':order.availability==='CONSULTIVE'?'Cardápio para consulta. Pedidos são feitos com a equipe.':'Não foi possível verificar os pedidos desta mesa.'}</div>
    {searchOpen&&<div className="vertice-public-search"><Search size={19} aria-hidden="true"/><input ref={search} type="search" aria-label="Buscar no cardápio" placeholder="Buscar produto ou categoria" value={query} onChange={e=>{setQuery(e.target.value);setActive('');}}/>{query&&<button type="button" aria-label="Limpar busca do cardápio" onClick={()=>setQuery('')}><X size={18}/></button>}</div>}
    {loading?<p role="status">Carregando produtos…</p>:error?<div className="notice error" role="alert"><p>{error}</p><button type="button" className="btn small" onClick={refresh}><RefreshCcw size={15}/> Tentar novamente</button></div>:!menu?.products.length?
     <div className="vertice-public-empty"><BookOpen size={28}/><p>O restaurante ainda não publicou produtos.</p></div>:
     <>
      {grouped.length>0&&<nav className="vertice-public-chips" ref={nav} aria-label="Categorias do cardápio"><button type="button" className="vm-category-list" aria-label="Todas as categorias" disabled={orderPending} onClick={()=>openView('categories')}><MoreVertical size={23}/></button><div className="vm-chip-track">{grouped.map(({category:g})=><button type="button" key={g.id} aria-current={activeId===g.id?'true':undefined} onClick={()=>selectCategory(g.id)}>{g.name}</button>)}</div></nav>}
      {query.trim()&&<p className="vertice-public-search-results" role="status">{grouped.reduce((n,g)=>n+g.products.length,0)} produto(s) encontrado(s)</p>}
      {!grouped.length&&<div className="vertice-public-empty"><Search size={26} aria-hidden="true"/><p>Nenhum produto encontrado.</p><button type="button" className="btn secondary small" onClick={()=>setQuery('')}>Ver todos os produtos</button></div>}
      {grouped.map(({category:g,products})=>{
       const expanded=!!query.trim()||!collapsed.has(g.id);
       return <section key={g.id} className="vertice-public-category" id={'vmc-'+g.id}>
        <h3><button type="button" aria-expanded={expanded} disabled={!!query.trim()} onClick={()=>setCollapsed(v=>{const n=new Set(v);n.has(g.id)?n.delete(g.id):n.add(g.id);return n;})}>{g.name}{expanded?<ChevronUp size={20}/>:<ChevronDown size={20}/>}</button></h3>
        {expanded&&<div className="vertice-public-products">{products.map(p=><article className={'vertice-public-product '+(p.availability==='SOLD_OUT'?'is-sold-out':'')} key={p.id}>
         <button type="button" className="vm-product-main" aria-label={'Ver detalhes de '+p.name} disabled={orderPending} onClick={()=>{detailPos.current=0;openView('detail',p.id);}}>
          <MenuPhoto key={p.photoUrl||p.id} src={p.photoUrl}/>
          <div className="vm-product-copy"><h4>{p.name}</h4>{(p.featured||p.kind||p.offerRef)&&<div className="vm-product-tags">{p.featured&&<span>Destaque</span>}{p.kind==='COMBO'&&<span>Combo</span>}{p.offerRef&&<span>Promoção</span>}</div>}{p.description&&<p>{p.description}</p>}<div className="vertice-public-price-row">{p.regularPriceCents!==undefined&&<del>{money(p.regularPriceCents)}</del>}<strong>{money(p.priceCents)}</strong>{p.availability==='SOLD_OUT'&&<span className="vertice-public-sold-out">Esgotado</span>}</div></div>
         </button>
         {order.enabled&&p.availability==='AVAILABLE'&&<button type="button" className="vm-add-product" aria-label={'Selecionar '+p.name} disabled={!order.canEdit} onClick={()=>{detailPos.current=0;openView('detail',p.id);}}><Plus size={17}/> Selecionar</button>}
        </article>)}</div>}
       </section>;
      })}
     </>}
    {view==='catalog'&&order.error&&!order.enabled&&!order.pending&&<div className="vm-state"><p role="alert">{order.error}</p></div>}
   </div>
   {view==='categories'&&<div className="vm-subview vm-all-categories"><h3>Todas as categorias</h3>{grouped.map(({category:g})=><button key={g.id} type="button" onClick={()=>selectCategory(g.id)}>{g.name}</button>)}</div>}
   {view==='detail'&&product&&<div className="vm-subview vm-detail" ref={detailBody}>
    <div className="vm-hero-photo"><MenuPhoto key={product.photoUrl||product.id} src={product.photoUrl} alt={product.name} eager/>{product.photoUrl&&<button className="vm-round vm-enlarge" type="button" aria-label="Ampliar fotografia" onClick={()=>openView('photo')}><Maximize2 size={21}/></button>}</div>
    <div className="vm-detail-copy"><h3>{product.name}</h3>{product.description&&<p>{product.description}</p>}{product.regularPriceCents!==undefined&&<p><del>{money(product.regularPriceCents)}</del> · Promoção</p>}<strong className="vm-detail-price">{money(product.priceCents)}</strong>{product.availability==='SOLD_OUT'?<p>Esgotado</p>:!order.enabled&&<p className="vm-mode-hint">{order.availability==='CONSULTIVE'?'Consulte a equipe para fazer seu pedido.':'Pedidos temporariamente indisponíveis. Volte ao cardápio para verificar.'}</p>}{order.enabled&&product.availability==='AVAILABLE'&&<div className="vm-detail-fields">{!!product.optionGroups?.length&&<OptionFields groups={product.optionGroups} selected={detailSelections} onChange={setDetailSelections} disabled={!order.canEdit}/>}<QuantityControl label="Quantidade do produto" value={detailQty} disabled={!order.canEdit} onChange={setDetailQty}/><label>Observações (opcional)<textarea aria-label="Observações do produto" maxLength={160} value={detailNote} disabled={!order.canEdit} onChange={e=>setDetailNote(e.target.value)}/></label></div>}</div>
   </div>}
   {view==='photo'&&product&&<div className="vm-subview vm-expanded-photo"><MenuPhoto key={product.photoUrl||product.id} src={product.photoUrl} alt={product.name} eager/></div>}
   {view==='info'&&<div className="vm-subview vm-info">
    {branding.coverUrl&&<MenuPhoto key={branding.coverUrl} src={branding.coverUrl} kind="cover" eager/>}
    <div className="vm-info-brand"><MenuPhoto key={branding.logoUrl||'info-logo'} src={branding.logoUrl} kind="logo" eager/><h3>{branding.restaurant}</h3><span>Mesa {branding.table}</span></div>
    {info?.hours&&<section><h3>Horário de funcionamento</h3><p>{info.hours}</p></section>}
    {info?.notice&&<section><h3>Informações úteis</h3><p>{info.notice}</p></section>}
    {info?.accessibility&&<section><h3>Acessibilidade</h3><p>{info.accessibility}</p></section>}
    {!!info&&Object.values(info.social||{}).some(Boolean)&&<section><h3>Conecte-se com o restaurante</h3>{Object.entries(info.social).filter(([,url])=>url).map(([key,url])=><a key={key} href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{key==='website'?'Site oficial':key}</a>)}</section>}
   </div>}
   {view==='status'&&<div className="vm-subview vm-bag"><h3>Meus pedidos</h3><p>Somente pedidos deste celular durante o atendimento atual. Valores registrados por item, não o saldo da mesa.</p>{!online&&<p>Sem conexão. O status não pode ser verificado.</p>}{statusError&&<p role="alert">{statusError}</p>}{statusLoading&&<p role="status">Consultando pedidos…</p>}{online&&myOrders&&<>{!myOrders.items.length&&<p>Nenhum pedido registrado neste celular.</p>}{Array.from(new Set(myOrders.items.map(i=>i.roundId))).map(roundId=>{const items=myOrders.items.filter(i=>i.roundId===roundId);return <section className="vm-history-round" key={roundId}><h4>Pedido · {items[0].createdAt?new Date(items[0].createdAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):'atendimento atual'}</h4>{items.map(i=><article className="vm-bag-line" key={i.id}><div className="vm-bag-heading"><strong>{i.quantity} × {i.name}</strong>{Number.isSafeInteger(i.lineValueCents)&&<strong>{money(i.lineValueCents!)}</strong>}</div>{!!i.options.length&&<p>{i.options.join(' · ')}</p>}{i.note&&<p>Observação: {i.note}</p>}<p>{({AWAITING_APPROVAL:'Aguardando aprovação',RECEIVED:'Recebido',IN_PREPARATION:'Em preparo',READY:'Pronto',CANCELLED:'Cancelado'} as Record<string,string>)[i.state]??'Status indisponível'}</p></article>)}</section>;})}{myOrders.truncated&&<p>Exibindo os 200 itens mais recentes.</p>}</>}<button type="button" className="btn secondary" disabled={!online||statusLoading} onClick={refreshStatus}>Atualizar pedidos</button></div>}
   {(view==='bag'||view==='review')&&<div className="vm-subview vm-bag">
    <div className="vm-cart-title"><div><h3>{order.receipt&&!order.lines.length?'Pedido registrado':view==='review'?'Confira antes de enviar':'Sua sacola'}</h3><p>Mesa {branding.table} · Consumo coletivo</p></div><button type="button" className="btn secondary small" disabled={order.pending||order.busy} onClick={()=>openView('status')}>Meus pedidos</button></div>
    <p className="vm-review-explain">{order.receipt&&!order.lines.length?(order.receipt.awaitingApproval?'Pedido registrado. A equipe precisa aprová-lo antes do preparo.':'Pedido registrado. Consulte Meus pedidos para acompanhar.'):view==='review'?(order.nfcNeedsApproval?'Ao confirmar, a equipe receberá seu pedido para aprovação.':'Ao confirmar, seu pedido será registrado para a operação do restaurante.'):'Nada será enviado até você revisar e confirmar o pedido.'}</p>
    {!order.online&&<p role="status">Sem conexão ou cardápio em atualização. Envio bloqueado.</p>}
    {order.error&&<p className="notice error" role="alert">{order.error}</p>}
    {order.notice&&<p className="notice" role="status">{order.notice}</p>}
    {!order.lines.length&&<p>{order.notice?'Você pode continuar escolhendo produtos.':'Sua sacola está vazia.'}</p>}
    {order.lines.map(l=>{const item=menu?.products.find(p=>p.id===l.productId);return <article className="vm-bag-line" key={l.key}>
     <div className="vm-cart-item"><MenuPhoto key={item?.photoUrl||l.productId} src={item?.photoUrl??null}/><div><div className="vm-bag-heading"><strong>{l.quantity} × {l.name}</strong><strong>{money(l.quantity*l.priceCents)}</strong></div><small>{money(l.priceCents)} por unidade</small>{!!l.optionLabels?.length&&<p>{l.optionLabels.join(' · ')}</p>}{l.note&&<p>Observação: {l.note}</p>}</div></div>
     {view==='bag'&&!order.pending&&<><QuantityControl label={'Quantidade de '+l.name} value={l.quantity} disabled={!order.canEdit} onChange={n=>order.edit(l.key,n,l.note)}/>
      <label>Observações<textarea aria-label={'Observações de '+l.name} maxLength={160} value={l.note} disabled={!order.canEdit} onChange={e=>order.edit(l.key,l.quantity,e.target.value)}/></label>
      <div className="vm-cart-actions"><button type="button" className="btn secondary small" disabled={!order.canEdit||!item||item.revision!==l.productRevision||item.offerRef!==l.offerRef} onClick={()=>{setSelected(l.productId);setEditingLine(l.key);setDetailQty(l.quantity);setDetailNote(l.note);setDetailSelections(l.selections??[]);detailPos.current=0;setView('detail');}}>Editar item</button><button type="button" className="btn secondary small" aria-label={'Remover '+l.name} disabled={order.busy} onClick={()=>order.remove(l.key)}><Trash2 size={16}/> Remover</button></div></>}
    </article>;})}
    {!order.enabled&&!order.pending&&order.error&&<button type="button" className="btn secondary" disabled={!order.online} onClick={order.retryContext}>Verificar disponibilidade de pedidos</button>}
   </div>}
   {(view==='bag'||view==='review')&&<footer className="vertice-public-footer vm-bag-footer"><div><span>{order.receipt&&!order.lines.length?'Valor do último pedido registrado':order.lines.reduce((n,l)=>n+l.quantity,0)+' itens · Total estimado'}</span><strong>{money(order.receipt&&!order.lines.length?order.receipt.totalCents:order.totalCents)}</strong></div>{order.receipt&&!order.lines.length?<><button className="btn" type="button" onClick={()=>openView('status')}>Acompanhar pedido</button><button className="btn secondary" type="button" onClick={()=>openView('catalog')}>Continuar escolhendo</button></>:view==='bag'?<><button className="btn" type="button" disabled={!order.enabled||!order.online||order.busy||!order.lines.length} onClick={()=>openView('review')}>Revisar pedido</button><button className="btn secondary small" type="button" disabled={order.pending||order.busy} onClick={()=>openView('catalog')}>Continuar escolhendo</button></>:<><button className="btn" type="button" disabled={!order.enabled||!order.online||order.busy||!order.lines.length} onClick={order.confirm}>{order.busy?'Verificando…':order.pending?'Conferir se o pedido chegou':'Confirmar pedido'}</button><button className="btn secondary small" type="button" disabled={order.pending||order.busy} onClick={()=>openView('bag')}>Editar sacola</button></>}</footer>}
   {view==='catalog'&&(order.enabled||order.lines.length>0)&&<footer className="vertice-public-footer"><button type="button" className="btn vm-bag-launch" aria-label="Abrir sacola" onClick={()=>openView('bag')}><ShoppingBag size={20}/><span>Sacola · {order.lines.reduce((n,l)=>n+l.quantity,0)} itens</span><strong>{money(order.totalCents)}</strong></button><button type="button" className="btn secondary small" disabled={order.pending||order.busy} onClick={()=>openView('status')}>Meus pedidos</button>{order.notice&&<p role="status">{order.notice}</p>}{!order.enabled&&<button type="button" className="btn secondary small" disabled={!order.online||order.pending||order.busy||order.availability==='CHECKING'} onClick={order.retryContext}>Verificar disponibilidade de pedidos</button>}</footer>}
   {view==='catalog'&&!order.enabled&&!order.lines.length&&<footer className="vertice-public-footer">{order.availability==='CONSULTIVE'?'Para fazer um pedido, chame o garçom na tela inicial.':order.availability==='CHECKING'?'Consultando disponibilidade…':'Pedidos indisponíveis. Verifique a conexão ou solicite atendimento.'}{order.availability!=='CHECKING'&&<button type="button" className="btn secondary small" disabled={!order.online||order.pending||order.busy} onClick={order.retryContext}>Verificar disponibilidade de pedidos</button>}</footer>}
   {view==='detail'&&product&&order.enabled&&product.availability==='AVAILABLE'&&<footer className="vertice-public-footer"><button type="button" className="btn" disabled={!order.canEdit||!estimated||!editingLine&&order.lines.length>=50||!Number.isSafeInteger(detailQty)||detailQty<1||detailQty>99} onClick={()=>{if(editingLine?order.replace(editingLine,detailQty,detailNote,detailSelections):order.add(product.id,product.revision,detailQty,detailNote,detailSelections)){const next=editingLine?'bag':'catalog';setEditingLine(null);setDetailQty(1);setDetailNote('');setView(next);}}}>{estimated?(editingLine?'Salvar alterações · ':'Adicionar à sacola · ')+money(estimated.unit*detailQty):'Selecione os complementos'}</button></footer>}
  </section>
 </div>}/>;
}
