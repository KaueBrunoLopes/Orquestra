import {useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {OptionFields,estimateOptions,type OptionGroup,type Selection} from './MenuOptionFields';
import {StaffOrderWorkspace} from './StaffOrderWorkspace';
import {api,post,ApiError,humanError,makeIdempotency} from '../shared/api';

export type OrderProduct={id:string;name:string;priceCents:number;revision:number;availability:string;categoryId?:string;categoryName?:string;optionGroups?:OptionGroup[];offerRef?:string;regularPriceCents?:number};
export type StaffConsumption={seatCount:number;groups:{seatNumber:number|null;grossCents:number;quantity:number}[];items:{id:string;name:string;quantity:number;seatNumber:number|null;state:string;grossCents:number}[];truncated:boolean};
type Context={expectedVersion:number;occupancyRef:string;seatCount?:number;csrfToken:string;nfcNeedsApproval?:boolean;kdsEnabled?:boolean};
export type StaffDraftLine={key:string;productId:string;productRevision:number;quantity:number;seatNumber:number|null;note:string;name:string;priceCents:number;selections?:Selection[];optionLabels?:string[];offerRef?:string};
type Line=StaffDraftLine;
type Command={idempotencyKey:string;occupancyRef:string;expectedVersion:number;items:Pick<Line,'productId'|'productRevision'|'quantity'|'seatNumber'|'note'|'selections'|'offerRef'>[]};
type Receipt={roundId:string;revision:number;totalCents:number;reused:boolean;awaitingApproval?:boolean};
export type PublicOrderControls={
 enabled:boolean;canEdit:boolean;pending:boolean;busy:boolean;online:boolean;error:string;notice:string;availability:'CHECKING'|'CONSULTIVE'|'ERROR'|'READY';nfcNeedsApproval?:boolean;kdsEnabled?:boolean;
 receipt:Receipt|null;
 lines:ReadonlyArray<Readonly<Line>>;totalCents:number;
 add:(productId:string,revision:number,quantity:number,note:string,selections?:Selection[])=>boolean;
 edit:(key:string,quantity:number,note:string)=>void;replace:(key:string,quantity:number,note:string,selections:Selection[])=>boolean;remove:(key:string)=>void;
 confirm:()=>void;retryContext:()=>void;
};
const money=(c:number)=>(c/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const orderError=(e:unknown)=>{
 if(e instanceof ApiError){const m:Record<string,string>={
  CHECK_VERSION_CONFLICT:'A comanda mudou. Confira o pedido novamente.',
  OCCUPANCY_CHANGED:'A mesa recebeu outro atendimento. Os itens ainda não enviados foram descartados; confira a nova ocupação.',
  PRODUCT_CHANGED:'O preço ou produto mudou. Atualize o cardápio e selecione novamente.',
  PRODUCT_UNAVAILABLE:'Um produto não está mais disponível. Atualize o cardápio.',
  PAYLOAD_TOO_LARGE:'Pedido muito grande. Reduza os itens ou complementos e confirme novamente.',
  OPTION_SELECTION_INVALID:'Confira os complementos obrigatórios e a disponibilidade.',
  SEAT_INVALID:'A cadeira mudou ou não está disponível.',OCCUPANCY_CLOSED:'O atendimento foi encerrado.',
  ORDER_ORIGIN_DISABLED:'Esta modalidade de pedido não está disponível.',ORDERS_UNAVAILABLE:'Pedidos indisponíveis.'};
  return m[e.code]||humanError(e);
 }
 return humanError(e);
};
export function OrderComposer({endpoint,products,online,onRefresh,onPendingChange,onEnabledChange,staffView=false,staffConsumption,onDraftChange,renderPublic}:{
 endpoint:string;products:OrderProduct[];online:boolean;onRefresh:()=>void;onPendingChange?:(pending:boolean)=>void;onEnabledChange?:(enabled:boolean)=>void;staffView?:boolean;staffConsumption?:StaffConsumption|null;onDraftChange?:(draft:boolean)=>void;renderPublic?:(order:PublicOrderControls)=>ReactNode;
}){
 const [context,setContext]=useState<Context|null>(null),[unavailable,setUnavailable]=useState(false);
 const [availability,setAvailability]=useState<PublicOrderControls['availability']>('CHECKING'),[receipt,setReceipt]=useState<Receipt|null>(null);
 const [lines,setLines]=useState<Line[]>([]),[productId,setProductId]=useState(''),[quantity,setQuantity]=useState(1),[seat,setSeat]=useState(''),[note,setNote]=useState('');
 const [staffSelections,setStaffSelections]=useState<Selection[]>([]);
 useEffect(()=>setStaffSelections([]),[productId]);
 const [category,setCategory]=useState(''),[productSearch,setProductSearch]=useState('');
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[pending,setPending]=useState(false);
 const lock=useRef(false),commandRef=useRef<Command|null>(null),lastOccupancy=useRef<string|null>(null);
 const callbacks=useRef({onPendingChange,onEnabledChange,onDraftChange});callbacks.current={onPendingChange,onEnabledChange,onDraftChange};
 useEffect(()=>{callbacks.current.onDraftChange?.(lines.length>0);},[lines.length]);
 useEffect(()=>()=>callbacks.current.onDraftChange?.(false),[]);
 const available=products.filter(p=>p.availability==='AVAILABLE'&&Number.isSafeInteger(p.revision)&&p.revision>0);
 const categories=Array.from(new Map(available.filter(p=>p.categoryId&&p.categoryName).map(p=>[p.categoryId!,p.categoryName!])).entries());
 const activeCategory=categories.some(([id])=>id===category)?category:'';
 const normalize=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');
 const visibleProducts=staffView?available.filter(p=>(!activeCategory||p.categoryId===activeCategory)&&(!productSearch.trim()||normalize(p.name).includes(normalize(productSearch.trim())))):available;
 function acceptContext(c:Context){
  if(typeof c.occupancyRef!=='string'||!/^([a-f0-9]{64})$/.test(c.occupancyRef))throw new Error('Contexto de ocupação inválido');
  if(lastOccupancy.current&&lastOccupancy.current!==c.occupancyRef&&!commandRef.current){
   setLines([]);setReceipt(null);setProductId('');setSeat('');setNote('');setQuantity(1);
   setError('A mesa recebeu outro atendimento. Os itens ainda não enviados foram descartados; confira a nova ocupação.');
  }
  lastOccupancy.current=c.occupancyRef;setContext(c);setUnavailable(false);setAvailability('READY');callbacks.current.onEnabledChange?.(true);
 }
 function rejectContext(e:unknown){
  // Apenas códigos explícitos de configuração representam consulta. Falha de rede,
  // CSRF, sessão inválida ou 404 inesperado não vira solicitação rápida.
  const consultive=e instanceof ApiError&&['ORDERS_UNAVAILABLE','ORDER_ORIGIN_DISABLED'].includes(e.code);
  setUnavailable(true);setContext(null);setAvailability(consultive?'CONSULTIVE':'ERROR');
  if(!commandRef.current&&e instanceof ApiError&&[401,409,410].includes(e.status)){setLines([]);setReceipt(null);}
  if(staffView||!consultive)setError(orderError(e));else setError('');
  callbacks.current.onEnabledChange?.(false);
 }
 async function loadContext(){
  setAvailability('CHECKING');
  try{const c=await api<Context>(endpoint+'/context');acceptContext(c);}
  catch(e){rejectContext(e);}
 }
 useEffect(()=>{let active=true;setAvailability('CHECKING');void api<Context>(endpoint+'/context').then(c=>{if(active)acceptContext(c);}).catch(e=>{if(active)rejectContext(e);});return()=>{active=false;callbacks.current.onEnabledChange?.(false);callbacks.current.onPendingChange?.(false);};},[endpoint]);
 useEffect(()=>{if(!pending)return;const guard=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',guard);return()=>window.removeEventListener('beforeunload',guard);},[pending]);
 // Public NFC uses the same state and send path; never accepts a seat or client price.
 const canPublicEdit=availability==='READY'&&!!context&&!unavailable&&online&&!pending&&!busy;
 function addPublic(id:string,revision:number,qty:number,text:string,selections:Selection[]=[]){
  if(!renderPublic||staffView||!canPublicEdit||lock.current||commandRef.current||!navigator.onLine||lines.length>=50)return false;
  const p=available.find(x=>x.id===id&&x.revision===revision);
  if(!p||!Number.isSafeInteger(qty)||qty<1||qty>99||text.length>160)return false;
  const estimated=estimateOptions(p,selections);if(!estimated)return false;
  const line:Line={key:makeIdempotency(),productId:p.id,productRevision:p.revision,quantity:qty,seatNumber:null,note:text.trim(),name:p.name,priceCents:estimated.unit,...(p.offerRef?{offerRef:p.offerRef}:{}),...(selections.length?{selections,optionLabels:estimated.labels}:{})};
  setLines(v=>v.length>=50?v:[...v,line]);setError('');setNotice('');return true;
 }
 function editPublic(key:string,qty:number,text:string){
  if(!renderPublic||staffView||!canPublicEdit||lock.current||commandRef.current||!Number.isSafeInteger(qty)||qty<1||qty>99||text.length>160)return;
  setLines(v=>v.map(l=>l.key===key?{...l,quantity:qty,note:text}:l));
 }
 function replacePublic(key:string,qty:number,text:string,selections:Selection[]){
  if(!renderPublic||staffView||!canPublicEdit||lock.current||commandRef.current||!navigator.onLine||!Number.isSafeInteger(qty)||qty<1||qty>99||text.length>160)return false;
  const old=lines.find(l=>l.key===key);if(!old)return false;
  const p=available.find(p=>p.id===old.productId&&p.revision===old.productRevision&&p.offerRef===old.offerRef);
  if(!p){setError('O produto mudou. Remova o item e selecione novamente.');return false;}
  const estimated=estimateOptions(p,selections);if(!estimated)return false;
  setLines(v=>v.map(l=>l.key===key?{...l,quantity:qty,note:text.trim(),priceCents:estimated.unit,selections:selections.length?selections:undefined,optionLabels:estimated.labels}:l));setError('');return true;
 }
 function removePublic(key:string){
  if(!renderPublic||staffView||pending||busy||lock.current||commandRef.current)return;
  setLines(v=>v.filter(l=>l.key!==key));
 }
 function markPending(value:boolean){setPending(value);callbacks.current.onPendingChange?.(value);}
 function add(e:FormEvent){
  e.preventDefault();if(!online||pending||busy||!context||lines.length>=50)return;
  const p=available.find(x=>x.id===productId),seatNumber=seat===''?null:Number(seat);
  if(!p||!Number.isSafeInteger(quantity)||quantity<1||quantity>99||note.length>160||
   (seatNumber!==null&&(!context.seatCount||seatNumber<1||seatNumber>context.seatCount)))return;
  const estimated=estimateOptions(p,staffSelections);if(!estimated){setError('Confira os complementos obrigatórios.');return;}
  setLines(v=>[...v,{key:makeIdempotency(),productId:p.id,productRevision:p.revision,quantity,seatNumber,note:note.trim(),name:p.name,priceCents:estimated.unit,...(p.offerRef?{offerRef:p.offerRef}:{}),...(staffSelections.length?{selections:staffSelections,optionLabels:estimated.labels}:{})}]);
  setStaffSelections([]);
  setQuantity(1);setNote('');setError('');setNotice('');
 }
 function addStaffLine(product:OrderProduct,seatNumber:number|null,qty:number,text:string,selections:Selection[],key?:string){
  if(!staffView||!canPublicEdit||lock.current||commandRef.current||!navigator.onLine||!context||!Number.isSafeInteger(qty)||qty<1||qty>99||text.length>160||seatNumber!==null&&(!Number.isSafeInteger(seatNumber)||seatNumber<1||seatNumber>(context.seatCount??0)))return false;
  const p=available.find(v=>v.id===product.id&&v.revision===product.revision&&v.offerRef===product.offerRef);
  if(!p)return false;
  const estimated=estimateOptions(p,selections);if(!estimated)return false;
  const existing=key?lines.find(l=>l.key===key):undefined;
  if(key&&(!existing||existing.productId!==p.id))return false;
  const merge=!key&&!text.trim()&&!selections.length&&!p.optionGroups?.length;
  const target=merge?lines.find(l=>l.productId===p.id&&l.productRevision===p.revision&&l.offerRef===p.offerRef&&l.seatNumber===seatNumber&&!l.note&&!l.selections?.length&&l.quantity+qty<=99):undefined;
  if(!existing&&!target&&lines.length>=50)return false;
  const line:Line={key:key??makeIdempotency(),productId:p.id,productRevision:p.revision,quantity:qty,seatNumber,note:text.trim(),name:p.name,priceCents:estimated.unit,...(p.offerRef?{offerRef:p.offerRef}:{}),...(selections.length?{selections,optionLabels:estimated.labels}:{})};
  setLines(v=>{
   if(key)return v.map(l=>l.key===key?line:l);
   if(merge){const match=v.find(l=>l.productId===p.id&&l.productRevision===p.revision&&l.offerRef===p.offerRef&&l.seatNumber===seatNumber&&!l.note&&!l.selections?.length&&l.quantity+qty<=99);if(match)return v.map(l=>l.key===match.key?{...l,quantity:l.quantity+qty}:l);}
   return v.length<50?[...v,line]:v;
  });setError('');setNotice('');return true;
 }
 function quantityStaff(key:string,qty:number){
  if(!staffView||!canPublicEdit||lock.current||commandRef.current||!Number.isSafeInteger(qty)||qty<1||qty>99)return;
  setLines(v=>v.map(l=>l.key===key?{...l,quantity:qty}:l));setNotice('');
 }
 function removeStaff(key:string){if(!staffView||pending||busy||lock.current||commandRef.current)return;setLines(v=>v.filter(l=>l.key!==key));}
 async function send(){
  if(lock.current||!online||!context||!navigator.onLine||!commandRef.current&&availability!=='READY')return;
  const wasUncertain=!!commandRef.current;
  if(!commandRef.current){
   if(!lines.length)return;
   const stale=lines.some(l=>!available.some(p=>p.id===l.productId&&p.revision===l.productRevision&&p.offerRef===l.offerRef));
   if(stale){setError('O cardápio mudou. Remova os itens desatualizados e selecione novamente.');return;}
   commandRef.current={idempotencyKey:makeIdempotency(),expectedVersion:context.expectedVersion,occupancyRef:context.occupancyRef,items:lines.map(({productId,productRevision,quantity,seatNumber,note,selections,offerRef})=>({productId,productRevision,quantity,seatNumber,note:note.trim(),...(selections?.length?{selections}:{}),...(offerRef?{offerRef}:{})}))};
   if(new TextEncoder().encode(JSON.stringify(commandRef.current)).byteLength>8192){commandRef.current=null;setError('Pedido muito grande. Reduza os itens ou complementos e confirme novamente.');return;}
  }
  lock.current=true;setBusy(true);markPending(true);setError('');setNotice('');
  try{
   const receipt=await post<Receipt>(endpoint+'/rounds',commandRef.current,{'content-type':'application/json','X-CSRF-Token':context.csrfToken});
   commandRef.current=null;markPending(false);setLines([]);
   setContext(c=>c?{...c,expectedVersion:receipt.revision}:c);
   setReceipt(receipt);setNotice('Pedido registrado: '+money(receipt.totalCents)+'.'+(receipt.awaitingApproval?' Aguardando aprovação da equipe.':''));if(staffView)onRefresh();
  }catch(e){
   const uncertain=wasUncertain||!(e instanceof ApiError)||e.status===0||e.status>=500||e.status===429;
   if(uncertain){setError('Envio não confirmado. Não faça outro pedido igual. Verifique repetindo apenas este envio ou consulte a equipe.');}
   else{
    commandRef.current=null;markPending(false);setError(orderError(e));
    if(e instanceof ApiError&&['OCCUPANCY_CHANGED','OCCUPANCY_CLOSED'].includes(e.code)){setLines([]);setProductId('');setSeat('');setNote('');setQuantity(1);setContext(null);}
    if(e instanceof ApiError&&['PRODUCT_CHANGED','PRODUCT_UNAVAILABLE'].includes(e.code)){onRefresh();}
    await loadContext();
   }
  }finally{lock.current=false;setBusy(false);}
 }
 if(renderPublic&&!staffView)return <>{renderPublic({enabled:availability==='READY'&&!!context&&!unavailable,canEdit:canPublicEdit,pending,busy,online,error,notice,lines,availability,receipt,nfcNeedsApproval:context?.nfcNeedsApproval,kdsEnabled:context?.kdsEnabled,
  totalCents:lines.reduce((n,l)=>n+l.priceCents*l.quantity,0),add:addPublic,edit:editPublic,replace:replacePublic,remove:removePublic,
  confirm:()=>void send(),retryContext:()=>{if(online&&!busy&&!pending&&!lock.current){setError('');void loadContext();}}})}</>;
 if(unavailable&&!pending&&!staffView)return null;
 if(!context)return error?<section className="panel"><p role="alert">{error}</p><button type="button" className="btn secondary small" disabled={!online} onClick={()=>void loadContext()}>Verificar disponibilidade de pedidos</button></section>:staffView?<p role="status">Verificando disponibilidade do lançamento…</p>:null;
 if(staffView)return <StaffOrderWorkspace key={context.occupancyRef} products={available} seatCount={context.seatCount??0} consumption={staffConsumption} lines={lines} online={online} busy={busy} pending={pending} canEdit={canPublicEdit} error={error} notice={notice} onAdd={addStaffLine} onQuantity={quantityStaff} onRemove={removeStaff} onSend={()=>void send()}/>;
 return <section className="panel" aria-label="Novo pedido"><h3>Novo pedido</h3>
  {!online&&<p className="notice warning" role="status">Sem conexão. Novos lançamentos estão bloqueados.</p>}
  {error&&<p className="notice error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {staffView&&context.seatCount!==undefined&&<div className="staff-seat-overview">
   <h4>Consumo por cadeira</h4><p className="hint">Valores brutos dos itens ativos, sem pagamentos ou descontos. Para saldo final, consulte o Caixa.</p>
   <div className="staff-comanda-seat-grid">{[null,...Array.from({length:context.seatCount},(_,i)=>i+1)].map(n=>{const value=n===null?'':String(n),g=staffConsumption?.groups.find(x=>x.seatNumber===n),items=staffConsumption?.items.filter(x=>x.seatNumber===n)??[];return <div className="staff-seat-card" key={value||'collective'}><button type="button" className="staff-comanda-tile" aria-pressed={seat===value} disabled={pending||busy||!online} onClick={()=>setSeat(value)}><strong>{n===null?'Coletivo':'Cadeira '+n}</strong><span>{staffConsumption?money(g?.grossCents??0):'Consumo não consultado'}</span><small>+ Lançar item</small></button>{items.length>0&&<details><summary>{items.length} lançamento(s)</summary><ul>{items.map(i=><li key={i.id}>{i.quantity}× {i.name} · {money(i.grossCents)}{i.state==='CANCELLED'?' · Cancelado':i.state==='AWAITING_APPROVAL'?' · Aguardando aprovação':''}</li>)}</ul></details>}</div>;})}</div>
   {staffConsumption&&<p><strong>Total bruto da mesa: {money(staffConsumption.groups.reduce((sum,g)=>sum+g.grossCents,0))}</strong></p>}
   {staffConsumption?.truncated&&<p className="hint">Listagem limitada a 500 lançamentos; os totais incluem todos os itens ativos.</p>}
  </div>}
  {staffView&&!available.length&&<p role="status">Nenhum produto disponível para lançar. Cadastre ou disponibilize itens no cardápio digital.</p>}
  {!pending&&<form onSubmit={add}><fieldset disabled={!online||busy||lines.length>=50}>
   {staffView&&<div className="staff-product-picker"><h4>Cardápio por categoria</h4>
    {categories.length>0&&<div className="staff-product-categories" role="group" aria-label="Categorias de produtos"><button type="button" aria-pressed={!activeCategory} onClick={()=>{setCategory('');setProductId('');}}>Todos</button>{categories.map(([id,name])=><button key={id} type="button" aria-pressed={activeCategory===id} onClick={()=>{setCategory(id);setProductId('');}}>{name}</button>)}</div>}
    <label>Buscar produto<input type="search" value={productSearch} placeholder="Digite o nome" onChange={e=>{setProductSearch(e.target.value);setProductId('');}}/></label>
    <p className="hint">{visibleProducts.length} produto(s) disponível(is)</p>
    {!visibleProducts.length&&<p role="status">Nenhum produto encontrado. Troque a categoria ou limpe a busca.</p>}
    <div className="staff-product-grid" role="group" aria-label="Produtos disponíveis">{visibleProducts.slice(0,60).map(p=><button type="button" key={p.id} className="staff-product-tile" aria-pressed={productId===p.id} onClick={()=>setProductId(p.id)}><strong>{p.name}</strong><span>{money(p.priceCents)}</span></button>)}</div>
    {visibleProducts.length>60&&<p className="hint">Exibindo os primeiros 60. Use a busca ou o seletor para todos os resultados.</p>}
   </div>}
   <label>Produto<select aria-label="Produto" value={visibleProducts.some(p=>p.id===productId)?productId:''} required onChange={e=>setProductId(e.target.value)}><option value="">Selecione</option>{visibleProducts.map(p=><option key={p.id} value={p.id}>{p.name} — {money(p.priceCents)}</option>)}</select></label>
   {context.seatCount!==undefined&&<label>Cadeira<select aria-label="Cadeira" value={seat} onChange={e=>setSeat(e.target.value)}><option value="">Consumo coletivo da mesa</option>{Array.from({length:context.seatCount},(_,i)=><option key={i+1} value={i+1}>Cadeira {i+1}</option>)}</select></label>}
   <label>Quantidade<input aria-label="Quantidade" type="number" min={1} max={99} required value={quantity} onChange={e=>setQuantity(Number(e.target.value))}/></label>
   <label>Observação (opcional)<input aria-label="Observação (opcional)" maxLength={160} value={note} onChange={e=>setNote(e.target.value)}/></label>
   {!!visibleProducts.find(p=>p.id===productId)?.optionGroups?.length&&<OptionFields groups={visibleProducts.find(p=>p.id===productId)!.optionGroups!} selected={staffSelections} onChange={setStaffSelections}/>}
   <button className="btn secondary small" type="submit" disabled={!visibleProducts.some(p=>p.id===productId&&estimateOptions(p,staffSelections))}>Adicionar ao pedido</button>
  </fieldset></form>}
  {lines.map(l=><div className="inline-controls" key={l.key}><span>{l.quantity} × {l.name}{l.optionLabels?.length?' · '+l.optionLabels.join(', '):''}{l.seatNumber?' · Cadeira '+l.seatNumber:''}{l.note?' · '+l.note:''}</span><strong>{money(l.priceCents*l.quantity)}</strong>{!pending&&<button className="btn secondary small" type="button" disabled={busy} onClick={()=>setLines(v=>v.filter(x=>x.key!==l.key))}>Remover</button>}</div>)}
  {!!lines.length&&<p><strong>Total estimado: {money(lines.reduce((n,l)=>n+l.priceCents*l.quantity,0))}</strong></p>}
  <button type="button" className="btn" disabled={!online||busy||!lines.length} onClick={()=>void send()}>{busy?'Verificando…':pending?'Verificar o mesmo envio':'Confirmar pedido'}</button>
 </section>;
}
