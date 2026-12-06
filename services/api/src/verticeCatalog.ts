/** Vértice P0/P1 — regras puras de catálogo e capacidades (sem efeitos colaterais). */
export const VERTICE_MODULES=[
 'menu','orders','staff','kds','billing','manualPrint','loyalty'
] as const;
export type VerticeModule=typeof VERTICE_MODULES[number];
export type ModuleFlags=Record<VerticeModule,boolean>;
export const DISABLED_MODULES:Readonly<ModuleFlags>=Object.freeze({
 menu:false,orders:false,staff:false,kds:false,billing:false,manualPrint:false,loyalty:false
});
export type ModuleDatabaseRow={
 menu_enabled:number;orders_enabled:number;staff_enabled:number;
 kds_enabled:number;billing_enabled:number;manual_print_enabled:number;
 /** 0031: Clube de Benefícios; ausente nas consultas antigas = desligado. */
 loyalty_enabled?:number
};
/** Sem registro de entitlement significa TODOS módulos desligados (fail-closed). */
export function readVerticeModules(row:ModuleDatabaseRow|null|undefined):ModuleFlags{
 if(!row)return {...DISABLED_MODULES};
 const flags:ModuleFlags={
  menu:row.menu_enabled===1,
  orders:row.orders_enabled===1,
  staff:row.staff_enabled===1,
  kds:row.kds_enabled===1,
  billing:row.billing_enabled===1,
  manualPrint:row.manual_print_enabled===1,
  // Clube exige Equipe individual (lançamentos com PIN, decisão de 06/12/2026).
  loyalty:row.loyalty_enabled===1&&row.staff_enabled===1
 };
 // Um estado incompleto/migrado nunca deve ativar o produto parcialmente.
 if(flags.orders&&!flags.menu||flags.kds&&!flags.orders||
    flags.billing&&!flags.orders||flags.manualPrint&&!flags.kds)
  return {...DISABLED_MODULES,loyalty:flags.loyalty};
 return flags;
}
export function enabledModule(flags:Readonly<ModuleFlags>,key:VerticeModule):boolean{
 return flags[key]===true;
}

export type MenuAvailability='AVAILABLE'|'SOLD_OUT'|'ARCHIVED';
export type CategoryInput={
 name:string;position:number;visible:boolean
};
export type ProductInput={
 categoryId:string;name:string;description:string;priceCents:number;
 photoUrl:string|null;availability:MenuAvailability;position:number
};
const categoryId=/^vmc_[a-f0-9-]{16,64}$/;
const productId=/^vmp_[a-f0-9-]{16,64}$/;
export function isCategoryId(value:unknown):value is string{
 return typeof value==='string'&&categoryId.test(value);
}
export function isProductId(value:unknown):value is string{
 return typeof value==='string'&&productId.test(value);
}
const clean=(s:string)=>s.trim().replace(/\s+/g,' ');
const badText=(s:string)=>/[\u0000-\u001f\u007f<>]/.test(s);
const positionOk=(n:unknown):n is number=>Number.isSafeInteger(n)&&Number(n)>=0&&Number(n)<=9999;

export function normalizeCategory(raw:unknown):CategoryInput|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const r=raw as Record<string,unknown>;
 if(typeof r.name!=='string'||typeof r.visible!=='boolean'||!positionOk(r.position))return null;
 const name=clean(r.name);
 if(name.length<2||name.length>80||badText(name))return null;
 return {name,position:r.position as number,visible:r.visible};
}

export function normalizedPhotoUrl(raw:unknown):string|null|undefined{
 if(raw===null)return null;
 if(typeof raw!=='string'||raw.length>2048||raw.trim()!==raw)return undefined;
 try{
  const url=new URL(raw);
  if(url.protocol!=='https:'||!url.hostname||url.username||url.password||
     url.port&&url.port!=='443'||url.hash||url.hostname==='localhost'||
     url.hostname.endsWith('.local')||url.hostname.endsWith('.internal')||
     /^\d+\.\d+\.\d+\.\d+$/.test(url.hostname))return undefined;
  return url.toString();
 }catch{return undefined;}
}
export function normalizeProduct(raw:unknown):ProductInput|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const r=raw as Record<string,unknown>;
 if(!isCategoryId(r.categoryId)||typeof r.name!=='string'||
    typeof r.description!=='string'||!positionOk(r.position)||
    !Number.isSafeInteger(r.priceCents)||Number(r.priceCents)<0||
    Number(r.priceCents)>100000000||
    !['AVAILABLE','SOLD_OUT','ARCHIVED'].includes(String(r.availability)))return null;
 const name=clean(r.name),description=r.description.trim();
 const photoUrl=normalizedPhotoUrl(r.photoUrl);
 if(name.length<2||name.length>120||badText(name)||
    description.length>800||badText(description)||photoUrl===undefined)return null;
 return {categoryId:r.categoryId,name,description,
  priceCents:r.priceCents as number,photoUrl,
  availability:r.availability as MenuAvailability,position:r.position as number};
}

/** Preço e nome persistidos no instante da confirmação; atualizações no menu não retroagem. */
export function snapshotOrderItem(product:{id:string;name:string;price_cents:number;availability:MenuAvailability},
 quantity:number):Readonly<{productId:string;name:string;unitPriceCents:number;quantity:number;totalCents:number}>|null{
 if(!isProductId(product.id)||product.availability!=='AVAILABLE'||
    !Number.isSafeInteger(quantity)||quantity<1||quantity>99||
    !Number.isSafeInteger(product.price_cents)||product.price_cents<0||product.price_cents>100000000)return null;
 const totalCents=product.price_cents*quantity;
 if(!Number.isSafeInteger(totalCents))return null;
 return Object.freeze({productId:product.id,name:product.name,
  unitPriceCents:product.price_cents,quantity,totalCents});
}
/** Rateio aprovado: N informado pelo caixa, jamais inferido de cadeiras/NFC. */
export function splitCollectiveCents(totalCents:number,participants:number):number[]|null{
 if(!Number.isSafeInteger(totalCents)||totalCents<0||totalCents>1000000000||
    !Number.isSafeInteger(participants)||participants<1||participants>200)return null;
 const base=Math.floor(totalCents/participants),rest=totalCents%participants;
 return Array.from({length:participants},(_,i)=>base+(i<rest?1:0));
}
export function mayAdjustMoney(role:string):boolean{
 return role==='CASHIER'||role==='MANAGER';
}
