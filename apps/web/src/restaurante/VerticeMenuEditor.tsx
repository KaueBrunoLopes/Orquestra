import {useEffect,useMemo,useState,type FormEvent} from 'react';
import {BookOpen,Check,Image,Plus,RefreshCcw,Save,ShieldAlert} from 'lucide-react';
import {api,humanError,ApiError} from '../shared/api';
import {MenuOptionDraftEditor} from './MenuOptionDraftEditor';
import './VerticeMenuEditor.css';

type Category={id:string;name:string;position:number;visible:number;revision:number};
type Product={id:string;categoryId:string;name:string;description:string;priceCents:number;
 photoUrl:string|null;availability:'AVAILABLE'|'SOLD_OUT'|'ARCHIVED';position:number;revision:number};
type Catalog={categories:Category[];products:Product[];csrfToken?:string;canEdit?:boolean;staffRequired?:boolean;staffCsrfToken?:string;orderSetup?:{nativeVisible:boolean;orders:boolean;staff:boolean;kds:boolean;billing:boolean;mode:'WAITER'|'NFC'|'BOTH'|null;approval:boolean|null;restaurantSlug:string}};
const emptyProduct=()=>({name:'',description:'',price:'',photoUrl:'',availability:'AVAILABLE' as Product['availability'],categoryId:''});
/** Formulário monetário decimal: nunca enviar float à API/SQLite. */
export function parseMoneyToCents(value:string):number|null{
 const match=/^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(value.trim());
 if(!match)return null;
 const amount=Number(match[1])*100+Number((match[2]||'').padEnd(2,'0'));
 return Number.isSafeInteger(amount)&&amount<=100000000?amount:null;
}
const formatCents=(value:number)=>(value/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export function VerticeMenuEditor(){
 const [catalog,setCatalog]=useState<Catalog>({categories:[],products:[]});
 const mutate=(path:string,body:unknown,method='POST')=>{
  if(!catalog.csrfToken||!catalog.canEdit||catalog.staffRequired&&!catalog.staffCsrfToken)throw new Error('Sessão de edição de catálogo indisponível');
  return api(path,{method,headers:{'content-type':'application/json','X-CSRF-Token':catalog.csrfToken,...(catalog.staffCsrfToken?{'X-Staff-CSRF-Token':catalog.staffCsrfToken}:{})},body:JSON.stringify(body)});
 };
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const [error,setError]=useState(''),[notice,setNotice]=useState('');
 const [newCategory,setNewCategory]=useState('');
 const [selectedCategory,setSelectedCategory]=useState('');
 const [editingCategory,setEditingCategory]=useState<Category|null>(null);
 const [productForm,setProductForm]=useState(emptyProduct);
 const [editingProduct,setEditingProduct]=useState<Product|null>(null);
 const [savingProduct,setSavingProduct]=useState(false);
 const [view,setView]=useState<'list'|'form'|'options'>('list'),[search,setSearch]=useState(''),[page,setPage]=useState(1);
 const [optionsProduct,setOptionsProduct]=useState<Product|null>(null);
 const pageSize=12;
 const visibleCategories=useMemo(()=>catalog.categories.filter(c=>c.visible===1),[catalog.categories]);
 const byCategory=useMemo(()=>catalog.products.filter(p=>p.availability!=='ARCHIVED'&&(!selectedCategory||p.categoryId===selectedCategory)&&(!search.trim()||(p.name+' '+p.description).toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR')))),[catalog.products,selectedCategory,search]);
 const pages=Math.max(1,Math.ceil(byCategory.length/pageSize)),currentPage=Math.min(page,pages),shown=byCategory.slice((currentPage-1)*pageSize,currentPage*pageSize);
 useEffect(()=>setPage(1),[selectedCategory,search]);
 const load=async()=>{
  setLoading(true);setError('');setNotice('');
  try{
   const result=await api<Catalog>('/restaurant/vertice/menu');
   setCatalog(result);
   setSelectedCategory(current=>!current||result.categories.some(c=>c.id===current)?current:'');
  }catch(e){setError(humanError(e));}
  finally{setLoading(false);}
 };
 useEffect(()=>{void load();},[]);
 const fail=(e:unknown)=>{
  if(e instanceof ApiError&&e.status===409){
   setError('Os dados foram modificados em outro dispositivo. Recarregue antes de salvar novamente.');
  }else if(e instanceof ApiError&&e.status===422){
   setError('Revise os campos. Confira valores, nomes e links (devem começar com https://).');
  }else setError(humanError(e));
 };
 const addCategory=async(e:FormEvent)=>{
  e.preventDefault();if(busy||!navigator.onLine)return;
  setBusy(true);setError('');setNotice('');
  try{
   await mutate('/restaurant/vertice/menu/categories',{name:newCategory,position:catalog.categories.length,visible:true});
   setNewCategory('');await load();setNotice('Categoria publicada no cardápio.');
  }catch(e){fail(e);}finally{setBusy(false);}
 };
 const saveCategory=async(e:FormEvent)=>{
  e.preventDefault();if(busy||!editingCategory||!navigator.onLine)return;
  setBusy(true);setError('');setNotice('');
  try{
   await mutate('/restaurant/vertice/menu/categories/'+editingCategory.id,
    {name:editingCategory.name,position:editingCategory.position,visible:editingCategory.visible===1,revision:editingCategory.revision},'PATCH');
   setEditingCategory(null);await load();setNotice('Categoria atualizada.');
  }catch(e){fail(e);}finally{setBusy(false);}
 };
 const startProduct=(p:Product)=>{
  setEditingProduct(p);setView('form');
  setProductForm({name:p.name,description:p.description,price:(p.priceCents/100).toFixed(2),
   photoUrl:p.photoUrl??'',availability:p.availability,categoryId:p.categoryId});
  setSelectedCategory(p.categoryId);
 };
 const resetProduct=(categoryId=selectedCategory)=>{setEditingProduct(null);setProductForm({...emptyProduct(),categoryId});};
 const saveProduct=async(e:FormEvent)=>{
  e.preventDefault();if(savingProduct||!navigator.onLine)return;
  const priceCents=parseMoneyToCents(productForm.price);
  if(priceCents===null){setError('Informe um valor válido em reais, com até duas casas decimais.');return;}
  const input={name:productForm.name,description:productForm.description,
   priceCents,photoUrl:productForm.photoUrl.trim()||null,
   categoryId:productForm.categoryId,availability:productForm.availability,
   position:editingProduct?.position??catalog.products.length};
  setSavingProduct(true);setError('');setNotice('');
  try{
   if(editingProduct)
    await mutate('/restaurant/vertice/menu/products/'+editingProduct.id,{...input,revision:editingProduct.revision},'PATCH');
   else await mutate('/restaurant/vertice/menu/products',input);
   resetProduct(input.categoryId);setSelectedCategory(input.categoryId);await load();setNotice('Produto salvo. Você pode cadastrar outro na mesma categoria.');
  }catch(e){fail(e);}finally{setSavingProduct(false);}
 };
 const toggleSoldOut=async(p:Product)=>{
  if(busy||!navigator.onLine)return;setBusy(true);setError('');setNotice('');
  try{
   await mutate('/restaurant/vertice/menu/products/'+p.id,{
    categoryId:p.categoryId,name:p.name,description:p.description,
    priceCents:p.priceCents,photoUrl:p.photoUrl,position:p.position,revision:p.revision,
    availability:p.availability==='AVAILABLE'?'SOLD_OUT':'AVAILABLE'
   },'PATCH');
   await load();setNotice('Disponibilidade atualizada. Pedidos anteriores não foram alterados.');
  }catch(e){fail(e);}finally{setBusy(false);}
 };
 if(loading)return <section className="vertice-menu-panel" role="status">Carregando cardápio…</section>;
 return <section className="vertice-menu-panel" aria-label="Cardápio digital">
  <header className="vertice-menu-header">
   <div><span className="restaurant-eyebrow">CARDÁPIO DIGITAL</span><h2>Produtos e categorias</h2>
    <p>As alterações salvas aparecem imediatamente. Produtos esgotados permanecem visíveis, mas não podem receber novos pedidos.</p></div>
   <button type="button" className="btn secondary small" disabled={busy||savingProduct} onClick={()=>void load()}><RefreshCcw size={16}/> Recarregar</button>
  </header>
  <p className="vertice-menu-explanation"><ShieldAlert size={17}/> Pedidos do cardápio e solicitações rápidas são fluxos separados. Para pôr foto num prato, cole o link da imagem (começando com https://).</p>
  {catalog.orderSetup&&<section className="vm-order-setup" aria-label="Disponibilidade de pedidos pelo celular"><h3>Pedidos pelo celular</h3><p><strong>{!catalog.orderSetup.nativeVisible?'Cardápio nativo oculto':!catalog.orderSetup.orders?'Somente consulta — módulo Pedidos desativado':!catalog.orderSetup.staff||!catalog.orderSetup.kds?'Configuração operacional incompleta':!catalog.orderSetup.mode?'Somente consulta — origem dos pedidos não configurada':catalog.orderSetup.mode==='WAITER'?'Somente garçom':catalog.orderSetup.approval?'Celular — aprovação da equipe':'Celular — envio direto'}</strong></p><p>Cardápio {catalog.orderSetup.nativeVisible?'visível':'oculto'} · Pedidos {catalog.orderSetup.orders?'ativos':'inativos'} · Equipe {catalog.orderSetup.staff?'ativa':'inativa'} · Cozinha {catalog.orderSetup.kds?'ativa':'inativa'} · Caixa completo {catalog.orderSetup.billing?'ativo':'inativo (ver baixa básica)'}</p><p>Para receber pedidos do celular na cozinha, ative os módulos do plano e selecione NFC ou Garçom e NFC na Gerência. Aprovação da equipe é recomendada enquanto não houver autorização presencial; o cliente sempre revisa e confirma a sacola.</p>{catalog.orderSetup.staff&&<a className="btn secondary small" href={'/equipe?restaurante='+encodeURIComponent(catalog.orderSetup.restaurantSlug)+'&area=gerencia'}>Configurar pedidos na Gerência</a>}</section>}
  {error&&<p className="notice error" role="alert">{error}</p>}
  {notice&&<p className="notice success" role="status"><Check size={16}/>{notice}</p>}
  <div className="vertice-menu-layout">
   <aside className="vertice-menu-categories" aria-label="Categorias do cardápio">
    <h3>Categorias</h3>
    <div className="vertice-menu-category-list">
     <button type="button" className={!selectedCategory?'selected':''} onClick={()=>setSelectedCategory('')}><span>Todos os produtos</span><small>{catalog.products.filter(p=>p.availability!=='ARCHIVED').length} itens</small></button>
     {catalog.categories.map(c=><button key={c.id} type="button" className={selectedCategory===c.id?'selected':''}
      onClick={()=>setSelectedCategory(c.id)}>
      <span>{c.name}</span><small>{c.visible===1?'Publicada':'Oculta'}</small>
     </button>)}
     {!catalog.categories.length&&<p>Nenhuma categoria cadastrada.</p>}
    </div>
    {catalog.canEdit&&(editingCategory?<form onSubmit={e=>void saveCategory(e)} className="vertice-menu-editor">
     <label>Editar categoria<input value={editingCategory.name} maxLength={80} onChange={e=>setEditingCategory(p=>p?{...p,name:e.target.value}:p)}/></label>
     <label className="toggle"><input type="checkbox" checked={editingCategory.visible===1} onChange={e=>setEditingCategory(p=>p?{...p,visible:e.target.checked?1:0}:p)}/> Visível</label>
     <div className="vertice-menu-actions"><button className="btn small" disabled={busy}>Salvar</button><button className="btn secondary small" type="button" onClick={()=>setEditingCategory(null)}>Cancelar</button></div>
    </form>:<form onSubmit={e=>void addCategory(e)} className="vertice-menu-editor">
     <label>Nova categoria<input value={newCategory} maxLength={80} onChange={e=>setNewCategory(e.target.value)} placeholder="Ex.: Pratos principais" required/></label>
     <button className="btn small" disabled={busy||newCategory.trim().length<2}><Plus size={16}/> Criar categoria</button>
    </form>)}
    {catalog.canEdit&&!editingCategory&&selectedCategory&&<button className="vertice-menu-text-action" type="button" onClick={()=>setEditingCategory(catalog.categories.find(c=>c.id===selectedCategory)??null)}>Editar categoria selecionada</button>}
   </aside>
   <div className="vertice-menu-main">
    <div className="vertice-menu-section-head"><h3>{view==='options'?'Complementos e ofertas':view==='form'&&catalog.canEdit?(editingProduct?'Editar produto':'Cadastrar produto'):'Produtos'}</h3><small>{visibleCategories.length} categorias visíveis · {byCategory.length} produtos</small></div>
    <div className="vertice-menu-tabs" role="group" aria-label="Área do cardápio"><button type="button" className="btn secondary" aria-pressed={view==='list'} disabled={savingProduct} onClick={()=>setView('list')}>Ver produtos</button>{catalog.canEdit&&<button type="button" className="btn" aria-pressed={view==='form'} disabled={savingProduct} onClick={()=>{if(view!=='form'){if(!editingProduct&&!productForm.name)resetProduct();setView('form');}}}><Plus size={16}/>{editingProduct?'Continuar edição':'Cadastrar produto'}</button>}</div>
    {(view==='list'||!catalog.canEdit)&&<><label className="vertice-menu-search">Buscar produto<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Nome ou descrição"/></label>
    <div className="vertice-menu-product-grid">
     {shown.map(p=><article key={p.id} className="vertice-menu-product">
      <div className="vertice-menu-photo">{p.photoUrl?<img src={p.photoUrl} alt="" loading="lazy" referrerPolicy="no-referrer"/>:<Image size={24}/>}</div>
      <div className="vertice-menu-product-detail"><h4>{p.name}</h4><p>{p.description||'Sem descrição'}</p>
       <div className="vertice-menu-product-meta"><strong>{formatCents(p.priceCents)}</strong><span>{p.availability==='AVAILABLE'?'Disponível':'Esgotado'}</span></div>
       {catalog.canEdit&&<div className="vertice-menu-actions"><button className="btn secondary small" type="button" disabled={busy||savingProduct} onClick={()=>startProduct(p)}>Editar</button>
        <button className="btn secondary small" type="button" disabled={busy||savingProduct}
         onClick={()=>void toggleSoldOut(p)}>{p.availability==='AVAILABLE'?'Marcar esgotado':'Disponibilizar'}</button><button className="btn secondary small" type="button" disabled={busy||savingProduct} onClick={()=>{setOptionsProduct(p);setView('options');}}>Complementos</button></div>}
      </div>
     </article>)}
     {!byCategory.length&&<div className="vertice-menu-empty"><BookOpen size={26}/><p>Nenhum produto encontrado.</p></div>}
    </div>{pages>1&&<div className="vertice-menu-pagination"><button type="button" className="btn secondary small" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}>Anterior</button><span>Página {currentPage} de {pages}</span><button type="button" className="btn secondary small" disabled={currentPage===pages} onClick={()=>setPage(currentPage+1)}>Próxima</button></div>}</>}
    {catalog.canEdit&&view==='options'&&optionsProduct&&catalog.csrfToken&&<MenuOptionDraftEditor key={optionsProduct.id} productId={optionsProduct.id} productName={optionsProduct.name} csrfToken={catalog.csrfToken} parseMoney={parseMoneyToCents} onClose={()=>setView('list')}/>}
    {catalog.canEdit&&view==='form'&&<form className="vertice-menu-form" onSubmit={e=>void saveProduct(e)}>
     <h3>{editingProduct?'Editar produto':'Novo produto'}</h3>
     <div className="vertice-menu-form-grid">
      <label>Nome<input maxLength={120} required value={productForm.name} onChange={e=>setProductForm(p=>({...p,name:e.target.value}))}/></label>
      <label>Categoria<select required value={productForm.categoryId} onChange={e=>setProductForm(p=>({...p,categoryId:e.target.value}))}>
       <option value="">Selecione</option>{catalog.categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label>Preço (R$)<input inputMode="decimal" placeholder="29,90" required value={productForm.price} onChange={e=>setProductForm(p=>({...p,price:e.target.value}))}/></label>
      <label>Disponibilidade<select value={productForm.availability} onChange={e=>setProductForm(p=>({...p,availability:e.target.value as Product['availability']}))}>
       <option value="AVAILABLE">Disponível</option><option value="SOLD_OUT">Esgotado</option>{editingProduct&&<option value="ARCHIVED">Arquivado</option>}</select></label>
      <label className="vertice-menu-span">Descrição<textarea maxLength={800} rows={3} value={productForm.description} onChange={e=>setProductForm(p=>({...p,description:e.target.value}))}/></label>
      <label className="vertice-menu-span">Link da foto (opcional)<input inputMode="url" placeholder="https://..." value={productForm.photoUrl} onChange={e=>setProductForm(p=>({...p,photoUrl:e.target.value}))}/></label>
     </div>
     <div className="vertice-menu-actions"><button className="btn" disabled={savingProduct||!productForm.categoryId}><Save size={17}/>{savingProduct?'Salvando…':editingProduct?'Salvar alterações':'Adicionar produto'}</button>
      {editingProduct&&<button className="btn secondary" type="button" disabled={savingProduct} onClick={()=>{resetProduct();setView('list');}}>Cancelar edição</button>}<button className="btn secondary" type="button" disabled={savingProduct} onClick={()=>setView('list')}>Voltar aos produtos</button></div>
    </form>}
   </div>
  </div>
 </section>;
}
