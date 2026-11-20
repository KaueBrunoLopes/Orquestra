import {useRef,type KeyboardEvent} from 'react';
import {ClipboardList,KeyRound,Layers3,Palette,Settings2} from 'lucide-react';

export type RestaurantTab='brand'|'tables'|'access'|'settings'|'audit';
type Props={
 active:RestaurantTab;
 onChange:(tab:RestaurantTab)=>void;
 tableCount:number;
};
export const restaurantSections=[
 {key:'brand',label:'Marca',icon:Palette},
 {key:'tables',label:'Mesas e NFC',icon:Layers3},
 {key:'access',label:'Acessos',icon:KeyRound},
 {key:'settings',label:'Configurações',icon:Settings2},
 {key:'audit',label:'Auditoria',icon:ClipboardList},
] as const;

export function AdminRestaurantTabs({active,onChange,tableCount}:Props){
 const buttons=useRef<(HTMLButtonElement|null)[]>([]);
 function onTabKeyDown(e:KeyboardEvent<HTMLButtonElement>,index:number){
  const max=restaurantSections.length-1;
  const next=e.key==='ArrowRight'?(index+1)%(max+1)
   :e.key==='ArrowLeft'?(index+max)%(max+1)
   :e.key==='Home'?0
   :e.key==='End'?max
   :null;
  if(next===null)return;
  e.preventDefault();
  onChange(restaurantSections[next].key);
  buttons.current[next]?.focus();
 }
 return <nav className="admin-restaurant-tabs" role="tablist" aria-label="Seções do restaurante">
  {restaurantSections.map((section,index)=>{
   const Icon=section.icon;
   return <button key={section.key} type="button" id={'admin-restaurant-tab-'+section.key}
    ref={element=>{buttons.current[index]=element;}}
    role="tab" aria-selected={active===section.key}
    aria-controls={'admin-restaurant-panel-'+section.key}
    tabIndex={active===section.key?0:-1}
    className={active===section.key?'active':''}
    onClick={()=>onChange(section.key)} onKeyDown={e=>onTabKeyDown(e,index)}>
    <Icon size={17}/><span>{section.label}</span>
    {section.key==='tables'&&<small aria-label={tableCount+' mesas cadastradas'}>{tableCount}</small>}
   </button>;
  })}
 </nav>;
}
