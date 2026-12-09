import type {Database,Prepared} from '../platform';
import type {StaffPrincipal} from '../verticeStaffRoutes';
import {staffWriteGuard} from '../auth/staffWriteGuard';
import {digest,randomId} from '../crypto';
import {pdvPreferences} from './verticePdvPreferences';
import {calculateBillAdjustment,type BillDiscount,type AdjustmentItem} from './verticeBillAdjustmentMath';
type EventFactory=(db:Database,rid:string,type:string,payload:unknown,at:string,predicate:string,params:unknown[])=>Prepared[];
const fail=(error:string)=>({ok:false as const,error});
const validKey=(x:unknown)=>typeof x==='string'&&/^[A-Za-z0-9_-]{16,80}$/.test(x);
const clean=(x:unknown)=>typeof x==='string'&&x.trim().length>=2&&x.trim().length<=160&&!/[\u0000-\u001f\u007f<>]/.test(x)?x.trim():null;
type PriorLine={id:string;discountCents:number;feeCents:number};
type Snapshot={id:string;revision:number;discountType:BillDiscount;discountValue:number;feeBp:number;discountCents:number;feeCents:number;previousBaseCents:number;stale:number;paidCents:number;writeOffCents:number;itemsJson:string;previousJson:string;seatPaidJson:string;paymentsJson:string};
async function snapshot(db:Database,rid:string,checkId:string){
 return db.prepare(`SELECT c.id,c.revision,COALESCE(a.discount_type,'NONE') AS discountType,COALESCE(a.discount_value,0) AS discountValue,
 COALESCE(a.fee_bp,0) AS feeBp,COALESCE(a.discount_cents,0) AS discountCents,COALESCE(a.fee_cents,0) AS feeCents,COALESCE(a.base_cents,0) AS previousBaseCents,
 EXISTS(SELECT 1 FROM vertice_bill_adjustment_stale z WHERE z.restaurant_id=c.restaurant_id AND z.check_id=c.id) AS stale,
 COALESCE((SELECT SUM(CASE WHEN kind='PAYMENT' THEN amount_cents WHEN kind='PAYMENT_REVERSAL' THEN -amount_cents ELSE 0 END) FROM vertice_financial_entries e WHERE e.restaurant_id=c.restaurant_id AND e.check_id=c.id),0) AS paidCents,
 COALESCE((SELECT SUM(amount_cents) FROM vertice_financial_entries e WHERE e.restaurant_id=c.restaurant_id AND e.check_id=c.id AND e.kind='WRITE_OFF'),0) AS writeOffCents,
 (SELECT json_group_array(json_object('id',item_id,'seatNumber',seat_number,'baseCents',base_cents,'state',state)) FROM
 (SELECT * FROM vertice_bill_item_base b WHERE b.restaurant_id=c.restaurant_id AND b.check_id=c.id ORDER BY b.item_id LIMIT 501)) AS itemsJson,
 (SELECT json_group_array(json_object('id',item_id,'discountCents',discount_cents,'feeCents',fee_cents)) FROM vertice_bill_adjustment_lines l WHERE l.restaurant_id=c.restaurant_id AND l.adjustment_id=a.id) AS previousJson,
 (SELECT json_group_array(json_object('seatNumber',seat_number,'paidCents',paid)) FROM
 (SELECT e.seat_number,SUM(-e.signed_cents) AS paid FROM vertice_financial_effects e WHERE e.restaurant_id=c.restaurant_id AND e.check_id=c.id AND e.kind IN('PAYMENT','PAYMENT_REVERSAL') AND e.seat_number IS NOT NULL GROUP BY e.seat_number)) AS seatPaidJson,
 (SELECT json_group_array(json_object('id',id,'seatNumber',seat_number,'method',payment_method,'remainingCents',remaining,'occurredAt',occurred_at)) FROM
 (SELECT e.id,e.seat_number,e.payment_method,e.occurred_at,e.amount_cents-COALESCE((SELECT SUM(r.amount_cents) FROM vertice_financial_entries r WHERE r.restaurant_id=e.restaurant_id AND r.related_entry_id=e.id AND r.kind='PAYMENT_REVERSAL'),0) AS remaining FROM vertice_financial_entries e WHERE e.restaurant_id=c.restaurant_id AND e.check_id=c.id AND e.kind='PAYMENT' ORDER BY e.occurred_at DESC,e.id LIMIT 501)) AS paymentsJson
 FROM vertice_checks c JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id
 JOIN vertice_restaurant_modules v ON v.restaurant_id=c.restaurant_id
 LEFT JOIN vertice_bill_adjustment_latest a ON a.restaurant_id=c.restaurant_id AND a.check_id=c.id
 WHERE c.restaurant_id=? AND c.id=? AND c.closed_at IS NULL AND s.closed_at IS NULL AND v.orders_enabled=1`).bind(rid,checkId).first<Snapshot>();
}
export async function billAdjustmentState(db:Database,rid:string,checkId:string,includeReversals=false){
 const row=await snapshot(db,rid,checkId);if(!row)return null;
 const items=JSON.parse(row.itemsJson) as (AdjustmentItem&{state:string})[];
 if(items.length>500)return {tooLarge:true as const};
 const payments=includeReversals?JSON.parse(row.paymentsJson) as {id:string;seatNumber:number|null;method:string;remainingCents:number;occurredAt:string}[]:[];
 return {tooLarge:false as const,paidCents:row.paidCents,writeOffCents:row.writeOffCents,items:items.map(({id,seatNumber,baseCents})=>({id,seatNumber,baseCents})),seatPaid:JSON.parse(row.seatPaidJson) as {seatNumber:number;paidCents:number}[],reversiblePayments:payments.slice(0,500).filter(p=>p.remainingCents>0),paymentsTruncated:payments.length>500,revision:row.revision,discountType:row.discountType,discountValue:row.discountValue,feeBp:row.feeBp,discountCents:row.discountCents,feeCents:row.feeCents,previousBaseCents:row.previousBaseCents,baseCents:items.reduce((n,i)=>n+i.baseCents,0),stale:!!row.stale,awaiting:items.some(i=>i.state==='AWAITING_APPROVAL'),defaultFeeBp:(await pdvPreferences(db,rid)).serviceFeeBp};
}
export async function setBillAdjustment(db:Database,p:StaffPrincipal,checkId:string,raw:unknown,at:string,newEvent:EventFactory){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return fail('ADJUSTMENT_INVALID');
 const x=raw as Record<string,unknown>,reason=clean(x.reason),type=x.discountType as BillDiscount;
 if(Object.keys(x).some(k=>!['expectedRevision','discountType','discountValue','feeBp','reason','idempotencyKey'].includes(k))||!reason||!validKey(x.idempotencyKey)||!Number.isSafeInteger(x.expectedRevision)||Number(x.expectedRevision)<0||!Number.isSafeInteger(x.discountValue)||!Number.isSafeInteger(x.feeBp)||!['NONE','FIXED','PERCENT'].includes(type))return fail('ADJUSTMENT_INVALID');
 const rev=Number(x.expectedRevision),value=Number(x.discountValue),fee=Number(x.feeBp),rid=p.restaurantId,key=String(x.idempotencyKey);
 const fp=await digest(JSON.stringify([checkId,rev,type,value,fee,reason]));
 const replay=async()=>{const old=await db.prepare('SELECT id,actor_staff_id,fingerprint,result_revision FROM vertice_bill_adjustments WHERE restaurant_id=? AND idempotency_key=?').bind(rid,key).first<any>();return old?old.actor_staff_id===p.staffId&&old.fingerprint===fp?{ok:true as const,reused:true,revision:old.result_revision}:fail('IDEMPOTENCY_CONFLICT'):null;};
 const existing=await replay();if(existing)return existing;
 const row=await snapshot(db,rid,checkId);
 if(!row||row.revision!==rev)return fail('FINANCE_CONFLICT');
 const items=JSON.parse(row.itemsJson) as (AdjustmentItem&{state:string})[];
 if(items.length>500||items.some(i=>i.state==='AWAITING_APPROVAL')&&(type!=='NONE'||fee>0))return fail('ADJUSTMENT_PENDING');
 let calc:ReturnType<typeof calculateBillAdjustment>;
 try{calc=calculateBillAdjustment(items.map(({id,seatNumber,baseCents})=>({id,seatNumber,baseCents})),type,value,fee);}catch{return fail('ADJUSTMENT_INVALID');}
 if(calc.baseCents-calc.discountCents+calc.feeCents-row.paidCents-row.writeOffCents<0)return fail('ADJUSTMENT_PAID');
 const seatPaid=JSON.parse(row.seatPaidJson) as {seatNumber:number;paidCents:number}[];
 for(const s of seatPaid)if(calc.lines.filter(i=>i.seatNumber===s.seatNumber).reduce((n,i)=>n+i.baseCents-i.discountCents+i.feeCents,0)<s.paidCents)return fail('ADJUSTMENT_PAID');
 const previous=new Map((JSON.parse(row.previousJson) as PriorLine[]).map(i=>[i.id,i]));
 if([...previous.values()].some(i=>(i.discountCents||i.feeCents)&&!calc.lines.some(l=>l.id===i.id)))return fail('FINANCE_CONFLICT');
 const lines=calc.lines.map(i=>({...i,discountDelta:i.discountCents-(previous.get(i.id)?.discountCents??0),feeDelta:i.feeCents-(previous.get(i.id)?.feeCents??0)}));
 const payload=JSON.stringify(lines);if(new TextEncoder().encode(payload).length>100000)return fail('ADJUSTMENT_INVALID');
 const id=randomId('vad_'),guard=staffWriteGuard(p,'APPLY_DISCOUNT',at),proof='EXISTS(SELECT 1 FROM vertice_bill_adjustments WHERE restaurant_id=? AND id=?)';
 const result=await db.batch([
 db.prepare(`INSERT INTO vertice_bill_adjustments(id,restaurant_id,check_id,actor_staff_id,discount_type,discount_value,fee_bp,base_cents,discount_cents,fee_cents,item_count,reason,idempotency_key,fingerprint,result_revision,occurred_at)
 SELECT ?,c.restaurant_id,c.id,?,?,?,?,?,?,?,?,?,?,?,?,? FROM vertice_checks c JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id
 JOIN vertice_restaurant_modules v ON v.restaurant_id=c.restaurant_id
 WHERE c.restaurant_id=? AND c.id=? AND c.revision=? AND c.closed_at IS NULL AND s.closed_at IS NULL AND v.orders_enabled=1 AND ${guard.sql}
 AND NOT EXISTS(SELECT 1 FROM vertice_bill_adjustments WHERE restaurant_id=c.restaurant_id AND idempotency_key=?)
 AND NOT EXISTS(SELECT 1 FROM vertice_bill_item_base b WHERE b.restaurant_id=c.restaurant_id AND b.check_id=c.id AND NOT EXISTS(
 SELECT 1 FROM json_each(?) l WHERE json_extract(l.value,'$.id')=b.item_id AND json_extract(l.value,'$.baseCents')=b.base_cents AND json_extract(l.value,'$.seatNumber') IS b.seat_number))
 AND (SELECT count(*) FROM vertice_bill_item_base b WHERE b.restaurant_id=c.restaurant_id AND b.check_id=c.id)=?
 AND (?=0 OR NOT EXISTS(SELECT 1 FROM vertice_bill_item_base b WHERE b.restaurant_id=c.restaurant_id AND b.check_id=c.id AND b.state='AWAITING_APPROVAL'))`).bind(id,p.staffId,type,value,fee,calc.baseCents,calc.discountCents,calc.feeCents,lines.length,reason,key,fp,rev+1,at,rid,checkId,rev,...guard.args,key,payload,lines.length,type!=='NONE'||fee>0?1:0),
 db.prepare(`INSERT INTO vertice_bill_adjustment_lines(restaurant_id,adjustment_id,item_id,seat_number,base_cents,discount_cents,fee_cents,discount_delta,fee_delta)
 SELECT ?,?,json_extract(l.value,'$.id'),json_extract(l.value,'$.seatNumber'),json_extract(l.value,'$.baseCents'),json_extract(l.value,'$.discountCents'),json_extract(l.value,'$.feeCents'),json_extract(l.value,'$.discountDelta'),json_extract(l.value,'$.feeDelta') FROM json_each(?) l WHERE ${proof}`).bind(rid,id,payload,rid,id),
 db.prepare(`UPDATE vertice_checks SET revision=revision+1 WHERE restaurant_id=? AND id=? AND ${proof}`).bind(rid,checkId,rid,id),
 ...newEvent(db,rid,'sync.required',{reason:'VERTICE_BILL_ADJUSTMENT'},at,proof,[rid,id])
 ]);
 if(Number(result[0]?.meta?.changes??0)!==1)return (await replay())??fail('FINANCE_CONFLICT');
 return {ok:true as const,reused:false,revision:rev+1};
}
