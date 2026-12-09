import type {ReactNode} from 'react';
import './MenuOptionFields.css';
export type OptionGroup={id:string;name:string;min:number;max:number;options:{id:string;name:string;extraCents:number;available:boolean}[]};
export type Selection={groupId:string;optionIds:string[]};
export type OptionProduct={priceCents:number;optionGroups?:OptionGroup[]};
export function estimateOptions(p:OptionProduct,selected:Selection[]){
 let extra=0;const labels:string[]=[];
 const groups=p.optionGroups??[];
 if(selected.some(s=>!groups.some(g=>g.id===s.groupId)))return null;
 for(const g of groups){
  const ids=selected.find(s=>s.groupId===g.id)?.optionIds??[];
  if(ids.length<g.min||ids.length>g.max||new Set(ids).size!==ids.length)return null;
  for(const id of ids){const o=g.options.find(x=>x.id===id&&x.available);if(!o)return null;extra+=o.extraCents;labels.push(g.name+': '+o.name);}
 }
 const unit=p.priceCents+extra;
 return Number.isSafeInteger(unit)&&unit>=0&&unit<=100000000?{unit,labels}:null;
}
export function OptionFields({groups,selected,onChange,disabled=false}:{groups:OptionGroup[];selected:Selection[];onChange:(s:Selection[])=>void;disabled?:boolean}):ReactNode{
 const money=(n:number)=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 return <div className="vm-order-options">{groups.map(g=>{const ids=selected.find(x=>x.groupId===g.id)?.optionIds??[];
  function toggle(id:string){const next=ids.includes(id)?ids.filter(x=>x!==id):g.max===1?[id]:ids.length<g.max?[...ids,id]:ids;onChange([...selected.filter(x=>x.groupId!==g.id),...(next.length?[{groupId:g.id,optionIds:next}]:[])]);}
  return <fieldset key={g.id} disabled={disabled} className="vm-order-option-group"><legend>{g.name} · {g.min?'Obrigatório':'Opcional'} ({g.min}–{g.max})</legend>{g.options.map(o=><label key={o.id}><input type="checkbox" checked={ids.includes(o.id)} disabled={!o.available||!ids.includes(o.id)&&g.max>1&&ids.length>=g.max} onChange={()=>toggle(o.id)}/><span>{o.name}{!o.available?' · Esgotado':''}</span><strong>{o.extraCents?'+'+money(o.extraCents):'Incluso'}</strong></label>)}</fieldset>;})}</div>;
}
