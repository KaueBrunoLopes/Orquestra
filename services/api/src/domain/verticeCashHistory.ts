import type {Database} from '../platform';
const dayRx=/^\d{4}-\d{2}-\d{2}$/;
const checkRx=/^vck_[a-f0-9-]{16,64}$/;
const isoRx=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/;
const methods=['PIX','CASH','CARD','OTHER'];
export function dayNumber(day:string){if(!dayRx.test(day))return null;const n=Date.parse(day+'T00:00:00.000Z');return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===day?n:null;}
function dateFormatter(zone:string){return new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});}
function localDate(format:Intl.DateTimeFormat,time:number){const p=format.formatToParts(time);return ['year','month','day'].map(t=>p.find(x=>x.type===t)?.value??'').join('-');}
// Local-calendar boundaries, including midnight transitions and skipped days.
// UTC minute binary search; bounded to modern business dates.
export function historyRange(zone:string,at:string,from:string|null,to:string|null){
 const format=dateFormatter(zone),today=localDate(format,Date.parse(at));
 const a=from??today,b=to??a,n=dayNumber(a),m=dayNumber(b);
 if(n===null||m===null||n< Date.UTC(2000,0,1)||m> Date.UTC(2100,0,1)||m<n||m-n>30*86400000)return null;
 function boundary(day:string,utc:number){
  let low=Math.floor((utc-36*3600000)/60000),high=Math.ceil((utc+36*3600000)/60000);
  while(low<high){const mid=Math.floor((low+high)/2);if(localDate(format,mid*60000)>=day)high=mid;else low=mid+1;}
  return new Date(low*60000).toISOString();
 }
 const next=new Date(m+86400000).toISOString().slice(0,10);
 return {from:a,to:b,today,start:boundary(a,n),end:boundary(next,m+86400000)};
}
export async function cashHistory(db:Database,rid:string,q:URLSearchParams,at:string){
 const restaurant=await db.prepare('SELECT timezone FROM restaurants WHERE id=?').bind(rid).first<{timezone:string}>();
 if(!restaurant)return null;
 const range=historyRange(restaurant.timezone,at,q.get('from'),q.get('to'));
 const method=q.get('method')??'',operator=q.get('operator')?.trim()??'',table=q.get('table')?.trim()??'';
 if(!range||method&&!methods.includes(method)||operator.length>100||table.length>80)return null;
 const cursor=q.get('cursor')??'',parts=cursor.split('|'),cursorTime=parts[0],cursorId=parts[1];
 if(cursor&&(parts.length!==2||!isoRx.test(cursorTime)||!Number.isFinite(Date.parse(cursorTime))||!checkRx.test(cursorId)||cursorTime<range.start||cursorTime>=range.end))return null;
 // Filter and paginate closures BEFORE resolving their item/financial details.
 // Operator means closer; method means at least one registered payment of that method.
 const rows=await db.prepare(`WITH page AS (
 SELECT f.check_id AS id,c.revision,f.closed_at AS closedAt,CASE WHEN t.service_kind='COUNTER' THEN s.table_label_snapshot ELSE t.label END AS tableLabel,t.service_kind AS serviceKind,m.display_name AS operator,
 f.total_cents AS consumptionCents
 FROM vertice_financial_closures f
 JOIN vertice_checks c ON c.restaurant_id=f.restaurant_id AND c.id=f.check_id
 JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id
 JOIN tables t ON t.restaurant_id=s.restaurant_id AND t.id=s.table_id
 JOIN vertice_staff_members m ON m.restaurant_id=f.restaurant_id AND m.id=f.actor_staff_id
 WHERE f.restaurant_id=? AND f.closed_at>=? AND f.closed_at<? AND c.closed_at IS NOT NULL AND s.closed_at IS NOT NULL
 AND (?='' OR instr(lower(CASE WHEN t.service_kind='COUNTER' THEN s.table_label_snapshot ELSE t.label END),lower(?))>0) AND (?='' OR instr(lower(m.display_name),lower(?))>0)
 AND (?='' OR EXISTS(SELECT 1 FROM vertice_financial_entries e WHERE e.restaurant_id=f.restaurant_id AND e.check_id=f.check_id AND e.kind='PAYMENT' AND e.payment_method=?))
 AND (?='' OR f.closed_at<? OR (f.closed_at=? AND f.check_id<?))
 ORDER BY f.closed_at DESC,f.check_id DESC LIMIT 51
 )
 SELECT p.*,COALESCE((SELECT SUM(CASE WHEN e.kind='PAYMENT' THEN e.amount_cents WHEN e.kind='PAYMENT_REVERSAL' THEN -e.amount_cents ELSE 0 END)
 FROM vertice_financial_entries e WHERE e.restaurant_id=? AND e.check_id=p.id),0) AS paidCents
 FROM page p ORDER BY p.closedAt DESC,p.id DESC`).bind(rid,range.start,range.end,table,table,operator,operator,method,method,cursor,cursorTime,cursorTime,cursorId??'',rid).all<any>();
 const checks=rows.results.slice(0,50),last=checks.at(-1);
 return {...range,timezone:restaurant.timezone,checks,nextCursor:rows.results.length>50&&last?last.closedAt+'|'+last.id:null};
}
export async function dailyCashSummary(db:Database,rid:string,day:string|null,at:string){
 const restaurant=await db.prepare('SELECT timezone FROM restaurants WHERE id=?').bind(rid).first<{timezone:string}>();
 if(!restaurant)return null;
 const range=historyRange(restaurant.timezone,at,day,day);
 if(!range)return null;
 // Sales closed in local day and money received in local day are independent.
 // One SELECT keeps both sets consistent under concurrent closure.
 const row=await db.prepare(`WITH closed AS (
 SELECT f.check_id FROM vertice_financial_closures f WHERE f.restaurant_id=? AND f.closed_at>=? AND f.closed_at<?
 ), sales AS (
 SELECT COALESCE(SUM(CASE WHEN e.kind='ITEM_DEBIT' THEN e.amount_cents ELSE 0 END),0) AS grossCents,
 COALESCE(SUM(CASE WHEN e.kind IN ('ITEM_DISCOUNT','GENERAL_DISCOUNT','GENERAL_DISCOUNT_REVERSAL') THEN -e.signed_cents ELSE 0 END),0) AS discountsCents,
 COALESCE(SUM(CASE WHEN e.kind IN ('SERVICE_FEE','SERVICE_FEE_REVERSAL') THEN e.signed_cents ELSE 0 END),0) AS serviceFeeCents,
 COALESCE(SUM(CASE WHEN e.kind='CANCEL_ADJUSTMENT' THEN e.amount_cents ELSE 0 END),0) AS cancellationsCents,
 COALESCE(SUM(CASE WHEN e.kind='WRITE_OFF' THEN e.amount_cents ELSE 0 END),0) AS writeOffCents
 FROM closed c JOIN vertice_financial_effects e ON e.restaurant_id=? AND e.check_id=c.check_id
 ), received AS (
 SELECT COALESCE(e.payment_method,original.payment_method,'OTHER') AS method,
 SUM(CASE WHEN e.kind='PAYMENT' THEN e.amount_cents ELSE 0 END) AS receivedCents,
 SUM(CASE WHEN e.kind='PAYMENT_REVERSAL' THEN e.amount_cents ELSE 0 END) AS reversedCents
 FROM vertice_financial_entries e LEFT JOIN vertice_financial_entries original ON original.restaurant_id=e.restaurant_id AND original.id=e.related_entry_id
 WHERE e.restaurant_id=? AND e.occurred_at>=? AND e.occurred_at<? AND e.kind IN ('PAYMENT','PAYMENT_REVERSAL')
 GROUP BY COALESCE(e.payment_method,original.payment_method,'OTHER')
 )
 SELECT sales.*,(SELECT count(*) FROM closed) AS closedCount,
 (SELECT json_group_array(json_object('method',method,'receivedCents',receivedCents,'reversedCents',reversedCents)) FROM received) AS methodsJson
 FROM sales`).bind(rid,range.start,range.end,rid,rid,range.start,range.end).first<any>();
 if(!row)return null;
 const {methodsJson,...sales}=row;
 const methodsData=JSON.parse(methodsJson) as {method:string;receivedCents:number;reversedCents:number}[];
 return {...range,timezone:restaurant.timezone,...sales,netSalesCents:sales.grossCents-sales.discountsCents-sales.cancellationsCents-sales.writeOffCents+sales.serviceFeeCents,methods:methodsData,netReceivedCents:methodsData.reduce((n,m)=>n+m.receivedCents-m.reversedCents,0)};
}
