/** Catálogo de serviços leves — nenhuma venda, pedido de cozinha ou campo livre público. */
/** `featured`: também aparece como botão próprio na lista do NFC (ex.: "Pedir mais uma bebida", 06/12/2026). */
export type QuickItem={id:string;label:string;enabled:boolean;featured?:boolean};
export type QuickCatalog=QuickItem[];
export const QUICK_CATALOG_LIMIT=12;
export const DEFAULT_QUICK_ITEMS:QuickCatalog=[
 {id:'qi_water',label:'Água',enabled:false},
 {id:'qi_napkins',label:'Guardanapos',enabled:false},
 {id:'qi_cutlery',label:'Talheres',enabled:false},
 {id:'qi_ice',label:'Gelo',enabled:false},
 {id:'qi_drink',label:'Pedir mais uma bebida',enabled:false}
];

export function normalizeQuickCatalog(input:unknown):QuickCatalog|null{
 if(!Array.isArray(input)||input.length>QUICK_CATALOG_LIMIT)return null;
 const ids=new Set<string>(),labels=new Set<string>(),out:QuickCatalog=[];
 for(const raw of input){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
  const item=raw as Record<string,unknown>;
  if(typeof item.id!=='string'||!/^qi_[A-Za-z0-9_-]{3,64}$/.test(item.id)||typeof item.label!=='string'||typeof item.enabled!=='boolean'||item.featured!==undefined&&typeof item.featured!=='boolean')return null;
  const label=item.label.trim().replace(/\s+/g,' ');
  if(label.length<2||label.length>42||/[\u0000-\u001f\u007f<>]/.test(label))return null;
  const normalizedLabel=label.normalize('NFC').toLocaleLowerCase('pt-BR');
  if(ids.has(item.id)||labels.has(normalizedLabel))return null;
  ids.add(item.id);labels.add(normalizedLabel);
  out.push(item.featured?{id:item.id,label,enabled:item.enabled,featured:true}:{id:item.id,label,enabled:item.enabled});
 }
 return out;
}
export function parseQuickCatalog(raw:unknown):QuickCatalog{
 if(typeof raw!=='string'||raw.length>6000)return DEFAULT_QUICK_ITEMS.map(i=>({...i}));
 try{return normalizeQuickCatalog(JSON.parse(raw))??DEFAULT_QUICK_ITEMS.map(i=>({...i}));}
 catch{return DEFAULT_QUICK_ITEMS.map(i=>({...i}));}
}
export function publicQuickItems(catalog:QuickCatalog):Pick<QuickItem,'id'|'label'|'featured'>[]{
 return catalog.filter(i=>i.enabled).map(({id,label,featured})=>featured?{id,label,featured:true}:{id,label});
}
/** BILL > WAITER > QUICK; estável por timestamp para a fila e exportações. */
export function quickPriority(type:string):number{return type==='BILL'?0:type==='WAITER'?1:type==='QUICK'?2:3;}
export function sortedOperationalRequests<T extends Record<string,unknown>>(rows:T[]):T[]{
 return [...rows].sort((a,b)=>quickPriority(String(a.type))-quickPriority(String(b.type))||String(a.created_at).localeCompare(String(b.created_at)));
}
