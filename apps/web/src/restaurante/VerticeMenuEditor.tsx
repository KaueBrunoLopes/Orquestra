import {useEffect,useMemo,useState,type FormEvent} from 'react';
import {BookOpen,Check,Image,Plus,RefreshCcw,Save,ShieldAlert} from 'lucide-react';
import {api,humanError,ApiError} from '../shared/api';
import './VerticeMenuEditor.css';

type Category={id:string;name:string;position:number;visible:number;revision:number};
type Product={id:string;categoryId:string;name:string;description:string;priceCents:number;
 photoUrl:string|null;availability:'AVAILABLE'|'SOLD_OUT'|'ARCHIVED';position:number;revision:number};
type Catalog={categories:Category[];products:Product[];csrfToken?:string;canEdit?:boolean;staffRequired?:boolean;staffCsrfToken?:string};
const emptyProduct=()=>({name:'',description:'',price:'',photoUrl:'',availability:'AVAILABLE' as Product['availability'],categoryId:''});
/** Formulário monetário decimal: nunca enviar float à API/SQLite. */
export function parseMoneyToCents(value:string):number|null{
 const match=/^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(value.trim());
 if(!match)return null;
 const amount=Number(match[1])*100+Number((match[2]||'').padEnd(2,'0'));
 return Number.isSafeInteger(amount)&&amount<=100000000?amount:null;
}
const formatCents=(value:number)=>(value/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export function VerticeMenuEditor({onOpenStaff}:{onOpenStaff?:()=>void}={}){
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
 const visibleCategories=useMemo(()=>catalog.categories.filter(c=>c.visible===1),[catalog.categories]);
 const byCategory=useMemo(()=>catalog.products.filter(p=>p.availability!=='ARCHIVED'&&(!selectedCategory||p.categoryId===selectedCategory)),[catalog.products,selectedCategory]);
 const load=async()=>{
  setLoading(true);setError('');setNotice('');
  try{
   const result=await api<Catalog>('/restaurant/vertice/menu');
   setCatalog(result);
   setSelectedCategory(current=>result.categories.some(c=>c.id===current)?current:result.categories[0]?.id||'');
  }catch(e){setError(humanError(e));}
  finally{setLoading(false);}
 };
 useEffect(()=>{void load();},[]);
 const fail=(e:unknown)=>{
  if(e instanceof ApiError&&e.status===409){
   setError('Os dados foram modificados em outro dispositivo. Recarregue antes de salvar novamente.');
  }else if(e instanceof ApiError&&e.status===422){
   setError('Revise os campos. Valores, nomes e links HTTPS precisam estar dentro dos limites.');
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
  setEditingProduct(p);
  setProductForm({name:p.name,description:p.description,price:(p.priceCents/100).toFixed(2),
   photoUrl:p.photoUrl??'',availability:p.availability,categoryId:p.categoryId});
  setSelectedCategory(p.categoryId);
 };
 const resetProduct=()=>{setEditingProduct(null);setProductForm(emptyProduct());};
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
   resetProduct();await load();setNotice('Produto salvo e atualizado no cardápio.');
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
 return <section className="vertice-menu-panel" aria-label="Cardápio nativo Vértice">
  <header className="vertice-menu-header">
   <div><span className="restaurant-eyebrow">VÉRTICE · CARDÁPIO</span><h2>Produtos e categorias</h2>
    <p>As alterações salvas aparecem imediatamente. Produtos esgotados permanecem visíveis, mas não podem receber novos pedidos.</p></div>
   <button type="button" className="btn secondary small" disabled={busy||savingProduct} onClick={()=>void load()}><RefreshCcw size={16}/> Recarregar</button>
  </header>
  <p className="vertice-menu-explanation"><ShieldAlert size={17}/> Este cardápio é independente das solicitações rápidas e do link de cardápio externo. Fotos são URLs HTTPS; o upload será tratado na integração de armazenamento.</p>
  {catalog.staffRequired&&!catalog.canEdit&&<div className="notice warning vertice-menu-locked" role="status"><p><strong>Para editar o cardápio, a gerência precisa estar conectada neste aparelho.</strong> Abra o /equipe, entre com o PIN do gerente (ou de quem pode editar o cardápio), confirme o MFA e depois clique em Recarregar.</p><p>Ainda não tem gerente? Siga os primeiros passos em <strong>Equipe e aparelhos</strong>.</p><div className="inline-controls"><a className="btn small" href="/equipe" target="_blank" rel="noopener">Abrir /equipe</a>{onOpenStaff&&<button type="button" className="btn secondary small" onClick={onOpenStaff}>Ir para Equipe e aparelhos</button>}</div></div>}
  {error&&<p className="notice error" role="alert">{error}</p>}
  {notice&&<p className="notice success" role="status"><Check size={16}/>{notice}</p>}
  <div className="vertice-menu-layout">
   <aside className="vertice-menu-categories" aria-label="Categorias do cardápio">
    <h3>Categorias</h3>
    <div className="vertice-menu-category-list">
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
    <div className="vertice-menu-section-head"><h3>Produtos</h3><small>{visibleCategories.length} categorias visíveis · {byCategory.length} produtos</small></div>
    <div className="vertice-menu-product-grid">
     {byCategory.map(p=><article key={p.id} className="vertice-menu-product">
      <div className="vertice-menu-photo">{p.photoUrl?<img src={p.photoUrl} alt="" loading="lazy" referrerPolicy="no-referrer"/>:<Image size={24}/>}</div>
      <div className="vertice-menu-product-detail"><h4>{p.name}</h4><p>{p.description||'Sem descrição'}</p>
       <div className="vertice-menu-product-meta"><strong>{formatCents(p.priceCents)}</strong><span>{p.availability==='AVAILABLE'?'Disponível':'Esgotado'}</span></div>
       {catalog.canEdit&&<div className="vertice-menu-actions"><button className="btn secondary small" type="button" disabled={busy||savingProduct} onClick={()=>startProduct(p)}>Editar</button>
        <button className="btn secondary small" type="button" disabled={busy||savingProduct}
         onClick={()=>void toggleSoldOut(p)}>{p.availability==='AVAILABLE'?'Marcar esgotado':'Disponibilizar'}</button></div>}
      </div>
     </article>)}
     {!byCategory.length&&<div className="vertice-menu-empty"><BookOpen size={26}/><p>Nenhum produto nesta categoria.</p></div>}
    </div>
    {catalog.canEdit&&<form className="vertice-menu-form" onSubmit={e=>void saveProduct(e)}>
     <h3>{editingProduct?'Editar produto':'Novo produto'}</h3>
     <div className="vertice-menu-form-grid">
      <label>Nome<input maxLength={120} required value={productForm.name} onChange={e=>setProductForm(p=>({...p,name:e.target.value}))}/></label>
      <label>Categoria<select required value={productForm.categoryId} onChange={e=>setProductForm(p=>({...p,categoryId:e.target.value}))}>
       <option value="">Selecione</option>{catalog.categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label>Preço (R$)<input inputMode="decimal" placeholder="29,90" required value={productForm.price} onChange={e=>setProductForm(p=>({...p,price:e.target.value}))}/></label>
      <label>Disponibilidade<select value={productForm.availability} onChange={e=>setProductForm(p=>({...p,availability:e.target.value as Product['availability']}))}>
       <option value="AVAILABLE">Disponível</option><option value="SOLD_OUT">Esgotado</option>{editingProduct&&<option value="ARCHIVED">Arquivado</option>}</select></label>
      <label className="vertice-menu-span">Descrição<textarea maxLength={800} rows={3} value={productForm.description} onChange={e=>setProductForm(p=>({...p,description:e.target.value}))}/></label>
      <label className="vertice-menu-span">Imagem HTTPS (opcional)<input inputMode="url" placeholder="https://..." value={productForm.photoUrl} onChange={e=>setProductForm(p=>({...p,photoUrl:e.target.value}))}/></label>
     </div>
     <div className="vertice-menu-actions"><button className="btn" disabled={savingProduct||!productForm.categoryId}><Save size={17}/>{savingProduct?'Salvando…':editingProduct?'Salvar alterações':'Adicionar produto'}</button>
      {editingProduct&&<button className="btn secondary" type="button" onClick={resetProduct}>Cancelar edição</button>}</div>
    </form>}
   </div>
  </div>
 </section>;
}
