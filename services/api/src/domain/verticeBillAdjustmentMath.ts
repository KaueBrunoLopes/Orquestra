export type BillDiscount='NONE'|'FIXED'|'PERCENT';
export type AdjustmentItem={id:string;seatNumber:number|null;baseCents:number};
const safe=(n:number)=>Number.isSafeInteger(n)&&n>=0&&n<=9000000000000;
export function roundBp(cents:number,bp:number){if(!safe(cents)||!Number.isInteger(bp)||bp<0||bp>10000)throw Error('ADJUSTMENT_INVALID');return Number((BigInt(cents)*BigInt(bp)+5000n)/10000n);}
function allocate(total:number,weights:{id:string;value:number}[]){
 const sum=weights.reduce((n,w)=>n+w.value,0);
 if(!safe(sum)||!safe(total)||total>sum)throw Error('ADJUSTMENT_INVALID');
 if(!sum)return weights.map(()=>0);
 const parts=weights.map((w,i)=>{const product=BigInt(total)*BigInt(w.value);return {i,id:w.id,cents:Number(product/BigInt(sum)),rem:product%BigInt(sum)};});
 let rest=total-parts.reduce((n,p)=>n+p.cents,0);
 for(const p of [...parts].sort((a,b)=>a.rem===b.rem?(a.id<b.id?-1:a.id>b.id?1:0):a.rem>b.rem?-1:1)){if(rest<=0)break;p.cents++;rest--;}
 return parts.map(p=>p.cents);
}
export function calculateBillAdjustment(items:AdjustmentItem[],discountType:BillDiscount,discountValue:number,feeBp:number){
 if(items.length>500||new Set(items.map(i=>i.id)).size!==items.length||items.some(i=>!safe(i.baseCents))||!safe(discountValue)||!['NONE','FIXED','PERCENT'].includes(discountType)||!Number.isInteger(feeBp)||feeBp<0||feeBp>10000||
 discountType==='NONE'&&discountValue!==0||discountType==='FIXED'&&discountValue===0||discountType==='PERCENT'&&(discountValue===0||discountValue>10000))throw Error('ADJUSTMENT_INVALID');
 const baseCents=items.reduce((n,i)=>n+i.baseCents,0);
 if(!safe(baseCents))throw Error('ADJUSTMENT_INVALID');
 const discountCents=discountType==='NONE'?0:discountType==='FIXED'?discountValue:roundBp(baseCents,discountValue);
 if(discountCents>baseCents)throw Error('ADJUSTMENT_INVALID');
 const discounts=allocate(discountCents,items.map(i=>({id:i.id,value:i.baseCents})));
 const feeCents=roundBp(baseCents-discountCents,feeBp);
 const fees=allocate(feeCents,items.map((i,n)=>({id:i.id,value:i.baseCents-discounts[n]})));
 return {baseCents,discountCents,feeCents,lines:items.map((i,n)=>({...i,discountCents:discounts[n],feeCents:fees[n]}))};
}
