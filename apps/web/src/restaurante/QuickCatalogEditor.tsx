import {useEffect,useState,type FormEvent} from 'react';
import {ArrowDown,ArrowUp,Check,Plus,RefreshCcw,Trash2} from 'lucide-react';
import {api,ApiError,humanError} from '../shared/api';
import {CALL_SECTORS,DEFAULT_SLA,SECTOR_LABEL,type CallSector} from '../shared/calls';
import './callRouting.css';
import {askConfirm} from '../shared/confirmDialog';

export type QuickItem={id:string;label:string;enabled:boolean;featured?:boolean;options?:string[];suboptions?:string[][];sector?:CallSector;slaMinutes?:number;urgent?:boolean;
 /** Só na tela: subgrupo de cada opção pelo nome dela, para não se perder enquanto a pessoa digita as opções. */
 subs?:Record<string,string[]>};
const optionKey=(v:string)=>v.trim().replace(/\s+/g,' ').toLocaleLowerCase('pt-BR');
/** Subgrupos que vêm do servidor (alinhados às opções) viram um mapa pelo nome da opção. */
const toEditor=(list:QuickItem[])=>list.map(({suboptions,...item})=>suboptions?.length?{...item,subs:Object.fromEntries((item.options||[]).map((o,i)=>[optionKey(o),suboptions[i]??[]]))}:item);
const DRINK='Pedir mais uma bebida';
/** Exemplo de opções do modelo de bebida; o restaurante troca à vontade (pedido de 06/12/2026). */
const DRINK_OPTIONS=['Repetir a mesma bebida','Refrigerante','Cerveja','Água','Suco'];
const OPTION_LIMIT=10;
/** Linhas vazias só existem enquanto a pessoa digita; não vão para o servidor. */
/** Valores padrão (Salão, 5 minutos, não urgente) não vão para o servidor, que guarda só o que muda. */
const cleanItems=(list:QuickItem[])=>list.map(({options,suboptions:_ignored,subs,sector,slaMinutes,urgent,...item})=>{
 const o=(options||[]).map(v=>v.trim()).filter(Boolean),next:QuickItem=o.length?{...item,options:o}:{...item};
 // Subgrupo alinhado às opções na ordem atual; tudo vazio = sem subgrupo.
 const so=o.map(v=>(subs?.[optionKey(v)]||[]).map(x=>x.trim()).filter(Boolean));
 if(item.featured&&so.some(l=>l.length))next.suboptions=so;
 if(sector&&sector!=='SALAO')next.sector=sector;
 if(slaMinutes&&slaMinutes!==DEFAULT_SLA)next.slaMinutes=slaMinutes;
 if(urgent)next.urgent=true;
 return next;
});
type QuickCatalogResponse={items:QuickItem[];version:number};
const LIMIT=12;
export function QuickCatalogEditor({onDirtyChange}:{onDirtyChange:(dirty:boolean)=>void}){
 const [items,setItems]=useState<QuickItem[]>([]),[saved,setSaved]=useState<QuickItem[]>([]);
 const [version,setVersion]=useState(0),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false);
 const [error,setError]=useState(''),[message,setMessage]=useState('');
 const dirty=JSON.stringify(cleanItems(items))!==JSON.stringify(saved);
 useEffect(()=>{onDirtyChange(dirty);},[dirty,onDirtyChange]);
 useEffect(()=>()=>onDirtyChange(false),[onDirtyChange]);
 useEffect(()=>{
  if(!dirty)return;
  const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};
  window.addEventListener('beforeunload',warn);
  return()=>window.removeEventListener('beforeunload',warn);
 },[dirty]);
 useEffect(()=>{
  let mounted=true;
  void api<QuickCatalogResponse>('/restaurant/quick-catalog')
   .then(r=>{if(mounted){setItems(toEditor(r.items));setSaved(r.items);setVersion(r.version);}})
   .catch(e=>{if(mounted)setError(humanError(e));})
   .finally(()=>{if(mounted)setLoading(false);});
  return()=>{mounted=false;};
 },[]);
 const load=async()=>{
  if(dirty&&!await askConfirm('Descartar alterações não salvas e carregar o catálogo atual?'))return;
  setLoading(true);setError('');setMessage('');
  try{const r=await api<QuickCatalogResponse>('/restaurant/quick-catalog');setItems(toEditor(r.items));setSaved(r.items);setVersion(r.version);}
  catch(e){setError(humanError(e));}
  finally{setLoading(false);}
 };
 const change=(id:string,fields:Partial<QuickItem>)=>setItems(previous=>previous.map(item=>item.id===id?{...item,...fields}:item));
 const move=(index:number,delta:number)=>{
  setItems(previous=>{
   const at=index+delta;if(at<0||at>=previous.length)return previous;
   const next=[...previous];[next[index],next[at]]=[next[at],next[index]];return next;
  });
 };
 const add=()=>{
  if(items.length>=LIMIT)return;
  setItems(previous=>[...previous,{id:'qi_'+crypto.randomUUID().replace(/-/g,''),label:'Novo item',enabled:false}]);
 };
 const save=async(e:FormEvent)=>{
  e.preventDefault();if(!dirty||saving||loading)return;
  setSaving(true);setError('');setMessage('');
  try{
   const r=await api<QuickCatalogResponse>('/restaurant/quick-catalog',{method:'PUT',body:JSON.stringify({items:cleanItems(items),version})});
   setItems(toEditor(r.items));setSaved(r.items);setVersion(r.version);
   setMessage('Catálogo salvo. Os itens habilitados já podem aparecer na tela NFC.');
  }catch(e){
   if(e instanceof ApiError&&e.code==='QUICK_CATALOG_CONFLICT')setError('Outro dispositivo atualizou o catálogo. Recarregue para conferir antes de salvar.');
   else if(e instanceof ApiError&&e.code==='INVALID_QUICK_CATALOG')setError('Revise os nomes: 2 a 42 caracteres, sem duplicatas e no máximo 12 itens. Opções: até 10 por botão, de 2 a 30 caracteres, sem repetir. Prazo: de 1 a 60 minutos.');
   else setError(humanError(e));
  }finally{setSaving(false);}
 };
 if(loading)return <section className="restaurant-quick-config" role="status" aria-label="Carregando catálogo de solicitações rápidas"><div className="restaurant-shimmer heading"/><div className="restaurant-shimmer kpi"/><div className="restaurant-shimmer kpi"/></section>;
 return <form className="restaurant-quick-config" onSubmit={e=>void save(e)}>
  <div className="restaurant-guest-heading">
   <div><div className="restaurant-eyebrow">ATENDIMENTO AUTÔNOMO</div><h2>Solicitações rápidas</h2>
    <p>Ofereça opções simples, sem pedidos de cozinha ou cobrança. Os itens aparecem somente quando você os habilitar.</p></div>
   <button type="button" className="btn secondary small" disabled={saving} onClick={()=>void load()}><RefreshCcw size={16}/> Recarregar</button>
  </div>
  {error&&<div className="notice error" role="alert">{error}</div>}
  {message&&<div className="notice success" role="status"><Check size={16}/>{message}</div>}
  <div className="restaurant-quick-content">
   <div className="restaurant-quick-hint"><span>Até {LIMIT} opções · {items.filter(i=>i.enabled).length} habilitada(s)</span><span>Na fila: atrasados e urgentes primeiro, depois conta, garçom e rápidos</span></div>
   <div className="restaurant-quick-list">
    {items.map((item,index)=><div className="restaurant-quick-editor-row" key={item.id}>
     <label className="restaurant-quick-enable"><input type="checkbox" checked={item.enabled} onChange={e=>change(item.id,{enabled:e.target.checked})}/><span>Ativo</span></label>
     <label className="restaurant-quick-enable restaurant-quick-featured" title="Mostra também como botão próprio na lista da página do cliente"><input type="checkbox" checked={!!item.featured} onChange={e=>change(item.id,{featured:e.target.checked||undefined})}/><span>Botão próprio</span></label>
     <label className="restaurant-quick-name">Descrição do item<input maxLength={42} value={item.label} onChange={e=>change(item.id,{label:e.target.value})} placeholder="Ex.: Água sem gelo"/></label>
     <div className="restaurant-quick-item-actions">
      <button type="button" disabled={index===0} onClick={()=>move(index,-1)} aria-label={'Mover '+item.label+' para cima'} title="Mover acima"><ArrowUp size={17}/></button>
      <button type="button" disabled={index===items.length-1} onClick={()=>move(index,1)} aria-label={'Mover '+item.label+' para baixo'} title="Mover abaixo"><ArrowDown size={17}/></button>
      <button type="button" onClick={()=>setItems(p=>p.filter(x=>x.id!==item.id))} aria-label={'Remover '+item.label} title="Remover"><Trash2 size={17}/></button>
     </div>
     <div className="restaurant-quick-routing">
      <label>Setor que atende<select value={item.sector??'SALAO'} onChange={e=>change(item.id,{sector:e.target.value as CallSector})}>
       {CALL_SECTORS.map(v=><option key={v} value={v}>{SECTOR_LABEL[v]}</option>)}</select></label>
      <label>Prazo (minutos)<input type="number" inputMode="numeric" min={1} max={60} value={item.slaMinutes??DEFAULT_SLA}
       onChange={e=>{const n=Math.round(Number(e.target.value));change(item.id,{slaMinutes:Number.isFinite(n)?Math.min(60,Math.max(1,n)):DEFAULT_SLA});}}/></label>
      <label className="restaurant-quick-enable"><input type="checkbox" checked={!!item.urgent} onChange={e=>change(item.id,{urgent:e.target.checked||undefined})}/><span>Urgente</span></label>
     </div>
     {item.featured&&<label className="restaurant-quick-options">Opções que o cliente escolhe (uma por linha, até {OPTION_LIMIT}; deixe vazio para pedir sem opções)
      <textarea rows={Math.min(Math.max((item.options?.length||0)+1,3),OPTION_LIMIT+1)} value={(item.options||[]).join('\n')} placeholder={'Ex.:\nCerveja\nRefrigerante\nÁgua'}
       onChange={e=>change(item.id,{options:e.target.value.split('\n').slice(0,OPTION_LIMIT)})}/></label>}
     {item.featured&&(item.options||[]).some(o=>o.trim())&&<div className="restaurant-quick-subgroups">
      <span className="restaurant-quick-subgroups-title">Subgrupos (opcional): itens dentro de cada opção, um por linha, até {OPTION_LIMIT}</span>
      {(item.options||[]).map(o=>o.trim()).filter(Boolean).map(option=>{const list=item.subs?.[optionKey(option)]||[],count=list.filter(v=>v.trim()).length;
       return <details key={optionKey(option)} className="restaurant-quick-subgroup" open={count>0||undefined}>
        <summary><span>{option}</span><small>{count?`${count} ${count===1?'item':'itens'}`:'sem subgrupo'}</small></summary>
        <label>Itens de {option}<textarea rows={Math.min(Math.max(list.length+1,3),OPTION_LIMIT+1)} value={list.join('\n')} placeholder={'Ex.:\nHeineken\nBrahma\nStella'}
         onChange={e=>change(item.id,{subs:{...item.subs,[optionKey(option)]:e.target.value.split('\n').slice(0,OPTION_LIMIT)}})}/></label>
       </details>;})}
     </div>}
    </div>)}
   </div>
   <button type="button" className="restaurant-quick-add" disabled={items.length>=LIMIT} onClick={add}><Plus size={17}/> Adicionar opção</button>
   {!items.some(i=>i.label.trim().toLocaleLowerCase('pt-BR')===DRINK.toLocaleLowerCase('pt-BR'))&&<button type="button" className="restaurant-quick-add" disabled={items.length>=LIMIT}
    onClick={()=>setItems(p=>[...p,{id:'qi_'+crypto.randomUUID().replace(/-/g,''),label:DRINK,enabled:true,featured:true,options:[...DRINK_OPTIONS]}])}><Plus size={17}/> Adicionar modelo “{DRINK}”</button>}
   <p className="restaurant-quick-warning">“Botão próprio” mostra o item direto na lista da página do cliente. Com opções, o cliente toca no botão, escolhe uma opção (por exemplo, Cerveja) e a equipe recebe o chamado com a opção escolhida. É um chamado, não um pedido com valor.</p>
   <p className="restaurant-quick-warning">Setor e prazo organizam a fila da equipe: cada garçom pode ver só o seu setor no /equipe, e o chamado fica marcado como atrasado quando passa do prazo. Urgente sobe para o topo.</p>
   <p className="restaurant-quick-warning">Desativar um item impede novos pedidos. Chamados já abertos continuam na fila até serem atendidos ou a mesa ser encerrada.</p>
  </div>
  <div className="restaurant-guest-form-footer">
   <span>Alterações salvas valem para todos os dispositivos deste restaurante.</span>
   <button type="submit" className="btn" disabled={saving||!dirty}>{saving?'Salvando…':dirty?'Salvar catálogo':'Catálogo salvo'}</button>
  </div>
 </form>;
}
