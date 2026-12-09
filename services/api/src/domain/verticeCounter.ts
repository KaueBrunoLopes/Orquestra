import type {Database,Prepared} from '../platform';
import type {StaffPrincipal} from '../verticeStaffRoutes';
import {staffWriteGuard} from '../auth/staffWriteGuard';
import {randomId} from '../crypto';
import {publicMenuPricing} from './verticeMenuOffers';
const fail=(error:string)=>({ok:false as const,error});
const keyOk=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{16,80}$/.test(v);
const enabled=`EXISTS(SELECT 1 FROM vertice_counter_config WHERE restaurant_id=? AND enabled=1)
 AND EXISTS(SELECT 1 FROM vertice_restaurant_modules v JOIN vertice_order_settings o ON o.restaurant_id=v.restaurant_id WHERE v.restaurant_id=? AND v.menu_enabled=1 AND v.orders_enabled=1 AND v.staff_enabled=1 AND v.billing_enabled=1 AND v.kds_enabled=1)`;
export async function counterState(db:Database,rid:string,at:string){
 const config=await db.prepare('SELECT enabled,revision FROM vertice_counter_config WHERE restaurant_id=?').bind(rid).first<any>();
 if(config?.enabled!==1)return {enabled:false,revision:config?.revision??0,sales:[],products:[]};
 const sales=await db.prepare(`SELECT s.id AS occupancyId,t.id AS tableId,s.table_label_snapshot AS label,c.id AS checkId,c.revision,
 COALESCE((SELECT SUM(signed_cents) FROM vertice_financial_effects e WHERE e.restaurant_id=c.restaurant_id AND e.check_id=c.id),0) AS balanceCents
 FROM vertice_counter_visits x JOIN table_sessions s ON s.restaurant_id=x.restaurant_id AND s.id=x.occupancy_id
 JOIN tables t ON t.restaurant_id=s.restaurant_id AND t.id=s.table_id
 JOIN vertice_checks c ON c.restaurant_id=s.restaurant_id AND c.table_session_id=s.id
 WHERE s.restaurant_id=? AND s.closed_at IS NULL AND c.closed_at IS NULL AND t.service_kind='COUNTER' ORDER BY s.opened_at,s.id LIMIT 101`).bind(rid).all<any>();
 const products=await db.prepare(`SELECT p.id,p.name,p.price_cents AS priceCents,p.revision,p.availability,c.id AS categoryId,c.name AS categoryName,p.option_groups_json,p.offer_json FROM vertice_menu_products p
 JOIN vertice_menu_categories c ON c.restaurant_id=p.restaurant_id AND c.id=p.category_id
 WHERE p.restaurant_id=? AND c.visible=1 AND p.availability='AVAILABLE' ORDER BY c.position,p.position,p.id LIMIT 750`).bind(rid).all<any>();
 return {enabled:true,revision:config.revision,sales:sales.results.slice(0,100),truncated:sales.results.length>100,products:products.results.map(({option_groups_json,offer_json,...p})=>({...p,...publicMenuPricing(p.priceCents,offer_json,at),...(option_groups_json!=='[]'?{optionGroups:JSON.parse(option_groups_json)}:{})}))};
}
export async function configureCounter(db:Database,p:StaffPrincipal,raw:unknown,at:string){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return fail('CASH_INVALID');
 const x=raw as Record<string,unknown>;
 if(Object.keys(x).some(k=>!['enabled','expectedRevision','idempotencyKey'].includes(k))||typeof x.enabled!=='boolean'||!Number.isSafeInteger(x.expectedRevision)||Number(x.expectedRevision)<0||!keyOk(x.idempotencyKey))return fail('CASH_INVALID');
 const rid=p.restaurantId,rev=Number(x.expectedRevision),key=x.idempotencyKey,value=x.enabled?1:0,g=staffWriteGuard(p,'CONFIGURE_OPERATION',at);
 const prior=await db.prepare('SELECT * FROM vertice_counter_config WHERE restaurant_id=?').bind(rid).first<any>();
 if(prior?.mutation_key===key)return prior.updated_by===p.staffId&&prior.revision===rev+1&&prior.enabled===value?{ok:true as const,reused:true}:fail('IDEMPOTENCY_CONFLICT');
 const change=rev===0?db.prepare(`INSERT INTO vertice_counter_config(restaurant_id,enabled,revision,updated_at,updated_by,mutation_key)
 SELECT ?,?,1,?,?,? WHERE ${g.sql} AND NOT EXISTS(SELECT 1 FROM vertice_counter_config WHERE restaurant_id=?)`).bind(rid,value,at,p.staffId,key,...g.args,rid):
 db.prepare(`UPDATE vertice_counter_config SET enabled=?,revision=revision+1,updated_at=?,updated_by=?,mutation_key=? WHERE restaurant_id=? AND revision=? AND ${g.sql}
 AND (?=1 OR NOT EXISTS(SELECT 1 FROM table_sessions s JOIN tables t ON t.restaurant_id=s.restaurant_id AND t.id=s.table_id WHERE s.restaurant_id=? AND s.closed_at IS NULL AND t.service_kind='COUNTER'))`).bind(value,at,p.staffId,key,rid,rev,...g.args,value,rid);
 const rs=await db.batch([change,db.prepare(`INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at)
 SELECT ?,restaurant_id,'STAFF',updated_by,?,'RESTAURANT',restaurant_id,? FROM vertice_counter_config WHERE restaurant_id=? AND mutation_key=? AND revision=? AND updated_by=? AND updated_at=?`).bind(randomId('aud_'),value?'PDV_COUNTER_ENABLED':'PDV_COUNTER_DISABLED',at,rid,key,rev+1,p.staffId,at)]);
 return Number(rs[0]?.meta?.changes??0)===1?{ok:true as const,reused:false}:fail('CASH_CONFLICT');
}
export async function openCounter(db:Database,p:StaffPrincipal,raw:unknown,at:string,newEvent:(db:Database,rid:string,type:string,payload:unknown,at:string,predicate:string,params:unknown[])=>Prepared[]){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return fail('CASH_INVALID');
 const x=raw as Record<string,unknown>;if(Object.keys(x).some(k=>k!=='idempotencyKey')||!keyOk(x.idempotencyKey))return fail('CASH_INVALID');
 const rid=p.restaurantId,key=x.idempotencyKey;
 const replay=async()=>{const row=await db.prepare(`SELECT x.actor_staff_id,s.id AS occupancyId,s.table_id AS tableId,s.table_label_snapshot AS label,c.id AS checkId,s.closed_at AS closedAt FROM vertice_counter_visits x
 JOIN table_sessions s ON s.restaurant_id=x.restaurant_id AND s.id=x.occupancy_id JOIN vertice_checks c ON c.restaurant_id=s.restaurant_id AND c.table_session_id=s.id
 WHERE x.restaurant_id=? AND x.idempotency_key=?`).bind(rid,key).first<any>();return row?row.actor_staff_id===p.staffId?{ok:true as const,reused:true,...row}:fail('IDEMPOTENCY_CONFLICT'):null;};
 const prior=await replay();if(prior)return prior;
 const g=staffWriteGuard(p,'REGISTER_PAYMENT',at),v=staffWriteGuard(p,'VIEW_BILL',at);
 const slot=randomId('tbl_counter_'),occ=randomId('occ_'),check=randomId('vck_'),label='Balcão '+occ.slice(-12);
 const available=`t.restaurant_id=? AND t.service_kind='COUNTER' AND t.status='ACTIVE' AND t.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM table_sessions s WHERE s.restaurant_id=t.restaurant_id AND s.table_id=t.id AND s.closed_at IS NULL)`;
 const guard=`${enabled} AND ${g.sql} AND ${v.sql} AND NOT EXISTS(SELECT 1 FROM vertice_counter_visits WHERE restaurant_id=? AND idempotency_key=?)
 AND (SELECT count(*) FROM table_sessions s JOIN tables t ON t.restaurant_id=s.restaurant_id AND t.id=s.table_id WHERE s.restaurant_id=? AND s.closed_at IS NULL AND t.service_kind='COUNTER')<100`;
 const args=[rid,rid,...g.args,...v.args,rid,key,rid];
 const proof='EXISTS(SELECT 1 FROM vertice_counter_visits WHERE restaurant_id=? AND occupancy_id=?)';
 const rs=await db.batch([
 db.prepare(`INSERT INTO tables(id,restaurant_id,label,created_at,service_kind) SELECT ?,?,?,?,'COUNTER' WHERE ${guard}
 AND NOT EXISTS(SELECT 1 FROM tables t WHERE ${available})`).bind(slot,rid,'Interno '+slot.slice(-24),at,...args,rid),
 db.prepare(`INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at,table_label_snapshot)
 SELECT ?,t.restaurant_id,t.id,?,? FROM tables t WHERE ${available} AND ${guard} ORDER BY t.id LIMIT 1`).bind(occ,at,label,rid,...args),
 db.prepare(`INSERT INTO vertice_counter_visits(restaurant_id,occupancy_id,actor_staff_id,idempotency_key,created_at)
 SELECT s.restaurant_id,s.id,?,?,? FROM table_sessions s WHERE s.restaurant_id=? AND s.id=?`).bind(p.staffId,key,at,rid,occ),
 db.prepare(`INSERT INTO vertice_checks(id,restaurant_id,table_session_id,opened_at) SELECT ?,?,?,? WHERE ${proof}`).bind(check,rid,occ,at,rid,occ),
 ...newEvent(db,rid,'sync.required',{reason:'PDV_COUNTER_OPENED'},at,proof,[rid,occ])
 ]);
 if(Number(rs[2]?.meta?.changes??0)!==1)return (await replay())??fail('CASH_CONFLICT');
 const saved=await replay();if(!saved?.ok)throw Error('COUNTER_PERSISTENCE_INVARIANT');return {...saved,reused:false};
}
