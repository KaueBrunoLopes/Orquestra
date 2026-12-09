/** MENU-P4A: regras puras de seleção e preço por unidade.
 * Proposta técnica isolada: não é chamada pelo HTTP, catálogo ou motor financeiro.
 * Somente configurações do servidor podem ser usadas; autorização e guardas
 * transacionais serão obrigatórios antes de integrar qualquer cobrança.
 */
export type MenuOption={id:string;name:string;extraCents:number;available:boolean};
export type MenuOptionGroup={id:string;name:string;min:number;max:number;options:MenuOption[]};
export type MenuSelection={groupId:string;optionIds:string[]};
const idOk=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{16,80}$/.test(v);
const textOk=(v:unknown):v is string=>typeof v==='string'&&v.trim()===v&&v.length>=2&&v.length<=120&&!/[\u0000-\u001f\u007f<>]/.test(v);
const integer=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const record=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:Record<string,unknown>,keys:string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(v,k));
const MAX_UNIT=100000000,MAX_GROUPS=12,MAX_OPTIONS=30;
const fail=(error:'INVALID_CONFIGURATION'|'INVALID_SELECTION'|'OPTION_UNAVAILABLE'|'SELECTION_LIMIT'|'PRICE_LIMIT')=>({ok:false as const,error});
/** Grupo min=max=1 representa escolha única; zero permite grupo opcional.
 * Identificadores únicos por produto; opções sem repetição nesta primeira proposta.
 */
export function normalizeMenuOptionGroups(raw:unknown):MenuOptionGroup[]|null{
 if(!Array.isArray(raw)||raw.length>MAX_GROUPS)return null;
 const groups:MenuOptionGroup[]=[],groupIds=new Set<string>(),optionIds=new Set<string>();
 for(const g of raw){
  if(!record(g)||!exact(g,['id','name','min','max','options'])||!idOk(g.id)||groupIds.has(g.id)||!textOk(g.name)||!Array.isArray(g.options)||g.options.length<1||g.options.length>MAX_OPTIONS||!integer(g.min,0,g.options.length)||!integer(g.max,1,g.options.length)||g.min>g.max)return null;
  groupIds.add(g.id);const options:MenuOption[]=[];
  for(const o of g.options){
   if(!record(o)||!exact(o,['id','name','extraCents','available'])||!idOk(o.id)||optionIds.has(o.id)||!textOk(o.name)||!integer(o.extraCents,0,MAX_UNIT)||typeof o.available!=='boolean')return null;
   optionIds.add(o.id);options.push({id:o.id,name:o.name,extraCents:o.extraCents,available:o.available});
  }
  groups.push({id:g.id,name:g.name,min:g.min,max:g.max,options});
 }
 return groups;
}
export function normalizeMenuSelections(raw:unknown):MenuSelection[]|null{
 if(!Array.isArray(raw)||raw.length>MAX_GROUPS)return null;
 const selections:MenuSelection[]=[],seen=new Set<string>();
 for(const s of raw){
  if(!record(s)||!exact(s,['groupId','optionIds'])||!idOk(s.groupId)||seen.has(s.groupId)||!Array.isArray(s.optionIds)||s.optionIds.length<1||s.optionIds.length>MAX_OPTIONS)return null;
  const ids:string[]=[];const unique=new Set<string>();
  for(const id of s.optionIds){if(!idOk(id)||unique.has(id))return null;unique.add(id);ids.push(id);}
  seen.add(s.groupId);selections.push({groupId:s.groupId,optionIds:ids.sort()});
 }
 return selections.sort((a,b)=>a.groupId<b.groupId?-1:a.groupId>b.groupId?1:0);
}
/** Seleção vale por unidade da linha. Preço é derivado exclusivamente do catálogo
 * fornecido pelo servidor, em centavos, com snapshot independente e congelado.
 */
export function priceMenuSelection(baseCents:unknown,quantity:unknown,config:unknown,raw:unknown){
 const groups=normalizeMenuOptionGroups(config);
 if(!groups||!integer(baseCents,0,MAX_UNIT))return fail('INVALID_CONFIGURATION');
 const selections=normalizeMenuSelections(raw);
 if(!selections||!integer(quantity,1,99))return fail('INVALID_SELECTION');
 const byGroup=new Map(groups.map(g=>[g.id,g]));
 if(selections.some(s=>!byGroup.has(s.groupId)))return fail('INVALID_SELECTION');
 const selected=new Map(selections.map(s=>[s.groupId,s.optionIds]));
 const frozen:Array<Readonly<{groupId:string;groupName:string;optionId:string;optionName:string;extraCents:number}>>=[];
 let extra=0;
 for(const g of groups){
  const ids=selected.get(g.id)??[];
  if(ids.length<g.min||ids.length>g.max)return fail('SELECTION_LIMIT');
  const byId=new Map(g.options.map(o=>[o.id,o]));
  for(const id of ids){
   const o=byId.get(id);
   if(!o)return fail('INVALID_SELECTION');
   if(!o.available)return fail('OPTION_UNAVAILABLE');
   extra+=o.extraCents;
   if(!integer(baseCents+extra,0,MAX_UNIT))return fail('PRICE_LIMIT');
   frozen.push(Object.freeze({groupId:g.id,groupName:g.name,optionId:o.id,optionName:o.name,extraCents:o.extraCents}));
  }
 }
 return Object.freeze({ok:true as const,baseCents,extraCents:extra,unitPriceCents:baseCents+extra,quantity,totalCents:(baseCents+extra)*quantity,selections:Object.freeze(frozen)});
}
