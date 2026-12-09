import type {Database} from '../platform';
export type DocumentKind='prebill'|'receipt';
// Uma única instrução SELECT: todos os itens, totais e recebimentos pertencem
// ao mesmo snapshot SQLite/D1. Não lê preço atual de catálogo nem grava dados.
// Limite explícito: jamais imprimir documento parcial como conta completa.
export async function readBillDocument(db:Database,rid:string,checkId:string,kind:DocumentKind,at:string,basic:boolean,archiveOnly=false){
 const row=await db.prepare(`WITH target AS (
 SELECT c.id,c.restaurant_id,c.revision,c.closed_at AS closedAt,CASE WHEN t.service_kind='COUNTER' THEN s.table_label_snapshot ELSE t.label END AS tableLabel,t.service_kind AS serviceKind,r.name AS restaurantName,r.timezone,EXISTS(SELECT 1 FROM vertice_manager_releases mr WHERE mr.restaurant_id=c.restaurant_id AND mr.check_id=c.id) AS managerReleased
 FROM vertice_checks c JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id
 JOIN tables t ON t.restaurant_id=s.restaurant_id AND t.id=s.table_id
 JOIN restaurants r ON r.id=c.restaurant_id
 LEFT JOIN vertice_restaurant_modules v ON v.restaurant_id=c.restaurant_id
 WHERE c.restaurant_id=? AND c.id=?
 AND ((?=1 AND c.closed_at IS NOT NULL AND s.closed_at IS NOT NULL) OR (?=0 AND v.orders_enabled=1 AND v.billing_enabled=? AND (?='receipt' OR (c.closed_at IS NULL AND s.closed_at IS NULL AND t.status='ACTIVE'))))
 ), effects AS (
 SELECT e.* FROM vertice_financial_effects e JOIN target t ON t.restaurant_id=e.restaurant_id AND t.id=e.check_id
 ), totals AS (
 SELECT COALESCE(SUM(CASE WHEN kind='ITEM_DEBIT' THEN amount_cents ELSE 0 END),0) AS grossCents,
 COALESCE(SUM(CASE WHEN kind IN ('ITEM_DISCOUNT','CANCEL_ADJUSTMENT','WRITE_OFF','GENERAL_DISCOUNT','GENERAL_DISCOUNT_REVERSAL') THEN -signed_cents ELSE 0 END),0) AS adjustmentsCents,
 COALESCE(SUM(CASE WHEN kind IN ('SERVICE_FEE','SERVICE_FEE_REVERSAL') THEN signed_cents ELSE 0 END),0) AS serviceFeeCents,
 COALESCE(SUM(CASE WHEN kind IN ('GENERAL_DISCOUNT','GENERAL_DISCOUNT_REVERSAL') THEN -signed_cents ELSE 0 END),0) AS generalDiscountCents,
 COALESCE(SUM(CASE WHEN kind='PAYMENT' THEN amount_cents WHEN kind='PAYMENT_REVERSAL' THEN -amount_cents ELSE 0 END),0) AS paidCents,
 COALESCE(SUM(signed_cents),0) AS balanceCents FROM effects
 ), line_values AS (
 SELECT i.id,i.product_name AS name,i.quantity,i.unit_price_cents AS unitCents,i.state,i.seat_number AS seatNumber,
 COALESCE((SELECT base_cents FROM vertice_bill_item_base b WHERE b.restaurant_id=i.restaurant_id AND b.item_id=i.id),0) AS netCents,
 COALESCE((SELECT group_concat(json_extract(o.value,'$.groupName')||': '||json_extract(o.value,'$.optionName'),', ') FROM json_each(i.option_snapshot_json) o),'') AS options
 FROM vertice_order_items i JOIN target t ON t.restaurant_id=i.restaurant_id AND t.id=i.current_check_id
 ORDER BY i.created_at,i.id LIMIT 1001
 ), payments AS (
 SELECT e.id,e.kind,e.amount_cents AS amountCents,COALESCE(e.payment_method,original.payment_method) AS method,e.occurred_at AS occurredAt
 FROM effects e LEFT JOIN vertice_financial_entries original ON original.restaurant_id=e.restaurant_id AND original.id=e.related_entry_id
 WHERE e.kind IN ('PAYMENT','PAYMENT_REVERSAL') ORDER BY e.occurred_at,e.id LIMIT 1001
 )
 SELECT t.id,t.revision,t.closedAt,t.tableLabel,t.serviceKind,t.restaurantName,t.timezone,t.managerReleased,totals.*,
 EXISTS(SELECT 1 FROM vertice_bill_adjustment_stale a WHERE a.restaurant_id=t.restaurant_id AND a.check_id=t.id) AS adjustmentStale,
 (SELECT count(*) FROM line_values) AS itemCount,(SELECT count(*) FROM payments) AS paymentCount,
 (SELECT json_group_array(json_object('id',id,'name',name,'quantity',quantity,'unitCents',unitCents,'state',state,'seatNumber',seatNumber,'netCents',netCents,'options',options)) FROM line_values) AS itemsJson,
 (SELECT json_group_array(json_object('id',id,'kind',kind,'amountCents',amountCents,'method',method,'occurredAt',occurredAt)) FROM payments) AS paymentsJson
 FROM target t CROSS JOIN totals
 WHERE (?=1 OR ?<>'receipt' OR EXISTS(SELECT 1 FROM payments))`).bind(rid,checkId,archiveOnly?1:0,archiveOnly?1:0,basic?0:1,kind,archiveOnly?1:0,kind).first<any>();
 if(!row)return {ok:false as const,error:'NOT_FOUND'};
 if(row.itemCount>1000||row.paymentCount>1000)return {ok:false as const,error:'DOCUMENT_TOO_LARGE'};
 const {itemsJson,paymentsJson,itemCount,paymentCount,...snapshot}=row;
 return {ok:true as const,document:{...snapshot,kind,generatedAt:at,items:JSON.parse(itemsJson),payments:JSON.parse(paymentsJson)}};
}
