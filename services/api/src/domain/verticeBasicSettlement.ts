/** Quitação externa integral, ou encerramento de visita sem consumo.
 * Não concede funcionalidades financeiras avançadas a quem não contratou billing.
 * Reutiliza razão e fechamento imutáveis; uma única transação para pagamento,
 * encerramento da comanda, ocupação, chamados e revogação NFC.
 */
import type {Database,Prepared} from '../platform';
import type {StaffPrincipal} from '../verticeStaffRoutes';
import {staffWriteGuard} from '../auth/staffWriteGuard';
import {digest,randomId} from '../crypto';
type EventFactory=(db:Database,rid:string,type:string,payload:unknown,at:string,predicate:string,params:unknown[])=>Prepared[];
const fail=(error:string)=>({ok:false as const,error});
const balance=(check:string)=>`COALESCE((SELECT SUM(signed_cents) FROM vertice_financial_effects WHERE restaurant_id=s.restaurant_id AND check_id=${check}),0)`;
const empty=(check:string)=>`NOT EXISTS(SELECT 1 FROM vertice_order_items WHERE restaurant_id=s.restaurant_id AND current_check_id=${check}) AND NOT EXISTS(SELECT 1 FROM vertice_financial_entries WHERE restaurant_id=s.restaurant_id AND check_id=${check})`;
export async function basicSettlementQueue(db:Database,rid:string,billing:boolean){
 const rows=await db.prepare(`SELECT s.id AS occupancyId,t.id AS tableId,t.label AS tableLabel,COALESCE(c.revision,0) AS revision,c.id AS checkId,
 ${balance('c.id')} AS balanceCents,
 EXISTS(SELECT 1 FROM vertice_bill_adjustment_stale a WHERE a.restaurant_id=c.restaurant_id AND a.check_id=c.id) AS adjustmentStale,
 (SELECT COUNT(*) FROM vertice_order_items i WHERE i.restaurant_id=s.restaurant_id AND i.current_check_id=c.id AND i.state NOT IN ('READY','CANCELLED')) AS pendingItems
 FROM table_sessions s JOIN tables t ON t.id=s.table_id AND t.restaurant_id=s.restaurant_id
 LEFT JOIN vertice_checks c ON c.table_session_id=s.id AND c.restaurant_id=s.restaurant_id
 WHERE s.restaurant_id=? AND s.closed_at IS NULL AND t.service_kind='TABLE' AND t.status='ACTIVE' AND c.closed_at IS NULL
 AND (?=0 OR (${empty('c.id')})) ORDER BY t.label,t.id LIMIT 500`).bind(rid,billing?1:0).all();
 if(billing)return {billing,occupancies:rows.results.map((r:any)=>({...r,cancelledItems:[]}))};
 // Decisão do proprietário (02/12/2026): sem caixa avançado, caixa ou gerente com MFA
 // ajusta no fechamento básico o item cancelado que continua cobrado (cobrança intacta por padrão).
 const cancelled=await db.prepare(`SELECT i.id,i.current_check_id AS checkId,(i.product_name || COALESCE(' · '||(SELECT group_concat(json_extract(o.value,'$.groupName')||': '||json_extract(o.value,'$.optionName'),', ') FROM json_each(i.option_snapshot_json) o),'')) AS productName,i.quantity,
 COALESCE((SELECT base_cents FROM vertice_bill_item_base WHERE restaurant_id=i.restaurant_id AND item_id=i.id),0) AS chargedCents
 FROM vertice_order_items i JOIN vertice_checks c ON c.restaurant_id=i.restaurant_id AND c.id=i.current_check_id
 WHERE i.restaurant_id=? AND c.closed_at IS NULL AND i.state='CANCELLED' ORDER BY i.id LIMIT 500`).bind(rid).all();
 const byCheck=new Map<string,any[]>();
 for(const item of cancelled.results as any[]){if(Number(item.chargedCents)<=0)continue;const list=byCheck.get(item.checkId)??[];list.push({id:item.id,productName:item.productName,quantity:item.quantity,chargedCents:item.chargedCents});byCheck.set(item.checkId,list);}
 return {billing,occupancies:rows.results.map((r:any)=>({...r,cancelledItems:r.checkId?byCheck.get(r.checkId)??[]:[]}))};
}
export async function settleBasicOccupancy(db:Database,p:StaffPrincipal,raw:unknown,at:string,newEvent:EventFactory){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return fail('FINANCE_INVALID');
 const x=raw as Record<string,unknown>;
 if(Object.keys(x).some(k=>!['occupancyId','tableId','expectedRevision','amountCents','paymentMethod','idempotencyKey'].includes(k))||
 typeof x.occupancyId!=='string'||!/^occ_[A-Za-z0-9_-]{1,100}$/.test(x.occupancyId)||
 typeof x.tableId!=='string'||!/^tbl_[A-Za-z0-9_-]{1,100}$/.test(x.tableId)||
 typeof x.idempotencyKey!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(x.idempotencyKey)||
 !Number.isSafeInteger(x.expectedRevision)||Number(x.expectedRevision)<0||
 !Number.isSafeInteger(x.amountCents)||Number(x.amountCents)<0||Number(x.amountCents)>9000000000000)return fail('FINANCE_INVALID');
 const amount=Number(x.amountCents),rev=Number(x.expectedRevision),method=x.paymentMethod;
 if(amount===0?method!==null:typeof method!=='string'||!['CASH','PIX','CARD','OTHER'].includes(method))return fail('FINANCE_INVALID');
 const rid=p.restaurantId,closureId=randomId('vfc_'),newCheck=randomId('vck_'),paymentId=randomId('vfe_'),auditId=randomId('aud_');
 const fingerprint=await digest(JSON.stringify(['basic-settlement-v1',x.occupancyId,x.tableId,rev,amount,method]));
 async function replay(){
  const row=await db.prepare('SELECT id,actor_staff_id,fingerprint,result_revision,settlement_mode FROM vertice_financial_closures WHERE restaurant_id=? AND idempotency_key=?').bind(rid,x.idempotencyKey).first<any>();
  return !row?null:row.actor_staff_id===p.staffId&&row.fingerprint===fingerprint&&row.settlement_mode==='SINGLE'?{ok:true as const,reused:true,closureId:row.id,revision:row.result_revision}:fail('IDEMPOTENCY_CONFLICT');
 }
 const prior=await replay();if(prior)return prior;
 const guard=staffWriteGuard(p,'REGISTER_PAYMENT',at);
 const proof='EXISTS(SELECT 1 FROM audit_logs WHERE restaurant_id=? AND id=?)',proofArgs=[rid,auditId];
 const check='(SELECT id FROM vertice_checks WHERE restaurant_id=? AND table_session_id=?)',checkArgs=[rid,x.occupancyId];
 const closed='EXISTS(SELECT 1 FROM vertice_financial_closures WHERE restaurant_id=? AND id=?)',closedArgs=[rid,closureId];
 const rs=await db.batch([
  // O marcador é criado apenas quando todos os valores conferem na mesma transação.
  db.prepare(`INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at)
  SELECT ?,s.restaurant_id,'STAFF',?,'VERTICE_BASIC_SETTLEMENT','TABLE_SESSION',s.id,?
  FROM table_sessions s JOIN tables t ON t.restaurant_id=s.restaurant_id AND t.id=s.table_id
  JOIN vertice_restaurant_modules v ON v.restaurant_id=s.restaurant_id
  LEFT JOIN vertice_checks c ON c.restaurant_id=s.restaurant_id AND c.table_session_id=s.id
  WHERE s.restaurant_id=? AND s.id=? AND t.id=? AND s.closed_at IS NULL AND c.closed_at IS NULL AND t.service_kind='TABLE' AND t.status='ACTIVE'
  AND v.orders_enabled=1 AND (v.billing_enabled=0 OR (?=0 AND ${empty('c.id')}))
  AND COALESCE(c.revision,0)=? AND ${balance('c.id')}=?
  AND NOT EXISTS(SELECT 1 FROM vertice_order_items WHERE restaurant_id=s.restaurant_id AND current_check_id=c.id AND state NOT IN ('READY','CANCELLED'))
  AND NOT EXISTS(SELECT 1 FROM vertice_financial_entries WHERE restaurant_id=s.restaurant_id AND idempotency_key=?)
  AND NOT EXISTS(SELECT 1 FROM vertice_financial_closures WHERE restaurant_id=s.restaurant_id AND idempotency_key=?)
  AND ${guard.sql}`).bind(auditId,p.staffId,at,rid,x.occupancyId,x.tableId,amount,rev,amount,x.idempotencyKey,x.idempotencyKey,...guard.args),
  db.prepare(`INSERT INTO vertice_checks(id,restaurant_id,table_session_id,opened_at)
  SELECT ?,restaurant_id,id,opened_at FROM table_sessions WHERE restaurant_id=? AND id=? AND ${proof}
  ON CONFLICT(restaurant_id,table_session_id) DO NOTHING`).bind(newCheck,rid,x.occupancyId,...proofArgs),
  db.prepare(`INSERT INTO vertice_financial_entries(id,restaurant_id,check_id,actor_staff_id,kind,amount_cents,payment_method,reason,idempotency_key,fingerprint,result_revision,occurred_at)
  SELECT ?,?,${check},?,'PAYMENT',?,?,'Quitacao integral externa',?,?,?,? WHERE ?>0 AND ${proof}`).bind(paymentId,rid,...checkArgs,p.staffId,amount,method,x.idempotencyKey,fingerprint,rev+1,at,amount,...proofArgs),
  db.prepare(`INSERT INTO vertice_financial_closures(id,restaurant_id,check_id,actor_staff_id,idempotency_key,fingerprint,result_revision,participants,collective_cents,total_cents,closed_at,settlement_mode)
  SELECT ?,c.restaurant_id,c.id,?,?,?,?,1,
  COALESCE((SELECT SUM(signed_cents) FROM vertice_financial_effects WHERE restaurant_id=c.restaurant_id AND check_id=c.id AND item_id IS NOT NULL AND seat_number IS NULL),0),
  COALESCE((SELECT SUM(signed_cents) FROM vertice_financial_effects WHERE restaurant_id=c.restaurant_id AND check_id=c.id AND item_id IS NOT NULL),0),?,'SINGLE'
  FROM vertice_checks c WHERE c.restaurant_id=? AND c.table_session_id=? AND ${proof}`).bind(closureId,p.staffId,x.idempotencyKey,fingerprint,rev+1,at,...checkArgs,...proofArgs),
  db.prepare(`UPDATE vertice_checks SET closed_at=?,revision=revision+1 WHERE restaurant_id=? AND table_session_id=? AND ${closed}`).bind(at,...checkArgs,...closedArgs),
  db.prepare(`UPDATE table_sessions SET closed_at=?,close_reason='BILL_COMPLETED' WHERE restaurant_id=? AND id=? AND closed_at IS NULL AND ${closed}`).bind(at,...checkArgs,...closedArgs),
  ...['service_requests','quick_requests'].flatMap((table,i)=>[
   db.prepare(`UPDATE ${table} SET status='CLOSED',closed_at=?,close_reason='BILL_COMPLETED' WHERE restaurant_id=? AND table_session_id=? AND status='PENDING' AND ${closed}`).bind(at,...checkArgs,...closedArgs),
   db.prepare(`INSERT INTO ${i?'quick_request_events':'request_events'}(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref)
   SELECT '${i?'qev':'rev'}_'||lower(hex(randomblob(16))),restaurant_id,id,'CLOSED',?,'STAFF',? FROM ${table}
   WHERE restaurant_id=? AND table_session_id=? AND status='CLOSED' AND closed_at=? AND close_reason='BILL_COMPLETED' AND ${closed}`).bind(at,p.staffId,...checkArgs,at,...closedArgs)
  ]),
  db.prepare(`UPDATE client_sessions SET revoked_at=? WHERE restaurant_id=? AND table_session_id=? AND revoked_at IS NULL AND ${closed}`).bind(at,...checkArgs,...closedArgs),
  ...newEvent(db,rid,'sync.required',{reason:'VERTICE_BASIC_CLOSED'},at,closed,closedArgs)
 ]);
 if(Number(rs[0]?.meta?.changes??0)!==1)return (await replay())??fail('FINANCE_PENDING');
 const result=await replay();return result?.ok?{...result,reused:false}:fail('FINANCE_CONFLICT');
}
