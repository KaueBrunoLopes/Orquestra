/** P3: regras puras de uma rodada. Recebe contexto autenticado e snapshot de catálogo
 * do servidor. Não é uma autorização HTTP nem substitui validação transacional D1.
 * Não há fila offline, mutações remotas ou ativação de módulos neste arquivo.
 */
import {activeMenuOffer} from './verticeMenuOffers';
import {normalizeMenuSelections,priceMenuSelection,type MenuSelection} from './verticeMenuOptions';
import {isProductId,snapshotOrderItem,type MenuAvailability} from '../verticeCatalog';

export type OrderOrigin='WAITER'|'NFC';
export type OrderMode='WAITER'|'NFC'|'BOTH';
export type OrderItemState='AWAITING_APPROVAL'|'RECEIVED';
type RequestedItem={productId:string;productRevision:number;quantity:number;seatNumber:number|null;note:string;selections?:MenuSelection[];offerRef?:string};
export type RoundInput={idempotencyKey:string;expectedVersion:number;items:RequestedItem[]};
type CatalogProduct={id:string;restaurantId:string;name:string;price_cents:number;availability:MenuAvailability;revision:number;categoryVisible:boolean;stationId:string|null;optionGroupsJson?:string;offerJson?:string};
type RoundContext={
 restaurantId:string;origin:OrderOrigin;mode:OrderMode;ordersEnabled:boolean;authorized:boolean;
 occupancyActive:boolean;seatCount:number;currentVersion:number;nfcNeedsApproval:boolean;
 catalog:ReadonlyMap<string,CatalogProduct>;at?:string;
};
export type RoundFailure='ORDERS_UNAVAILABLE'|'ORDER_NOT_AUTHORIZED'|'ORDER_ORIGIN_DISABLED'|'OCCUPANCY_CLOSED'|'ROUND_INVALID'|'CHECK_VERSION_CONFLICT'|'PRODUCT_UNAVAILABLE'|'PRODUCT_CHANGED'|'SEAT_INVALID'|'OPTION_SELECTION_INVALID';
const safeText=(v:string)=>!/[\u0000-\u001f\u007f<>]/.test(v);
const fail=(error:RoundFailure)=>({ok:false as const,error});
function record(v:unknown):v is Record<string,unknown>{return v!==null&&typeof v==='object'&&!Array.isArray(v);}
export function normalizeRound(raw:unknown):RoundInput|null{
 if(!record(raw)||Object.keys(raw).some(k=>!['idempotencyKey','expectedVersion','items','occupancyRef'].includes(k))||typeof raw.idempotencyKey!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(raw.idempotencyKey)||
    !Number.isSafeInteger(raw.expectedVersion)||Number(raw.expectedVersion)<0||
    !Array.isArray(raw.items)||raw.items.length<1||raw.items.length>50)return null;
 const items:RequestedItem[]=[];
 for(const i of raw.items){
  if(!record(i)||!isProductId(i.productId)||!Number.isSafeInteger(i.productRevision)||Number(i.productRevision)<1||
     !Number.isSafeInteger(i.quantity)||Number(i.quantity)<1||Number(i.quantity)>99||
     !(i.seatNumber===null||Number.isSafeInteger(i.seatNumber)&&Number(i.seatNumber)>=1&&Number(i.seatNumber)<=60)||
     typeof i.note!=='string'||i.note.length>160||!safeText(i.note))return null;
  // Não aceitar valores financeiros, status, tenant ou estação fornecidos pelo cliente.
  if(Object.keys(i).some(k=>!['productId','productRevision','quantity','seatNumber','note','selections','offerRef'].includes(k)))return null;
  const selections=i.selections===undefined?[]:normalizeMenuSelections(i.selections);
  if(!selections||i.offerRef!==undefined&&(typeof i.offerRef!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(i.offerRef)))return null;
  items.push({productId:i.productId,productRevision:Number(i.productRevision),quantity:Number(i.quantity),
   seatNumber:i.seatNumber===null?null:Number(i.seatNumber),note:i.note.trim(),...(selections.length?{selections}:{}),...(typeof i.offerRef==='string'?{offerRef:i.offerRef}:{})});
 }
 return {idempotencyKey:raw.idempotencyKey,expectedVersion:Number(raw.expectedVersion),items};
}
/** Payload canônico para vínculo da chave idempotente ao comando.
 * A API futura deverá persistir a chave + digest por tenant e verificar a resposta
 * existente ANTES de validar a versão atual, dentro da mesma operação atômica.
 */
export function roundFingerprint(origin:OrderOrigin,tableSessionId:string,input:RoundInput):string{
 return JSON.stringify([origin,tableSessionId,input.expectedVersion,input.items.map(i=>[i.productId,i.productRevision,i.quantity,i.seatNumber,i.note,...(i.selections?.length?[i.selections]:[]),...(i.offerRef?[{offerRef:i.offerRef}]:[])])]);
}
export function prepareOrderRound(raw:unknown,ctx:RoundContext){
 if(!ctx.ordersEnabled)return fail('ORDERS_UNAVAILABLE');
 if(!ctx.authorized)return fail('ORDER_NOT_AUTHORIZED');
 if(ctx.mode!=='BOTH'&&ctx.mode!==ctx.origin)return fail('ORDER_ORIGIN_DISABLED');
 if(!ctx.occupancyActive)return fail('OCCUPANCY_CLOSED');
 const input=normalizeRound(raw);
 if(!input)return fail('ROUND_INVALID');
 if(input.expectedVersion!==ctx.currentVersion)return fail('CHECK_VERSION_CONFLICT');
 if(!Number.isSafeInteger(ctx.seatCount)||ctx.seatCount<1||ctx.seatCount>60)return fail('SEAT_INVALID');
 const items=[];
 const state:OrderItemState=ctx.origin==='NFC'&&ctx.nfcNeedsApproval?'AWAITING_APPROVAL':'RECEIVED';
 for(const i of input.items){
  if((ctx.origin==='NFC'&&i.seatNumber!==null)||(i.seatNumber!==null&&i.seatNumber>ctx.seatCount))return fail('SEAT_INVALID');
  const p=ctx.catalog.get(i.productId);
  if(!p||p.id!==i.productId||p.restaurantId!==ctx.restaurantId||!p.categoryVisible||p.availability!=='AVAILABLE')return fail('PRODUCT_UNAVAILABLE');
  if(p.revision!==i.productRevision)return fail('PRODUCT_CHANGED');
  const frozen=snapshotOrderItem(p,i.quantity);
  if(!frozen)return fail('PRODUCT_UNAVAILABLE');
  const optionGroupsJson=p.optionGroupsJson??'[]';
  let groups:unknown;try{groups=JSON.parse(optionGroupsJson);}catch{return fail('PRODUCT_CHANGED');}
  const offerJson=p.offerJson??'null';
  let offer;try{offer=activeMenuOffer(offerJson,p.price_cents,ctx.at??'');}catch{return fail('PRODUCT_CHANGED');}
  if((offer?.id??undefined)!==i.offerRef)return fail('PRODUCT_CHANGED');
  const effective=offer?.priceCents??p.price_cents;
  const priced=priceMenuSelection(effective,i.quantity,groups,i.selections??[]);
  if(!priced.ok)return fail('OPTION_SELECTION_INVALID');
  items.push(Object.freeze({...frozen,unitPriceCents:priced.unitPriceCents,totalCents:priced.totalCents,baseUnitPriceCents:effective,regularUnitPriceCents:p.price_cents,offerRef:offer?.id??null,offerJson,optionGroupsJson,optionSnapshot:optionGroupsJson==='[]'?null:priced.selections,productRevision:p.revision,stationId:p.stationId,
   origin:ctx.origin,seatNumber:i.seatNumber,allocation:i.seatNumber===null?'SHARED' as const:'SEAT' as const,
   note:i.note,state}));
 }
 return {ok:true as const,input,items:Object.freeze(items),totalCents:items.reduce((sum,i)=>sum+i.totalCents,0),state};
}
