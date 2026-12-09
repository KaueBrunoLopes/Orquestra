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
export async function dailyCashSummary(db:Database,rid:string,day:string|null,at:string,forceLive=false){
 const restaurant=await db.prepare('SELECT timezone FROM restaurants WHERE id=?').bind(rid).first<{timezone:string}>();
 if(!restaurant)return null;
 const range=historyRange(restaurant.timezone,at,day,day);
 if(!range)return null;
 if(!forceLive&&range.from<range.today){const cached=await db.prepare('SELECT summary_json FROM vertice_pdv_daily_summary WHERE restaurant_id=? AND local_day=? AND timezone=? AND start_at=? AND end_at=? AND version=1 AND valid=1').bind(rid,range.from,restaurant.timezone,range.start,range.end).first<{summary_json:string}>();if(cached){const {today:_oldToday,...summary}=JSON.parse(cached.summary_json);return {...summary,today:range.today};}}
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
 GROUP BY COALESCE(e.payment_method,original.payment_method,'OTHER') ORDER BY method
 )
 SELECT sales.*,(SELECT count(*) FROM closed) AS closedCount,
 (SELECT json_group_array(json_object('method',method,'receivedCents',receivedCents,'reversedCents',reversedCents)) FROM received) AS methodsJson
 FROM sales`).bind(rid,range.start,range.end,rid,rid,range.start,range.end).first<any>();
 if(!row)return null;
 const {methodsJson,...sales}=row;
 const methodsData=JSON.parse(methodsJson) as {method:string;receivedCents:number;reversedCents:number}[];
 return {...range,timezone:restaurant.timezone,...sales,netSalesCents:sales.grossCents-sales.discountsCents-sales.cancellationsCents-sales.writeOffCents+sales.serviceFeeCents,methods:methodsData,netReceivedCents:methodsData.reduce((n,m)=>n+m.receivedCents-m.reversedCents,0)};
}

/** Materialize at most one UTC activity date (at most two local dates) per run.
 * Live read is authoritative. A generation guard prevents stale publication if
 * a payment or close races the scan. Recent dates stay live until complete. */
export async function materializeDailySummary(db:Database,at:string){
 const ready=new Date(Date.parse(at)-2*86400000).toISOString().slice(0,10);
 const q=await db.prepare(`SELECT q.restaurant_id AS rid,q.utc_day AS utcDay,r.timezone,
 COALESCE(g.generation,0) AS generation FROM vertice_pdv_summary_queue q JOIN restaurants r ON r.id=q.restaurant_id
 LEFT JOIN vertice_pdv_summary_generation g ON g.restaurant_id=q.restaurant_id WHERE q.utc_day<=? ORDER BY q.utc_day,q.restaurant_id LIMIT 1`).bind(ready).first<{rid:string;utcDay:string;timezone:string;generation:number}>();
 if(!q)return {published:0};
 const day=dayNumber(q.utcDay);if(day===null)throw Error('PDV_SUMMARY_DATE');
 const format=dateFormatter(q.timezone);
 const first=dayNumber(localDate(format,day))!,last=dayNumber(localDate(format,day+86400000-1))!;
 const days=Array.from({length:Math.round((last-first)/86400000)+1},(_,i)=>new Date(first+i*86400000).toISOString().slice(0,10));
 const summaries=[];
 for(const d of days){const s=await dailyCashSummary(db,q.rid,d,at,true);if(!s||s.timezone!==q.timezone||s.from>=s.today)throw Error('PDV_SUMMARY_SOURCE');summaries.push(s);}
 const guard=`EXISTS(SELECT 1 FROM restaurants r WHERE r.id=? AND r.timezone=?)
 AND COALESCE((SELECT generation FROM vertice_pdv_summary_generation WHERE restaurant_id=?),0)=?`;
 const args=[q.rid,q.timezone,q.rid,q.generation];
 const result=await db.batch([
 ...summaries.map(s=>db.prepare(`INSERT INTO vertice_pdv_daily_summary(restaurant_id,local_day,timezone,start_at,end_at,summary_json,version,verified_at)
 SELECT ?,?,?,?,?,?,1,? WHERE ${guard}
 ON CONFLICT(restaurant_id,local_day) DO UPDATE SET timezone=excluded.timezone,start_at=excluded.start_at,end_at=excluded.end_at,summary_json=excluded.summary_json,version=excluded.version,valid=1,verified_at=excluded.verified_at`).bind(q.rid,s.from,q.timezone,s.start,s.end,JSON.stringify(s),at,...args)),
 db.prepare(`DELETE FROM vertice_pdv_summary_queue WHERE restaurant_id=? AND utc_day=? AND ${guard}`).bind(q.rid,q.utcDay,...args)
 ]);
 return {published:Number(result.at(-1)?.meta?.changes??0)===1?summaries.length:0};
}
