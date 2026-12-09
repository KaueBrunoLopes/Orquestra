import type {Database} from '../platform';
import type {StaffPrincipal} from '../verticeStaffRoutes';
import {staffWriteGuard} from '../auth/staffWriteGuard';
import {randomId} from '../crypto';
export async function pdvPreferences(db:Database,rid:string){
 const row=await db.prepare('SELECT service_fee_bp AS serviceFeeBp,revision FROM vertice_pdv_preferences WHERE restaurant_id=?').bind(rid).first<{serviceFeeBp:number;revision:number}>();
 return row??{serviceFeeBp:1000,revision:0};
}
export async function setPdvPreferences(db:Database,p:StaffPrincipal,raw:unknown,at:string){
 const fail=(error:string)=>({ok:false as const,error});
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return fail('ADJUSTMENT_INVALID');
 const x=raw as Record<string,unknown>;
 if(Object.keys(x).some(k=>!['serviceFeeBp','expectedRevision','idempotencyKey'].includes(k))||!Number.isSafeInteger(x.serviceFeeBp)||Number(x.serviceFeeBp)<0||Number(x.serviceFeeBp)>10000||!Number.isSafeInteger(x.expectedRevision)||Number(x.expectedRevision)<0||typeof x.idempotencyKey!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(x.idempotencyKey))return fail('ADJUSTMENT_INVALID');
 const rid=p.restaurantId,bp=Number(x.serviceFeeBp),rev=Number(x.expectedRevision),key=x.idempotencyKey,g=staffWriteGuard(p,'CONFIGURE_OPERATION',at);
 const previous=await db.prepare('SELECT revision,service_fee_bp,updated_by,mutation_key FROM vertice_pdv_preferences WHERE restaurant_id=?').bind(rid).first<any>();
 if(previous?.mutation_key===key)return previous.updated_by===p.staffId&&previous.service_fee_bp===bp&&previous.revision===rev+1?{ok:true as const,reused:true}:fail('IDEMPOTENCY_CONFLICT');
 const change=rev===0?db.prepare(`INSERT INTO vertice_pdv_preferences(restaurant_id,service_fee_bp,revision,updated_at,updated_by,mutation_key)
 SELECT ?,?,1,?,?,? WHERE ${g.sql} AND NOT EXISTS(SELECT 1 FROM vertice_pdv_preferences WHERE restaurant_id=?)`).bind(rid,bp,at,p.staffId,key,...g.args,rid):
 db.prepare(`UPDATE vertice_pdv_preferences SET service_fee_bp=?,revision=revision+1,updated_at=?,updated_by=?,mutation_key=? WHERE restaurant_id=? AND revision=? AND ${g.sql}`).bind(bp,at,p.staffId,key,rid,rev,...g.args);
 const result=await db.batch([change,db.prepare(`INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at,metadata)
 SELECT ?,restaurant_id,'STAFF',updated_by,'PDV_SERVICE_FEE_PREFERENCE','RESTAURANT',restaurant_id,?,json_object('basisPoints',service_fee_bp,'revision',revision)
 FROM vertice_pdv_preferences WHERE restaurant_id=? AND revision=? AND mutation_key=? AND updated_by=? AND updated_at=?`).bind(randomId('aud_'),at,rid,rev+1,key,p.staffId,at)]);
 return Number(result[0]?.meta?.changes??0)===1?{ok:true as const,reused:false}:fail('FINANCE_CONFLICT');
}
