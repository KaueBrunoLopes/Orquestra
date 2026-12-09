import type {Database,Prepared} from '../platform';
import type {StaffPrincipal} from '../verticeStaffRoutes';
import type {Permission} from '../verticeStaffSeats';
import {staffWriteGuard} from '../auth/staffWriteGuard';
import {digest,randomId} from '../crypto';
type EventFactory=(db:Database,rid:string,type:string,payload:unknown,at:string,predicate:string,params:unknown[])=>Prepared[];
export const FINANCIAL_KINDS=['ITEM_DISCOUNT','CANCEL_ADJUSTMENT','PAYMENT','PAYMENT_REVERSAL','WRITE_OFF'] as const;
type Kind=typeof FINANCIAL_KINDS[number];
export function permissionFor(kind:Kind):Permission{return kind==='PAYMENT'?'REGISTER_PAYMENT':kind==='ITEM_DISCOUNT'?'APPLY_DISCOUNT':'APPLY_REFUND';}
const fail=(error:string)=>({ok:false as const,error});
const clean=(v:unknown,max:number)=>typeof v==='string'&&v.trim().length<=max&&!/[\u0000-\u001f\u007f<>]/.test(v)?v.trim():null;
const validKey=(v:unknown)=>typeof v==='string'&&/^[A-Za-z0-9_-]{16,80}$/.test(v);
const validRev=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>=0;
const validId=(v:unknown,p:string)=>typeof v==='string'&&v.startsWith(p)&&/^[A-Za-z0-9_-]{1,100}$/.test(v);
export function splitCollective(cents:number,n:number):number[]{
 if(!Number.isSafeInteger(cents)||cents<0||!Number.isSafeInteger(n)||n<1||n>1000)throw Error('INVALID_SPLIT');
 const each=Math.floor(cents/n),extra=cents%n;return Array.from({length:n},(_,i)=>each+(i<extra?1:0));
}
export async function billSnapshot(db:Database,rid:string,checkId:string){
 const check=await db.prepare(`SELECT c.id,c.revision,c.opened_at AS openedAt,c.closed_at AS closedAt,s.id AS occupancyId,CASE WHEN t.service_kind='COUNTER' THEN s.table_label_snapshot ELSE t.label END AS tableLabel,t.service_kind AS serviceKind,
 EXISTS(SELECT 1 FROM vertice_bill_adjustment_stale a WHERE a.restaurant_id=c.restaurant_id AND a.check_id=c.id) AS adjustmentStale
 FROM vertice_checks c JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id
 JOIN tables t ON t.restaurant_id=s.restaurant_id AND t.id=s.table_id WHERE c.restaurant_id=? AND c.id=?`).bind(rid,checkId).first<any>();
 if(!check)return null;
 const totals=await db.prepare(`SELECT COALESCE(SUM(CASE WHEN kind='ITEM_DEBIT' THEN amount_cents ELSE 0 END),0) AS grossCents,
 COALESCE(SUM(CASE WHEN kind IN ('ITEM_DISCOUNT','CANCEL_ADJUSTMENT','WRITE_OFF','GENERAL_DISCOUNT','GENERAL_DISCOUNT_REVERSAL') THEN -signed_cents ELSE 0 END),0) AS adjustmentsCents,
 COALESCE(SUM(CASE WHEN kind IN ('SERVICE_FEE','SERVICE_FEE_REVERSAL') THEN signed_cents ELSE 0 END),0) AS serviceFeeCents,
 COALESCE(SUM(CASE WHEN kind IN ('GENERAL_DISCOUNT','GENERAL_DISCOUNT_REVERSAL') THEN -signed_cents ELSE 0 END),0) AS generalDiscountCents,
 COALESCE(SUM(CASE WHEN kind='PAYMENT' THEN amount_cents WHEN kind='PAYMENT_REVERSAL' THEN -amount_cents ELSE 0 END),0) AS paidCents,
 COALESCE(SUM(signed_cents),0) AS balanceCents,
 COALESCE(SUM(CASE WHEN item_id IS NOT NULL AND seat_number IS NULL THEN signed_cents ELSE 0 END),0) AS collectiveCents
 FROM vertice_financial_effects WHERE restaurant_id=? AND check_id=?`).bind(rid,checkId).first<any>();
 const seats=await db.prepare(`SELECT seat_number AS seatNumber,SUM(CASE WHEN item_id IS NOT NULL THEN signed_cents ELSE 0 END) AS consumptionCents,
 SUM(CASE WHEN kind='PAYMENT' THEN amount_cents WHEN kind='PAYMENT_REVERSAL' THEN -amount_cents ELSE 0 END) AS paidCents
 FROM vertice_financial_effects WHERE restaurant_id=? AND check_id=? AND seat_number IS NOT NULL GROUP BY seat_number ORDER BY seat_number`).bind(rid,checkId).all();
 const items=await db.prepare(`SELECT i.id,(i.product_name || COALESCE(' · '||(SELECT group_concat(json_extract(o.value,'$.groupName')||': '||json_extract(o.value,'$.optionName'),', ') FROM json_each(i.option_snapshot_json) o),'')) AS name,i.quantity,i.seat_number AS seatNumber,i.state,i.origin,
 i.unit_price_cents*i.quantity AS grossCents,COALESCE((SELECT base_cents FROM vertice_bill_item_base b WHERE b.restaurant_id=i.restaurant_id AND b.item_id=i.id),0) AS netCents
 FROM vertice_order_items i WHERE i.restaurant_id=? AND i.current_check_id=? ORDER BY i.created_at,i.id`).bind(rid,checkId).all();
 const entries=await db.prepare(`SELECT id,kind,item_id AS itemId,seat_number AS seatNumber,amount_cents AS amountCents,payment_method AS paymentMethod,related_entry_id AS relatedEntryId,reason,actor_staff_id AS actorStaffId,occurred_at AS occurredAt FROM vertice_financial_effects WHERE restaurant_id=? AND check_id=? AND kind<>'ITEM_DEBIT' ORDER BY occurred_at,id`).bind(rid,checkId).all();
 const closure=await db.prepare('SELECT id,participants,collective_cents AS collectiveCents,total_cents AS totalCents,closed_at AS closedAt,settlement_mode AS settlementMode FROM vertice_financial_closures WHERE restaurant_id=? AND check_id=?').bind(rid,checkId).first<any>();
 const managerRelease=await db.prepare('SELECT reason,released_at AS releasedAt,balance_cents AS balanceCents,paid_cents AS paidCents,adjustment_stale AS adjustmentStale,pending_items AS pendingItems,manager_name AS managerName FROM vertice_manager_releases WHERE restaurant_id=? AND check_id=?').bind(rid,checkId).first();
 return {...check,...totals,managerRelease,seats:seats.results,items:items.results,entries:entries.results,closure:closure?{...closure,shares:closure.settlementMode==='SINGLE'?[]:splitCollective(closure.collectiveCents,closure.participants)}:null};
}
export async function financeQueue(db:Database,rid:string){
 return (await db.prepare(`SELECT c.id,c.revision,CASE WHEN t.service_kind='COUNTER' THEN s.table_label_snapshot ELSE t.label END AS tableLabel,t.service_kind AS serviceKind,s.id AS occupancyId,EXISTS(SELECT 1 FROM service_requests r WHERE r.restaurant_id=c.restaurant_id AND r.table_session_id=s.id AND r.type='BILL' AND r.status='PENDING') AS requestedBill,
 COALESCE((SELECT SUM(e.signed_cents) FROM vertice_financial_effects e WHERE e.restaurant_id=c.restaurant_id AND e.check_id=c.id),0) AS balanceCents
 FROM vertice_checks c JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id
 JOIN tables t ON t.restaurant_id=s.restaurant_id AND t.id=s.table_id
 WHERE c.restaurant_id=? AND c.closed_at IS NULL AND s.closed_at IS NULL ORDER BY t.label,t.id`).bind(rid).all()).results;
}
/** basic=true: somente CANCEL_ADJUSTMENT, apenas quando o caixa avançado está DESLIGADO (fechamento básico).
 * Mesmas garantias: item cancelado da comanda, valor até o ainda cobrado, revisão, idempotência, permissão APPLY_REFUND
 * (caixa por padrão; gerente apenas com MFA verificado) e auditoria imutável. */
export async function financialEntry(db:Database,p:StaffPrincipal,checkId:string,raw:unknown,at:string,newEvent:EventFactory,basic=false){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return fail('FINANCE_INVALID');
 const x=raw as Record<string,unknown>,kind=x.kind as Kind,reason=clean(x.reason,160);
 if(Object.keys(x).some(k=>!['kind','amountCents','itemId','seatNumber','paymentMethod','relatedEntryId','reason','expectedRevision','idempotencyKey','closeParticipants'].includes(k))||
 !FINANCIAL_KINDS.includes(kind)||!validKey(x.idempotencyKey)||!validRev(x.expectedRevision)||!Number.isSafeInteger(x.amountCents)||Number(x.amountCents)<1||Number(x.amountCents)>9000000000000||reason===null||reason.length<2)return fail('FINANCE_INVALID');
 const amount=Number(x.amountCents),item=x.itemId??null,seat=x.seatNumber??null,related=x.relatedEntryId??null,method=x.paymentMethod??null;
 if((kind==='ITEM_DISCOUNT'||kind==='CANCEL_ADJUSTMENT')!==validId(item,'voi_')||
 ((kind!=='ITEM_DISCOUNT'&&kind!=='CANCEL_ADJUSTMENT')&&item!==null)||
 (seat!==null&&(!Number.isSafeInteger(seat)||Number(seat)<1||Number(seat)>60||kind!=='PAYMENT'))||
 (kind==='PAYMENT'?typeof method!=='string'||!['CASH','PIX','CARD','OTHER'].includes(method):method!==null)||
 (kind==='PAYMENT_REVERSAL'?!validId(related,'vfe_'):related!==null))return fail('FINANCE_INVALID');
 if(kind==='WRITE_OFF'&&p.role!=='MANAGER')return fail('FINANCE_FORBIDDEN');
 const auto=x.closeParticipants!==undefined;
 if(auto&&(basic||kind!=='PAYMENT'||!Number.isSafeInteger(x.closeParticipants)||Number(x.closeParticipants)<1||Number(x.closeParticipants)>1000))return fail('FINANCE_INVALID');
 if(basic&&kind!=='CANCEL_ADJUSTMENT'&&kind!=='PAYMENT_REVERSAL')return fail('FINANCE_INVALID');
 const rid=p.restaurantId,id=randomId('vfe_'),guard=staffWriteGuard(p,permissionFor(kind),at),rev=Number(x.expectedRevision);
 const fingerprint=await digest(JSON.stringify([checkId,kind,amount,item,seat,method,related,reason,rev,...(auto?[x.closeParticipants]:[])]));
 async function replay(){
  const row=await db.prepare('SELECT id,actor_staff_id,fingerprint,result_revision FROM vertice_financial_entries WHERE restaurant_id=? AND idempotency_key=?').bind(rid,x.idempotencyKey).first<any>();
  return !row?null:row.actor_staff_id===p.staffId&&row.fingerprint===fingerprint?{ok:true as const,reused:true,entryId:row.id,revision:row.result_revision+(auto?1:0)}:fail('IDEMPOTENCY_CONFLICT');
 }
 const previous=await replay();if(previous)return previous;
 const balance=`COALESCE((SELECT SUM(signed_cents) FROM vertice_financial_effects WHERE restaurant_id=c.restaurant_id AND check_id=c.id),0)`;
 const itemGuard=kind==='ITEM_DISCOUNT'||kind==='CANCEL_ADJUSTMENT';
 const seatExpr=kind==='PAYMENT_REVERSAL'?'(SELECT seat_number FROM vertice_financial_entries WHERE restaurant_id=c.restaurant_id AND id=?)':'?';
 const more=kind==='PAYMENT_REVERSAL'?`EXISTS(SELECT 1 FROM vertice_financial_entries e WHERE e.restaurant_id=c.restaurant_id AND e.check_id=c.id AND e.id=? AND e.kind='PAYMENT'
 AND e.amount_cents-COALESCE((SELECT SUM(a.amount_cents) FROM vertice_financial_entries a WHERE a.restaurant_id=e.restaurant_id AND a.related_entry_id=e.id),0)>=?)`:
 `${balance}>=? ${itemGuard?`AND EXISTS(SELECT 1 FROM vertice_order_items i WHERE i.restaurant_id=c.restaurant_id AND i.current_check_id=c.id AND i.id=? AND ${kind==='CANCEL_ADJUSTMENT'?"i.state='CANCELLED'":"i.state<>'AWAITING_APPROVAL'"} AND COALESCE((SELECT base_cents FROM vertice_bill_item_base WHERE restaurant_id=i.restaurant_id AND item_id=i.id),0)>=?)`:kind==='PAYMENT'&&seat!==null?`AND ?>=1 AND COALESCE((SELECT SUM(signed_cents) FROM vertice_financial_effects WHERE restaurant_id=c.restaurant_id AND check_id=c.id AND seat_number=?),0)>=?`:''}`;
 const extra=kind==='PAYMENT_REVERSAL'?[related,amount]:[amount,...(itemGuard?[item,amount]:kind==='PAYMENT'&&seat!==null?[seat,seat,amount]:[])];
 const exists='EXISTS(SELECT 1 FROM vertice_financial_entries WHERE restaurant_id=? AND id=?)';
 const closureId=randomId('vfc_'),closureKey=auto?await digest('auto-close:'+String(x.idempotencyKey)):'',closedExists='EXISTS(SELECT 1 FROM vertice_financial_closures WHERE restaurant_id=? AND id=?)',occ='(SELECT table_session_id FROM vertice_checks WHERE restaurant_id=? AND id=?)';
 const autoGuard=auto?` AND ${balance}=? AND NOT EXISTS(SELECT 1 FROM vertice_order_items WHERE restaurant_id=c.restaurant_id AND current_check_id=c.id AND state NOT IN ('READY','CANCELLED')) AND NOT EXISTS(SELECT 1 FROM vertice_financial_closures WHERE restaurant_id=c.restaurant_id AND idempotency_key=?)`:'';
 const rs=await db.batch([
 db.prepare(`INSERT INTO vertice_financial_entries(id,restaurant_id,check_id,item_id,actor_staff_id,kind,amount_cents,seat_number,payment_method,related_entry_id,reason,idempotency_key,fingerprint,result_revision,occurred_at)
 SELECT ?,c.restaurant_id,c.id,?,?,?,?,${seatExpr},?,?,?,?,?,?,? FROM vertice_checks c JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id
 JOIN vertice_restaurant_modules v ON v.restaurant_id=c.restaurant_id WHERE c.restaurant_id=? AND c.id=? AND c.revision=? AND c.closed_at IS NULL AND s.closed_at IS NULL AND v.billing_enabled=${basic?0:1} AND v.orders_enabled=1 AND ${guard.sql}
 AND NOT EXISTS(SELECT 1 FROM vertice_financial_entries WHERE restaurant_id=c.restaurant_id AND idempotency_key=?)
 AND (?<>'WRITE_OFF' OR EXISTS(SELECT 1 FROM vertice_staff_members m JOIN vertice_staff_sessions ms ON ms.restaurant_id=m.restaurant_id AND ms.staff_id=m.id WHERE m.restaurant_id=c.restaurant_id AND m.id=? AND m.role='MANAGER' AND ms.id=?))
 AND ${more}${autoGuard}`).bind(id,item,p.staffId,kind,amount,kind==='PAYMENT_REVERSAL'?related:seat,method,related,reason,x.idempotencyKey,fingerprint,rev+1,at,rid,checkId,rev,...guard.args,x.idempotencyKey,kind,p.staffId,p.sessionId,...extra,...(auto?[amount,closureKey]:[])),
 db.prepare(`UPDATE vertice_checks SET revision=revision+1 WHERE restaurant_id=? AND id=? AND ${exists}`).bind(rid,checkId,rid,id),
 ...(!auto?newEvent(db,rid,'sync.required',{reason:'VERTICE_FINANCIAL_CHANGED'},at,exists,[rid,id]):[]),
 ...(auto?[
 db.prepare(`INSERT INTO vertice_financial_closures(id,restaurant_id,check_id,actor_staff_id,idempotency_key,fingerprint,result_revision,participants,collective_cents,total_cents,closed_at)
 SELECT ?,c.restaurant_id,c.id,?,?,?,?,?,
 COALESCE((SELECT SUM(signed_cents) FROM vertice_financial_effects WHERE restaurant_id=c.restaurant_id AND check_id=c.id AND item_id IS NOT NULL AND seat_number IS NULL),0),
 COALESCE((SELECT SUM(signed_cents) FROM vertice_financial_effects WHERE restaurant_id=c.restaurant_id AND check_id=c.id AND item_id IS NOT NULL),0),?
 FROM vertice_checks c JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id JOIN vertice_restaurant_modules v ON v.restaurant_id=c.restaurant_id
 WHERE c.restaurant_id=? AND c.id=? AND c.revision=? AND c.closed_at IS NULL AND s.closed_at IS NULL AND v.billing_enabled=1 AND v.orders_enabled=1 AND ${guard.sql}
 AND COALESCE((SELECT SUM(signed_cents) FROM vertice_financial_effects WHERE restaurant_id=c.restaurant_id AND check_id=c.id),0)=0
 AND NOT EXISTS(SELECT 1 FROM vertice_order_items WHERE restaurant_id=c.restaurant_id AND current_check_id=c.id AND state NOT IN ('READY','CANCELLED'))
 AND EXISTS(SELECT 1 FROM vertice_financial_entries WHERE restaurant_id=? AND id=?) AND NOT EXISTS(SELECT 1 FROM vertice_financial_closures WHERE restaurant_id=c.restaurant_id AND idempotency_key=?)`).bind(closureId,p.staffId,closureKey,fingerprint,rev+2,Number(x.closeParticipants),at,rid,checkId,rev+1,...guard.args,rid,id,closureKey),
 db.prepare(`UPDATE vertice_checks SET closed_at=?,revision=revision+1 WHERE restaurant_id=? AND id=? AND ${closedExists}`).bind(at,rid,checkId,rid,closureId),
 db.prepare(`UPDATE table_sessions SET closed_at=?,close_reason='BILL_COMPLETED' WHERE restaurant_id=? AND id=${occ} AND closed_at IS NULL AND ${closedExists}`).bind(at,rid,rid,checkId,rid,closureId),
 ...['service_requests','quick_requests'].flatMap((table,i)=>[
 db.prepare(`UPDATE ${table} SET status='CLOSED',closed_at=?,close_reason='BILL_COMPLETED' WHERE restaurant_id=? AND table_session_id=${occ} AND status='PENDING' AND ${closedExists}`).bind(at,rid,rid,checkId,rid,closureId),
 db.prepare(`INSERT INTO ${i?'quick_request_events':'request_events'}(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref)
 SELECT '${i?'qev':'rev'}_'||lower(hex(randomblob(16))),restaurant_id,id,'CLOSED',?,'STAFF',? FROM ${table} WHERE restaurant_id=? AND table_session_id=${occ} AND status='CLOSED' AND closed_at=? AND close_reason='BILL_COMPLETED' AND ${closedExists}`).bind(at,p.staffId,rid,rid,checkId,at,rid,closureId)
 ]),
 db.prepare(`UPDATE client_sessions SET revoked_at=? WHERE restaurant_id=? AND table_session_id=${occ} AND revoked_at IS NULL AND ${closedExists}`).bind(at,rid,rid,checkId,rid,closureId),
 ...newEvent(db,rid,'sync.required',{reason:'VERTICE_FINANCIAL_CLOSED'},at,closedExists,[rid,closureId])
 ]:[])
 ]);
 // D1 may include trigger writes in meta.changes. The committed row ID,
 // not the affected-row counter, determines which concurrent request won.
 const saved=await replay();
 if(!saved?.ok)return saved??fail('FINANCE_CONFLICT');
 return {...saved,reused:saved.entryId!==id};
}
export async function closeFinancialCheck(db:Database,p:StaffPrincipal,checkId:string,raw:unknown,at:string,newEvent:EventFactory){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return fail('FINANCE_INVALID');
 const x=raw as Record<string,unknown>;
 if(Object.keys(x).some(k=>!['expectedRevision','idempotencyKey','participants'].includes(k))||!validKey(x.idempotencyKey)||!validRev(x.expectedRevision)||!Number.isSafeInteger(x.participants)||Number(x.participants)<1||Number(x.participants)>1000)return fail('FINANCE_INVALID');
 const rid=p.restaurantId,id=randomId('vfc_'),rev=Number(x.expectedRevision),n=Number(x.participants),guard=staffWriteGuard(p,'REGISTER_PAYMENT',at);
 const fingerprint=await digest(JSON.stringify([checkId,rev,n]));
 async function replay(){
 const row=await db.prepare('SELECT id,actor_staff_id,fingerprint,result_revision,collective_cents,participants FROM vertice_financial_closures WHERE restaurant_id=? AND idempotency_key=?').bind(rid,x.idempotencyKey).first<any>();
 return !row?null:row.actor_staff_id===p.staffId&&row.fingerprint===fingerprint?{ok:true as const,reused:true,closureId:row.id,revision:row.result_revision,shares:splitCollective(row.collective_cents,row.participants)}:fail('IDEMPOTENCY_CONFLICT');
 }
 const previous=await replay();if(previous)return previous;
 const exists='EXISTS(SELECT 1 FROM vertice_financial_closures WHERE restaurant_id=? AND id=?)';
 const occ='(SELECT table_session_id FROM vertice_checks WHERE restaurant_id=? AND id=?)';
 const rs=await db.batch([
 db.prepare(`INSERT INTO vertice_financial_closures(id,restaurant_id,check_id,actor_staff_id,idempotency_key,fingerprint,result_revision,participants,collective_cents,total_cents,closed_at)
 SELECT ?,c.restaurant_id,c.id,?,?,?,?,?,
 COALESCE((SELECT SUM(signed_cents) FROM vertice_financial_effects WHERE restaurant_id=c.restaurant_id AND check_id=c.id AND item_id IS NOT NULL AND seat_number IS NULL),0),
 COALESCE((SELECT SUM(signed_cents) FROM vertice_financial_effects WHERE restaurant_id=c.restaurant_id AND check_id=c.id AND item_id IS NOT NULL),0),?
 FROM vertice_checks c JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id JOIN vertice_restaurant_modules v ON v.restaurant_id=c.restaurant_id
 WHERE c.restaurant_id=? AND c.id=? AND c.revision=? AND c.closed_at IS NULL AND s.closed_at IS NULL AND v.billing_enabled=1 AND v.orders_enabled=1 AND ${guard.sql}
 AND COALESCE((SELECT SUM(signed_cents) FROM vertice_financial_effects WHERE restaurant_id=c.restaurant_id AND check_id=c.id),0)=0
 AND NOT EXISTS(SELECT 1 FROM vertice_order_items WHERE restaurant_id=c.restaurant_id AND current_check_id=c.id AND state NOT IN ('READY','CANCELLED'))
 AND NOT EXISTS(SELECT 1 FROM vertice_financial_closures WHERE restaurant_id=c.restaurant_id AND idempotency_key=?)`).bind(id,p.staffId,x.idempotencyKey,fingerprint,rev+1,n,at,rid,checkId,rev,...guard.args,x.idempotencyKey),
 db.prepare(`UPDATE vertice_checks SET closed_at=?,revision=revision+1 WHERE restaurant_id=? AND id=? AND ${exists}`).bind(at,rid,checkId,rid,id),
 db.prepare(`UPDATE table_sessions SET closed_at=?,close_reason='BILL_COMPLETED' WHERE restaurant_id=? AND id=${occ} AND closed_at IS NULL AND ${exists}`).bind(at,rid,rid,checkId,rid,id),
 ...['service_requests','quick_requests'].flatMap((table,i)=>[
 db.prepare(`UPDATE ${table} SET status='CLOSED',closed_at=?,close_reason='BILL_COMPLETED' WHERE restaurant_id=? AND table_session_id=${occ} AND status='PENDING' AND ${exists}`).bind(at,rid,rid,checkId,rid,id),
 db.prepare(`INSERT INTO ${i?'quick_request_events':'request_events'}(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref)
 SELECT '${i?'qev':'rev'}_'||lower(hex(randomblob(16))),restaurant_id,id,'CLOSED',?,'STAFF',? FROM ${table} WHERE restaurant_id=? AND table_session_id=${occ} AND status='CLOSED' AND closed_at=? AND close_reason='BILL_COMPLETED' AND ${exists}`).bind(at,p.staffId,rid,rid,checkId,at,rid,id)
 ]),
 db.prepare(`UPDATE client_sessions SET revoked_at=? WHERE restaurant_id=? AND table_session_id=${occ} AND revoked_at IS NULL AND ${exists}`).bind(at,rid,rid,checkId,rid,id),
 ...newEvent(db,rid,'sync.required',{reason:'VERTICE_FINANCIAL_CLOSED'},at,exists,[rid,id])
 ]);
 const saved=await replay();
 if(!saved?.ok)return saved??fail('FINANCE_PENDING');
 return {...saved,reused:saved.closureId!==id};
}

/** Indicadores de recebimentos do restaurante, janela móvel, sem dados pessoais. */
export async function cashIndicators(db:Database,rid:string,days:number,at:string){
 const since=new Date(Date.parse(at)-days*86400000).toISOString();
 const methods=await db.prepare(`SELECT COALESCE(e.payment_method,p.payment_method,'OTHER') AS method,SUM(CASE WHEN e.kind='PAYMENT' THEN e.amount_cents ELSE -e.amount_cents END) AS netCents FROM vertice_financial_entries e LEFT JOIN vertice_financial_entries p ON p.restaurant_id=e.restaurant_id AND p.id=e.related_entry_id WHERE e.restaurant_id=? AND e.occurred_at>=? AND e.occurred_at<=? AND e.kind IN ('PAYMENT','PAYMENT_REVERSAL') GROUP BY COALESCE(e.payment_method,p.payment_method,'OTHER')`).bind(rid,since,at).all<any>();
 const totals=await db.prepare(`SELECT COALESCE(SUM(CASE WHEN kind IN ('ITEM_DISCOUNT','CANCEL_ADJUSTMENT','GENERAL_DISCOUNT','GENERAL_DISCOUNT_REVERSAL') THEN -signed_cents ELSE 0 END),0) AS discountsCents,COALESCE(SUM(CASE WHEN kind IN ('SERVICE_FEE','SERVICE_FEE_REVERSAL') THEN signed_cents ELSE 0 END),0) AS serviceFeeCents,COALESCE(SUM(CASE WHEN kind='PAYMENT_REVERSAL' THEN amount_cents ELSE 0 END),0) AS reversalsCents FROM vertice_financial_effects WHERE restaurant_id=? AND occurred_at>=? AND occurred_at<=?`).bind(rid,since,at).first<any>();
 const closures=await db.prepare(`SELECT COUNT(*) AS closedCount,COALESCE(SUM(total_cents),0) AS closedConsumptionCents FROM vertice_financial_closures WHERE restaurant_id=? AND closed_at>=? AND closed_at<=?`).bind(rid,since,at).first<any>();
 const flags=await db.prepare('SELECT loyalty_enabled FROM vertice_restaurant_modules WHERE restaurant_id=?').bind(rid).first<any>();
 const club=flags?.loyalty_enabled===1?await db.prepare(`SELECT COALESCE(SUM(CASE WHEN kind='EARN' THEN points ELSE 0 END),0) AS pointsEarned,COALESCE(SUM(CASE WHEN kind='REDEEM' THEN 1 ELSE 0 END),0) AS rewardsRedeemed FROM vertice_club_ledger WHERE restaurant_id=? AND occurred_at>=? AND occurred_at<=?`).bind(rid,since,at).first<any>():null;
 return {since,until:at,methods:methods.results,netCents:methods.results.reduce((n,r)=>n+Number(r.netCents),0),...totals,...closures,club};
}

/** Últimas 24 horas de comandas encerradas, somente leitura, sem identidade do cliente. */
export async function recentCashChecks(db:Database,rid:string,at:string){
 const since=new Date(Date.parse(at)-86400000).toISOString();
 const rows=await db.prepare(`SELECT c.id,c.revision,CASE WHEN t.service_kind='COUNTER' THEN s.table_label_snapshot ELSE t.label END AS tableLabel,t.service_kind AS serviceKind,c.closed_at AS closedAt,COALESCE(mr.balance_cents,0) AS balanceCents,CASE WHEN mr.id IS NULL THEN 0 ELSE 1 END AS managerReleased,
 COALESCE((SELECT SUM(CASE WHEN e.kind='PAYMENT' THEN e.amount_cents WHEN e.kind='PAYMENT_REVERSAL' THEN -e.amount_cents ELSE 0 END) FROM vertice_financial_entries e WHERE e.restaurant_id=c.restaurant_id AND e.check_id=c.id AND e.kind IN ('PAYMENT','PAYMENT_REVERSAL')),0) AS paidCents
 FROM vertice_checks c JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id JOIN tables t ON t.restaurant_id=s.restaurant_id AND t.id=s.table_id
 LEFT JOIN vertice_manager_releases mr ON mr.restaurant_id=c.restaurant_id AND mr.check_id=c.id
 WHERE c.restaurant_id=? AND c.closed_at>=? AND c.closed_at<=? AND s.closed_at IS NOT NULL ORDER BY c.closed_at DESC,c.id DESC LIMIT 101`).bind(rid,since,at).all();
 return {checks:rows.results.slice(0,100),truncated:rows.results.length>100};
}
