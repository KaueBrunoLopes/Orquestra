/** Catálogo de serviços leves — nenhuma venda, pedido de cozinha ou campo livre público. */
/** `featured`: também aparece como botão próprio na lista do NFC (ex.: "Pedir mais uma bebida", 06/12/2026). */
/** `options`: só para botão próprio; o cliente escolhe uma (ex.: Cerveja, Refrigerante), pedido do proprietário 06/12/2026. */
/** `suboptions` (06/12/2026, pedido do proprietário): subgrupos configuráveis dentro de cada opção, na mesma ordem
 * de `options` (ex.: Cerveja > Heineken, Brahma). Opção com subgrupo exige a escolha de um item; vira o chamado
 * `<item>.o<n>.s<m>` com o rótulo "Cerveja: Heineken" para a equipe. Lista vazia = opção sem subgrupo. */
/** Chamados inteligentes (E5, 06/12/2026): cada item vai para um setor, tem prazo em minutos e pode ser urgente.
 * Sem setor = Salão; sem prazo = 5 minutos. Garçom e conta ficam como estão (Salão e Caixa, 5 minutos). */
export const CALL_SECTORS=['SALAO','BAR','COZINHA','CAIXA'] as const;
export type CallSector=typeof CALL_SECTORS[number];
export const DEFAULT_CALL_SLA_MINUTES=5;
export type QuickItem={id:string;label:string;enabled:boolean;featured?:boolean;options?:string[];suboptions?:string[][];sector?:CallSector;slaMinutes?:number;urgent?:boolean};
export type QuickCatalog=QuickItem[];
export const QUICK_CATALOG_LIMIT=12;
export const QUICK_OPTION_LIMIT=10;
/** Quantidade por pedido nas opções do botão próprio (07/12/2026). */
export const QUICK_MAX_QUANTITY=10;
const QUICK_JSON_LIMIT=6000;
const cleanLabel=(v:string)=>v.trim().replace(/\s+/g,' ');
const labelKey=(v:string)=>v.normalize('NFC').toLocaleLowerCase('pt-BR');
function normalizeOptions(raw:unknown):string[]|null{
 if(raw===undefined)return [];
 if(!Array.isArray(raw)||raw.length>QUICK_OPTION_LIMIT)return null;
 const seen=new Set<string>(),out:string[]=[];
 for(const value of raw){
  if(typeof value!=='string')return null;
  const label=cleanLabel(value);
  if(label.length<2||label.length>30||/[\u0000-\u001f\u007f<>]/.test(label)||seen.has(labelKey(label)))return null;
  seen.add(labelKey(label));out.push(label);
 }
 return out;
}
export const DEFAULT_QUICK_ITEMS:QuickCatalog=[
 {id:'qi_water',label:'Água',enabled:false},
 {id:'qi_napkins',label:'Guardanapos',enabled:false},
 {id:'qi_cutlery',label:'Talheres',enabled:false},
 {id:'qi_ice',label:'Gelo',enabled:false},
 {id:'qi_drink',label:'Pedir mais uma bebida',enabled:false,options:['Repetir a mesma bebida','Refrigerante','Cerveja','Água','Suco']}
];

export function normalizeQuickCatalog(input:unknown):QuickCatalog|null{
 if(!Array.isArray(input)||input.length>QUICK_CATALOG_LIMIT)return null;
 const ids=new Set<string>(),labels=new Set<string>(),out:QuickCatalog=[];
 for(const raw of input){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
  const item=raw as Record<string,unknown>;
  if(typeof item.id!=='string'||!/^qi_[A-Za-z0-9_-]{3,64}$/.test(item.id)||typeof item.label!=='string'||typeof item.enabled!=='boolean'||item.featured!==undefined&&typeof item.featured!=='boolean')return null;
  const label=cleanLabel(item.label);
  if(label.length<2||label.length>42||/[\u0000-\u001f\u007f<>]/.test(label))return null;
  const normalizedLabel=labelKey(label),options=normalizeOptions(item.options);
  if(!options||ids.has(item.id)||labels.has(normalizedLabel))return null;
  let suboptions:string[][]=[];
  if(item.suboptions!==undefined){
   if(!Array.isArray(item.suboptions)||item.suboptions.length!==options.length)return null;
   for(const list of item.suboptions){const clean=normalizeOptions(list);if(!clean)return null;suboptions.push(clean);}
   if(suboptions.every(list=>!list.length))suboptions=[];
  }
  ids.add(item.id);labels.add(normalizedLabel);
  if(item.sector!==undefined&&!CALL_SECTORS.includes(item.sector as CallSector))return null;
  if(item.slaMinutes!==undefined&&!(Number.isInteger(item.slaMinutes)&&Number(item.slaMinutes)>=1&&Number(item.slaMinutes)<=60))return null;
  if(item.urgent!==undefined&&typeof item.urgent!=='boolean')return null;
  const next:QuickItem=item.featured?{id:item.id,label,enabled:item.enabled,featured:true}:{id:item.id,label,enabled:item.enabled};
  if(options.length)next.options=options;
  if(options.length&&suboptions.length)next.suboptions=suboptions;
  if(item.sector&&item.sector!=='SALAO')next.sector=item.sector as CallSector;
  if(item.slaMinutes!==undefined&&item.slaMinutes!==DEFAULT_CALL_SLA_MINUTES)next.slaMinutes=Number(item.slaMinutes);
  if(item.urgent)next.urgent=true;
  out.push(next);
 }
 return JSON.stringify(out).length<=QUICK_JSON_LIMIT?out:null;
}
export function parseQuickCatalog(raw:unknown):QuickCatalog{
 if(typeof raw!=='string'||raw.length>6000)return DEFAULT_QUICK_ITEMS.map(i=>({...i}));
 try{return normalizeQuickCatalog(JSON.parse(raw))??DEFAULT_QUICK_ITEMS.map(i=>({...i}));}
 catch{return DEFAULT_QUICK_ITEMS.map(i=>({...i}));}
}
export function publicQuickItems(catalog:QuickCatalog):Pick<QuickItem,'id'|'label'|'featured'|'options'|'suboptions'>[]{
 return catalog.filter(i=>i.enabled).map(({id,label,featured,options,suboptions})=>featured?(options?.length?{id,label,featured:true,options,...(suboptions?.length?{suboptions}:{})}:{id,label,featured:true}):{id,label});
}
/** Botão próprio com opções exige uma opção; a opção vira um chamado à parte (id `<item>.o<n>`), com o nome da opção para a equipe.
 * Se a opção tiver subgrupo, exige também o item (id `<item>.o<n>.s<m>`, rótulo "Opção: item"). */
export function quickRequestTarget(item:QuickItem,option:unknown,sub?:unknown):{itemId:string;label:string;option:string|null;optionIndex:number|null;sub:string|null}|null{
 const options=item.featured&&item.options?.length?item.options:null;
 if(!options)return option===undefined&&sub===undefined?{itemId:item.id,label:item.label,option:null,optionIndex:null,sub:null}:null;
 if(typeof option!=='string')return null;
 const index=options.findIndex(o=>labelKey(o)===labelKey(cleanLabel(option)));
 if(index<0)return null;
 const chosen=options[index],subs=item.suboptions?.[index]??[];
 const fit=(...labels:string[])=>labels.find(l=>l.length<=42)??labels[labels.length-1];
 if(!subs.length){
  if(sub!==undefined)return null;
  return {itemId:`${item.id}.o${index+1}`,label:fit(`${item.label}: ${chosen}`,chosen),option:chosen,optionIndex:index,sub:null};
 }
 if(typeof sub!=='string')return null;
 const subIndex=subs.findIndex(o=>labelKey(o)===labelKey(cleanLabel(sub)));
 if(subIndex<0)return null;
 const picked=subs[subIndex];
 return {itemId:`${item.id}.o${index+1}.s${subIndex+1}`,label:fit(`${chosen}: ${picked}`,picked),option:chosen,optionIndex:index,sub:picked};
}
/** Setor, prazo e urgência de um chamado pendente. Pedido rápido com opção (`<item>.o<n>` ou `<item>.o<n>.s<m>`) usa o item de origem;
 * item apagado do catálogo cai no padrão (Salão, 5 minutos). */
export function callRouting(catalog:QuickCatalog,type:string,itemId:unknown):{sector:CallSector;slaMinutes:number;urgent:boolean}{
 if(type==='BILL')return {sector:'CAIXA',slaMinutes:DEFAULT_CALL_SLA_MINUTES,urgent:false};
 if(type!=='QUICK'||typeof itemId!=='string')return {sector:'SALAO',slaMinutes:DEFAULT_CALL_SLA_MINUTES,urgent:false};
 const base=itemId.replace(/\.o\d+(\.s\d+)?$/,''),item=catalog.find(i=>i.id===base);
 return {sector:item?.sector??'SALAO',slaMinutes:item?.slaMinutes??DEFAULT_CALL_SLA_MINUTES,urgent:!!item?.urgent};
}
/** BILL > WAITER > QUICK; estável por timestamp para a fila e exportações. */
export function quickPriority(type:string):number{return type==='BILL'?0:type==='WAITER'?1:type==='QUICK'?2:3;}
export function sortedOperationalRequests<T extends Record<string,unknown>>(rows:T[]):T[]{
 return [...rows].sort((a,b)=>quickPriority(String(a.type))-quickPriority(String(b.type))||String(a.created_at).localeCompare(String(b.created_at)));
}
