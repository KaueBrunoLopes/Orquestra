import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,Check,ChevronRight,Minus,Plus,Search,ShoppingBag,SlidersHorizontal,X} from 'lucide-react';
import {OptionFields,estimateOptions,type Selection} from './MenuOptionFields';
import type {OrderProduct,StaffConsumption,StaffDraftLine} from './OrderComposer';
import './StaffOrderWorkspace.css';

const money=(n:number)=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');
const seatLabel=(n:number|null)=>n===null?'Coletivo':'Cadeira '+n;
const stateLabels:Record<string,string>={AWAITING_APPROVAL:'Aguardando aprovação',RECEIVED:'Recebido',IN_PREPARATION:'Em preparo',READY:'Pronto',CANCELLED:'Cancelado'};
type Edit={product:OrderProduct;key?:string;seatNumber:number|null;quantity:number;note:string;selections:Selection[]};
type Props={products:OrderProduct[];seatCount:number;consumption?:StaffConsumption|null;lines:StaffDraftLine[];online:boolean;busy:boolean;pending:boolean;canEdit:boolean;error:string;notice:string;onAdd:(product:OrderProduct,seat:number|null,quantity:number,note:string,selections:Selection[],key?:string)=>boolean;onQuantity:(key:string,quantity:number)=>void;onRemove:(key:string)=>void;onSend:()=>void};
export function StaffOrderWorkspace({products,seatCount,consumption,lines,online,busy,pending,canEdit,error,notice,onAdd,onQuantity,onRemove,onSend}:Props){
 const [seat,setSeat]=useState<number|null>(null),[category,setCategory]=useState(''),[query,setQuery]=useState(''),[limit,setLimit]=useState(60);
 const [mode,setMode]=useState<'review'|'product'|'consumption'|null>(null),[edit,setEdit]=useState<Edit|null>(null),[returnToReview,setReturnToReview]=useState(false),[localError,setLocalError]=useState('');
 const dialog=useRef<HTMLDialogElement>(null),search=useRef<HTMLInputElement>(null),trigger=useRef<HTMLElement|null>(null);
 const selectedSeat=seat!==null&&seat<=seatCount?seat:null;
 const categories=Array.from(new Map(products.filter(p=>p.categoryId&&p.categoryName).map(p=>[p.categoryId!,p.categoryName!])).entries());
 const selectedCategory=categories.some(([id])=>id===category)?category:'';
 const visible=products.filter(p=>(!selectedCategory||p.categoryId===selectedCategory)&&(!query.trim()||normalize(p.name).includes(normalize(query.trim()))));
 const total=lines.reduce((n,l)=>n+l.priceCents*l.quantity,0),count=lines.reduce((n,l)=>n+l.quantity,0),gross=consumption?.groups.reduce((n,g)=>n+g.grossCents,0);
 const draftCount=(n:number|null)=>lines.reduce((sum,l)=>sum+(l.seatNumber===n?l.quantity:0),0);
 const priced=edit?estimateOptions(edit.product,edit.selections):null;
 const editable=canEdit&&!busy&&!pending;
 useEffect(()=>{setLimit(60);},[query,selectedCategory]);
 useEffect(()=>{const d=dialog.current;if(!d)return;if(mode&&!d.open)d.showModal();else if(!mode&&d.open){d.close();requestAnimationFrame(()=>trigger.current?.focus());}},[mode]);
 useEffect(()=>{if(mode==='review'&&!lines.length&&!busy&&!pending)setMode(null);},[mode,lines.length,busy,pending]);
 function open(next:'review'|'product'|'consumption'){if(!mode)trigger.current=document.activeElement instanceof HTMLElement?document.activeElement:null;setLocalError('');setMode(next);}
 function close(){if(busy)return;if(mode==='product'&&returnToReview){setEdit(null);setMode('review');}else{setEdit(null);setMode(null);}setLocalError('');}
 function configure(p:OrderProduct,line?:StaffDraftLine){
  if(!editable)return;
  setEdit({product:p,key:line?.key,seatNumber:line?.seatNumber??selectedSeat,quantity:line?.quantity??1,note:line?.note??'',selections:line?.selections??[]});
  if(line)setEdit(e=>e?{...e,seatNumber:line.seatNumber}:e);
  setReturnToReview(!!line);open('product');
 }
 function choose(p:OrderProduct){
  if(!editable)return;
  if(p.optionGroups?.length){configure(p);return;}
  if(onAdd(p,selectedSeat,1,'',[])){setLocalError('');}else setLocalError('Não foi possível adicionar. Confira o limite do pedido e a disponibilidade.');
 }
 function save(){
  if(!edit||!priced||!editable||!Number.isInteger(edit.quantity)||edit.quantity<1||edit.quantity>99||edit.note.length>160)return;
  if(!onAdd(edit.product,edit.seatNumber,edit.quantity,edit.note,edit.selections,edit.key)){setLocalError('Item não atualizado. Confira o produto, cadeira e limite do pedido.');return;}
  close();
 }
 function editLine(l:StaffDraftLine){if(l.seatNumber!==null&&l.seatNumber>seatCount){setLocalError('Cadeira indisponível. Remova o item e lance novamente na cadeira correta.');return;}const p=products.find(p=>p.id===l.productId&&p.revision===l.productRevision&&p.offerRef===l.offerRef);if(!p){setLocalError('Produto desatualizado. Remova e selecione novamente.');return;}configure(p,l);}
 const groupedSeats=[null,...Array.from({length:seatCount},(_,i)=>i+1)];
 // Se a gerência reduzir as cadeiras durante a edição, o garçom ainda pode remover os itens antigos.
 const reviewSeats=[...new Set([...groupedSeats,...lines.map(l=>l.seatNumber)])];
 const consumptionSeats=[...new Set([...groupedSeats,...(consumption?.groups.map(g=>g.seatNumber)??[]),...(consumption?.items.map(i=>i.seatNumber)??[])])];
 return <section className="waiter-order-workspace" aria-label="Novo pedido">
  {!online&&<p className="notice warning" role="status">Sem conexão. Novos lançamentos estão bloqueados.</p>}
  {error&&<p className="notice error" role="alert">{error}</p>}{notice&&<p className="waiter-order-notice" role="status"><Check size={16}/>{notice}</p>}
  <div className="waiter-order-context">
   <button className="waiter-consumption-link" type="button" onClick={()=>open('consumption')}><span>Consumo lançado</span><strong>{gross===undefined?'Consultar':money(gross)}</strong><ChevronRight size={17}/></button>
   <div className="waiter-seat-heading"><strong>Para quem?</strong><span>{seatLabel(selectedSeat)}</span></div>
   <div className="waiter-seat-strip" role="group" aria-label="Cadeiras e mesa toda">{groupedSeats.map(n=><button key={n??'all'} className="waiter-seat-button" type="button" aria-pressed={selectedSeat===n} disabled={!editable} onClick={()=>setSeat(n)}><strong>{seatLabel(n)}</strong>{draftCount(n)>0&&<span>{draftCount(n)} novo(s)</span>}</button>)}</div>
  </div>
  <div className="waiter-order-body">
   <div className="waiter-catalog">
    <label className="waiter-search"><Search size={18} aria-hidden="true"/><input ref={search} aria-label="Buscar produto" type="search" placeholder="Buscar produto" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button type="button" aria-label="Limpar busca" onClick={()=>{setQuery('');search.current?.focus();}}><X size={17}/></button>}</label>
    <div className="waiter-category-strip" role="group" aria-label="Categorias de produtos"><button type="button" aria-pressed={!selectedCategory} onClick={()=>setCategory('')}>Todos</button>{categories.map(([id,name])=><button type="button" key={id} aria-pressed={selectedCategory===id} onClick={()=>setCategory(id)}>{name}</button>)}</div>
    {!visible.length&&<p role="status">Nenhum produto encontrado.</p>}
    <div className="waiter-product-grid" aria-label="Produtos disponíveis">{visible.slice(0,limit).map(p=>{const added=lines.reduce((n,l)=>n+(l.productId===p.id&&l.seatNumber===selectedSeat?l.quantity:0),0);return <article className="waiter-product" key={p.id}><button type="button" className="waiter-product-main" disabled={!editable} onClick={()=>choose(p)} aria-label={p.name+' · '+money(p.priceCents)+(p.optionGroups?.length?' · Selecionar opções':' · Adicionar')}><strong>{p.name}</strong><span>{money(p.priceCents)}{p.optionGroups?.length?' · opções':''}</span>{added>0&&<small>{added} no pedido</small>}<span className="waiter-add-icon"><Plus size={19}/></span></button>{!p.optionGroups?.length&&<button type="button" className="waiter-product-options" disabled={!editable} aria-label={'Opções de '+p.name} onClick={()=>configure(p)}><SlidersHorizontal size={17}/></button>}</article>;})}</div>
    {visible.length>limit&&<button type="button" className="btn secondary small waiter-more" onClick={()=>setLimit(v=>v+60)}>Mostrar mais produtos ({visible.length-limit})</button>}
   </div>
   <aside className="waiter-draft-preview" aria-label="Resumo do novo pedido"><h3>Novo pedido</h3>{!lines.length?<p>Toque em um produto para adicionar.</p>:lines.slice(0,8).map(l=><div className="waiter-preview-line" key={l.key}><span>{l.quantity}× {l.name}<small>{seatLabel(l.seatNumber)}</small></span><strong>{money(l.priceCents*l.quantity)}</strong></div>)}{lines.length>8&&<p>+ {lines.length-8} lançamento(s)</p>}</aside>
  </div>
  {localError&&!mode&&<p role="alert">{localError}</p>}
  <footer className="waiter-order-footer">
   <div aria-live="polite"><small>{count} {count===1?'item':'itens'} novos</small><strong>{money(total)}</strong></div>
   <button type="button" className="btn waiter-review" disabled={!lines.length||busy} onClick={()=>open('review')}><ShoppingBag size={19}/>{pending?'Consultar envio':'Revisar pedido'}<ChevronRight size={18}/></button>
  </footer>
  <dialog ref={dialog} className="waiter-order-sheet" aria-label={mode==='product'?'Configurar produto':mode==='consumption'?'Consumo da mesa':'Revisar pedido'} onCancel={e=>{e.preventDefault();close();}}>
   {mode&&<><header><h2>{mode==='product'?edit?.product.name:mode==='consumption'?'Consumo da mesa':'Revisar pedido'}</h2><button type="button" className="waiter-icon-button" aria-label="Fechar" disabled={busy} onClick={close}><X size={22}/></button></header>
   <div className="waiter-sheet-body">
   {mode==='product'&&edit&&<>
    <p className="waiter-sheet-context">{seatLabel(edit.seatNumber)} · {money(edit.product.priceCents)}</p>
    <label>Quantidade<div className="waiter-stepper"><button type="button" aria-label="Diminuir quantidade" disabled={!editable||edit.quantity<=1} onClick={()=>setEdit({...edit,quantity:edit.quantity-1})}><Minus size={20}/></button><input type="number" min={1} max={99} aria-label="Quantidade" disabled={!editable} value={edit.quantity} onChange={e=>setEdit({...edit,quantity:Number(e.target.value)})}/><button type="button" aria-label="Aumentar quantidade" disabled={!editable||edit.quantity>=99} onClick={()=>setEdit({...edit,quantity:edit.quantity+1})}><Plus size={20}/></button></div></label>
    {!!edit.product.optionGroups?.length&&<OptionFields groups={edit.product.optionGroups} selected={edit.selections} disabled={!editable} onChange={selections=>setEdit({...edit,selections})}/>}
    <label>Observação (opcional)<textarea rows={2} maxLength={160} value={edit.note} disabled={!editable} onChange={e=>setEdit({...edit,note:e.target.value})}/></label>
    {localError&&<p role="alert">{localError}</p>}
   </>}
   {mode==='review'&&<>{error&&<p role="alert">{error}</p>}{localError&&<p role="alert">{localError}</p>}
    {pending&&<p role="status">Não refaça o pedido. Toque em “Conferir se o pedido chegou”.</p>}
    {reviewSeats.filter(n=>lines.some(l=>l.seatNumber===n)).map(n=><section className="waiter-review-group" key={n??'all'}><h3>{seatLabel(n)}</h3>{lines.filter(l=>l.seatNumber===n).map(l=><article className="waiter-review-line" key={l.key}><div><strong>{l.name}</strong><small>{l.optionLabels?.join(' · ')}{l.note?' · '+l.note:''}</small><strong>{money(l.priceCents*l.quantity)}</strong></div><div className="waiter-review-quantity"><button type="button" aria-label={'Diminuir '+l.name} disabled={!editable||l.quantity<=1} onClick={()=>onQuantity(l.key,l.quantity-1)}><Minus size={18}/></button><span>{l.quantity}</span><button type="button" aria-label={'Aumentar '+l.name} disabled={!editable||l.quantity>=99} onClick={()=>onQuantity(l.key,l.quantity+1)}><Plus size={18}/></button></div>{!pending&&<div className="waiter-review-actions"><button type="button" className="btn secondary small" disabled={!editable} onClick={()=>editLine(l)}>Editar</button><button type="button" className="btn secondary small" disabled={busy} onClick={()=>onRemove(l.key)}>Remover</button></div>}</article>)}</section>)}
    {lines.some(l=>l.seatNumber!==null&&l.seatNumber>seatCount)&&<p role="alert">A configuração de cadeiras mudou. Remova os itens das cadeiras indisponíveis antes de enviar.</p>}
   </>}
   {mode==='consumption'&&<>{!consumption?<p>Consumo ainda não consultado. Atualize a comanda.</p>:<><p><strong>Total bruto da mesa: {money(gross??0)}</strong></p><p className="hint">Sem pagamentos ou descontos. Saldo final no Caixa.</p>{consumptionSeats.map(n=>{const items=consumption.items.filter(i=>i.seatNumber===n),group=consumption.groups.find(g=>g.seatNumber===n);return <section key={n??'all'} className="waiter-review-group"><h3>{seatLabel(n)} · {money(group?.grossCents??0)}</h3>{items.length?items.map(i=><div className="waiter-preview-line" key={i.id}><span>{i.quantity}× {i.name}<small>{stateLabels[i.state]??i.state}</small></span><strong>{money(i.grossCents)}</strong></div>):<small>Sem lançamentos</small>}</section>;})}{consumption.truncated&&<p className="hint">Listagem limitada a 500 lançamentos; os totais incluem todos os itens ativos.</p>}</>}</>}
   </div>
   {mode==='product'&&edit&&<footer><button type="button" className="btn secondary" onClick={close} disabled={busy}><ArrowLeft size={17}/> Voltar</button><button type="button" className="btn" disabled={!editable||!priced||!Number.isInteger(edit.quantity)||edit.quantity<1||edit.quantity>99} onClick={save}>{edit.key?'Salvar':'Adicionar ao pedido'} · {priced?money(priced.unit*edit.quantity):'Confira opções'}</button></footer>}
   {mode==='review'&&<footer><div className="waiter-sheet-total"><span>Total estimado</span><strong>{money(total)}</strong></div><button type="button" className="btn" disabled={!online||busy||!lines.length||!pending&&(!editable||lines.some(l=>l.seatNumber!==null&&l.seatNumber>seatCount))} onClick={onSend}>{busy?'Verificando…':pending?'Conferir se o pedido chegou':'Confirmar pedido'}</button></footer>}
   </>}
  </dialog>
 </section>;
}
