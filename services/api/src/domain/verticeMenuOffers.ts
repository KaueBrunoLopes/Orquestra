export type MenuOffer={id:string;priceCents:number;startsAt:string;endsAt:string};
const iso=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
export function normalizeMenuOffer(raw:unknown,regular:number):Omit<MenuOffer,'id'>|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const x=raw as Record<string,unknown>;
 if(Object.keys(x).length!==3||!Number.isSafeInteger(x.priceCents)||Number(x.priceCents)<0||Number(x.priceCents)>=regular||!iso(x.startsAt)||!iso(x.endsAt)||x.endsAt<=x.startsAt)return null;
 return {priceCents:Number(x.priceCents),startsAt:x.startsAt,endsAt:x.endsAt};
}
export function activeMenuOffer(json:string,regular:number,at:string):MenuOffer|null{
 const raw=JSON.parse(json);if(raw===null)return null;
 const {id,...rest}=raw;
 if(typeof id!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(id))throw Error('INVALID_MENU_OFFER');
 const x=normalizeMenuOffer(rest,regular);if(!x)throw Error('INVALID_MENU_OFFER');
 return x.startsAt<=at&&at<x.endsAt?{id,...x}:null;
}
export function publicMenuPricing(regular:number,json:string,at:string){
 const offer=activeMenuOffer(json,regular,at);
 return offer?{priceCents:offer.priceCents,regularPriceCents:regular,offerRef:offer.id,offerEndsAt:offer.endsAt}:{priceCents:regular};
}
