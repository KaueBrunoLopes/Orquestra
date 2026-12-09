import {useEffect,useRef,useState} from 'react';
import {ProductPresentationEditor} from './ProductPresentationEditor';
import {api,ApiError,humanError} from '../shared/api';

type Option={id:string;name:string;extraCents:number;available:boolean};
type Group={id:string;name:string;min:number;max:number;options:Option[]};
type Draft={productId:string;revision:number;groups:Group[];published:false};
type EditableGroup=Omit<Group,'options'>&{options:Array<Omit<Option,'extraCents'>&{price:string}>};
const editable=(groups:Group[]):EditableGroup[]=>groups.map(g=>({...g,options:g.options.map(({extraCents,...o})=>({...o,price:(extraCents/100).toFixed(2)}))}));
const newOption=()=>({id:crypto.randomUUID(),name:'',price:'0,00',available:true});
export function MenuOptionDraftEditor({productId,productName,csrfToken,parseMoney,onClose}:{productId:string;productName:string;csrfToken:string;parseMoney:(value:string)=>number|null;onClose:()=>void}){
 const path='/restaurant/vertice/menu/products/'+productId+'/option-draft';
 const [groups,setGroups]=useState<EditableGroup[]>([]),[revision,setRevision]=useState<number|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[dirty,setDirty]=useState(false);
 const [reload,setReload]=useState(0),[presentationKey,setPresentationKey]=useState(0);const saving=useRef(false);
 useEffect(()=>{let active=true;setRevision(null);setError('');setNotice('');
  void api<Draft>(path).then(d=>{if(!active)return;if(d.productId!==productId||d.published!==false||!Number.isSafeInteger(d.revision)||d.revision<0||!Array.isArray(d.groups))throw Error('Rascunho inválido.');setGroups(editable(d.groups));setRevision(d.revision);setDirty(false);}).catch(e=>{if(active)setError(humanError(e));});
  return()=>{active=false;};
 },[path,productId,reload]);
 function update(fn:(v:EditableGroup[])=>EditableGroup[]){setGroups(fn);setDirty(true);setNotice('');}
 const changeGroup=(id:string,fn:(g:EditableGroup)=>EditableGroup)=>update(gs=>gs.map(g=>g.id===id?fn(g):g));
 const changeOption=(gid:string,id:string,patch:Partial<EditableGroup['options'][number]>)=>changeGroup(gid,g=>({...g,options:g.options.map(o=>o.id===id?{...o,...patch}:o)}));
 async function save(){
  if(saving.current||busy||revision===null||!dirty||!navigator.onLine)return;
  const normalized:Group[]=[];
  for(const g of groups){
   const options:Option[]=[];
   if(g.name.trim().length<2||!Number.isInteger(g.min)||!Number.isInteger(g.max)||g.min<0||g.max<1||g.min>g.max||g.max>g.options.length){setError('Confira o nome e os limites de cada grupo.');return;}
   for(const {price,...o} of g.options){
    const extraCents=parseMoney(price);
    if(extraCents===null||o.name.trim().length<2){setError('Confira o nome e o valor de cada opção.');return;}
    options.push({...o,name:o.name.trim(),extraCents});
   }
   normalized.push({...g,name:g.name.trim(),options});
  }
  const body=JSON.stringify({revision,groups:normalized});
  if(new TextEncoder().encode(body).byteLength>8192){setError('Rascunho muito grande. Reduza a quantidade de opções.');return;}
  saving.current=true;setBusy(true);setError('');setNotice('');
  try{
   const result=await api<Draft>(path,{method:'PATCH',headers:{'content-type':'application/json','X-CSRF-Token':csrfToken},body});
   if(result.productId!==productId||result.published!==false||result.revision!==revision+1)throw Error('Resposta inesperada. Recarregue antes de editar.');
   setRevision(result.revision);setGroups(editable(result.groups));setDirty(false);setNotice('Rascunho salvo. Ainda não está disponível para pedidos.');
  }catch(e){setError(e instanceof ApiError&&e.status===409?'O rascunho mudou em outro dispositivo ou o produto foi arquivado. Recarregue antes de salvar.':humanError(e));}
  finally{saving.current=false;setBusy(false);}
 }
 async function publish(){
  if(saving.current||busy||dirty||revision===null||revision<1||!navigator.onLine)return;
  saving.current=true;setBusy(true);setError('');setNotice('');
  try{
   const publishPath=path.replace(/option-draft$/,'option-publish');
   const current=await api<{productId:string;productRevision:number;activeGroups:Group[]}>(publishPath);
   if(current.productId!==productId)throw Error('Produto inválido.');
   if(!window.confirm('Publicar os complementos salvos para novos pedidos deste produto? Os pedidos anteriores não mudam.'))return;
   await api(publishPath,{method:'PATCH',headers:{'content-type':'application/json','X-CSRF-Token':csrfToken},body:JSON.stringify({revision,productRevision:current.productRevision})});
   setPresentationKey(n=>n+1);setNotice('Complementos publicados. Os pedidos anteriores não foram alterados.');
  }catch(e){setError(e instanceof ApiError&&e.status===409?'O produto ou rascunho mudou. Recarregue antes de publicar.':humanError(e));}
  finally{saving.current=false;setBusy(false);}
 }
 const confirmDiscard=()=>!dirty||window.confirm('Descartar alterações não salvas deste rascunho?');
 return <section className="vertice-menu-form vm-option-draft" aria-label="Editor de complementos">
  <h3>{productName} — Complementos</h3>
  <p>Salve um rascunho para preparar os grupos. Publique somente quando estiver pronto para aplicar as opções aos novos pedidos. Os pedidos anteriores não mudam.</p>
  {error&&<p className="notice error" role="alert">{error}</p>}{notice&&<p className="notice success" role="status">{notice}</p>}
  {revision===null&&!error&&<p role="status">Carregando complementos…</p>}
  {revision!==null&&<fieldset disabled={busy} className="vm-option-draft-fields">
   {groups.map((g,i)=><fieldset className="vm-option-group" key={g.id}>
    <legend>Grupo {i+1}</legend>
    <label>Nome do grupo<input value={g.name} maxLength={120} onChange={e=>changeGroup(g.id,v=>({...v,name:e.target.value}))}/></label>
    <div className="vertice-menu-form-grid"><label>Mínimo de escolhas<input type="number" min={0} max={g.options.length} value={g.min} onChange={e=>changeGroup(g.id,v=>({...v,min:Number(e.target.value)}))}/></label><label>Máximo de escolhas<input type="number" min={1} max={g.options.length} value={g.max} onChange={e=>changeGroup(g.id,v=>({...v,max:Number(e.target.value)}))}/></label></div>
    {g.options.map((o,j)=><div className="vm-option-row" key={o.id}>
     <label>Nome da opção {j+1}<input value={o.name} maxLength={120} onChange={e=>changeOption(g.id,o.id,{name:e.target.value})}/></label>
     <label>Adicional (R$)<input inputMode="decimal" value={o.price} onChange={e=>changeOption(g.id,o.id,{price:e.target.value})}/></label>
     <label className="vm-option-toggle"><input type="checkbox" checked={o.available} onChange={e=>changeOption(g.id,o.id,{available:e.target.checked})}/> Disponível</label>
     <button className="btn secondary small" type="button" disabled={g.options.length<=1} onClick={()=>changeGroup(g.id,v=>{const options=v.options.filter(x=>x.id!==o.id),max=Math.min(v.max,options.length);return {...v,options,max,min:Math.min(v.min,max)};})}>Remover opção</button>
    </div>)}
    <div className="vertice-menu-actions"><button className="btn secondary small" type="button" disabled={g.options.length>=30} onClick={()=>changeGroup(g.id,v=>({...v,options:[...v.options,newOption()]}))}>Adicionar opção</button><button className="btn secondary small" type="button" onClick={()=>update(gs=>gs.filter(x=>x.id!==g.id))}>Remover grupo</button></div>
   </fieldset>)}
   <button className="btn secondary" type="button" disabled={groups.length>=12} onClick={()=>update(gs=>[...gs,{id:crypto.randomUUID(),name:'',min:0,max:1,options:[newOption()]}])}>Adicionar grupo</button>
  </fieldset>}
  <div className="vertice-menu-actions"><button type="button" className="btn" disabled={busy||revision===null||!dirty} onClick={()=>void save()}>{busy?'Salvando…':'Salvar rascunho'}</button><button type="button" className="btn" disabled={busy||dirty||revision===null||revision<1} onClick={()=>void publish()}>Publicar complementos</button><button type="button" className="btn secondary" disabled={busy} onClick={()=>{if(confirmDiscard())setReload(n=>n+1);}}>Recarregar rascunho</button><button type="button" className="btn secondary" disabled={busy} onClick={()=>{if(confirmDiscard())onClose();}}>Voltar aos produtos</button></div>
  <ProductPresentationEditor key={productId+':'+presentationKey} productId={productId} csrfToken={csrfToken} parseMoney={parseMoney}/>
 </section>;
}
