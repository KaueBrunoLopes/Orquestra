import type {Database} from '../platform';
import type {StaffPrincipal} from '../verticeStaffRoutes';
import {staffWriteGuard} from '../auth/staffWriteGuard';
import {randomId,digest} from '../crypto';
const fail=(error:string)=>({ok:false as const,error});
const ok=<T extends Record<string,unknown>>(value:T)=>({ok:true as const,...value});
const keyOk=(v:unknown)=>typeof v==='string'&&/^[A-Za-z0-9_-]{16,80}$/.test(v);
const validCents=(v:unknown,min=0)=>Number.isSafeInteger(v)&&Number(v)>=min&&Number(v)<=999999999999;
const revOk=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>=0;
const clean=(v:unknown,max:number)=>typeof v==='string'&&v.trim().length<=max&&!/[\u0000-\u001f\u007f<>]/.test(v)?v.trim():null;
const shiftIdOk=(v:unknown)=>typeof v==='string'&&/^vsh_[A-Za-z0-9_-]{1,100}$/.test(v);
const expected='opening_cents+cash_received_cents+supply_cents-withdrawal_cents';
export async function cashShiftState(db:Database,p:StaffPrincipal){
 const settings=await db.prepare('SELECT enabled,revision FROM vertice_cash_shift_settings WHERE restaurant_id=?').bind(p.restaurantId).first<any>();
 const row=await db.prepare(`SELECT s.id,s.register_label AS registerLabel,s.opened_at AS openedAt,s.opening_cents AS openingCents,s.revision,
 s.cash_received_cents AS cashReceivedCents,s.supply_cents AS supplyCents,s.withdrawal_cents AS withdrawalCents,(${expected}) AS expectedCents,
 (SELECT json_group_array(json_object('method',method,'netCents',netCents)) FROM
 (SELECT e.method,SUM(e.net_cents) AS netCents FROM vertice_cash_receipt_effects e WHERE e.restaurant_id=s.restaurant_id AND e.shift_id=s.id GROUP BY e.method)) AS methodsJson,
 (SELECT json_group_array(json_object('id',id,'kind',kind,'amountCents',amount_cents,'reason',reason,'occurredAt',occurred_at)) FROM
 (SELECT id,kind,amount_cents,reason,occurred_at FROM vertice_cash_movements m WHERE m.restaurant_id=s.restaurant_id AND m.shift_id=s.id ORDER BY occurred_at DESC,id DESC LIMIT 30)) AS movementsJson
 FROM vertice_cash_shift_totals s WHERE s.restaurant_id=? AND s.operator_staff_id=? AND s.closed_at IS NULL`).bind(p.restaurantId,p.staffId).first<any>();
 const last=await db.prepare(`SELECT id,register_label AS registerLabel,closed_at AS closedAt,expected_cash_cents AS expectedCents,counted_cents AS countedCents,counted_cents-expected_cash_cents AS differenceCents
 FROM vertice_cash_shifts WHERE restaurant_id=? AND operator_staff_id=? AND closed_at IS NOT NULL ORDER BY closed_at DESC,id DESC LIMIT 1`).bind(p.restaurantId,p.staffId).first<any>();
 let shift=null;
 if(row){const {methodsJson,movementsJson,...fields}=row;shift={...fields,methods:JSON.parse(methodsJson),movements:JSON.parse(movementsJson)};}
 return {enabled:settings?.enabled===1,settingsRevision:Number(settings?.revision??0),shift,last};
}
export async function configureCashShifts(db:Database,p:StaffPrincipal,x:Record<string,unknown>,at:string){
 if(Object.keys(x).some(k=>!['enabled','expectedRevision','idempotencyKey'].includes(k))||typeof x.enabled!=='boolean'||!revOk(x.expectedRevision)||!keyOk(x.idempotencyKey))return fail('CASH_INVALID');
 const rid=p.restaurantId,rev=Number(x.expectedRevision),enabled=x.enabled?1:0,key=String(x.idempotencyKey),guard=staffWriteGuard(p,'CONFIGURE_OPERATION',at);
 const state=await db.prepare('SELECT enabled,revision,updated_by,mutation_key FROM vertice_cash_shift_settings WHERE restaurant_id=?').bind(rid).first<any>();
 if(state?.mutation_key===key)return state.updated_by===p.staffId&&state.enabled===enabled&&state.revision===rev+1?ok({reused:true}):fail('IDEMPOTENCY_CONFLICT');
 const change=rev===0?db.prepare(`INSERT INTO vertice_cash_shift_settings(restaurant_id,enabled,revision,updated_at,updated_by,mutation_key)
 SELECT ?,?,1,?,?,? WHERE ${guard.sql} AND NOT EXISTS(SELECT 1 FROM vertice_cash_shift_settings WHERE restaurant_id=?)`).bind(rid,enabled,at,p.staffId,key,...guard.args,rid):
 db.prepare(`UPDATE vertice_cash_shift_settings SET enabled=?,revision=revision+1,updated_at=?,updated_by=?,mutation_key=?
 WHERE restaurant_id=? AND revision=? AND ${guard.sql} AND NOT EXISTS(SELECT 1 FROM vertice_cash_shifts WHERE restaurant_id=? AND closed_at IS NULL)`).bind(enabled,at,p.staffId,key,rid,rev,...guard.args,rid);
 const result=await db.batch([change,db.prepare(`INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at)
 SELECT ?,restaurant_id,'STAFF',updated_by,?,'RESTAURANT',restaurant_id,? FROM vertice_cash_shift_settings
 WHERE restaurant_id=? AND mutation_key=? AND revision=? AND updated_by=? AND updated_at=?`).bind(randomId('aud_'),enabled?'CASH_SHIFTS_ENABLED':'CASH_SHIFTS_DISABLED',at,rid,key,rev+1,p.staffId,at)]);
 return Number(result[0]?.meta?.changes??0)===1?ok({reused:false}):fail('CASH_CONFLICT');
}
export async function cashShiftCommand(db:Database,p:StaffPrincipal,action:'open'|'movement'|'close',raw:unknown,at:string){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return fail('CASH_INVALID');
 const x=raw as Record<string,unknown>;
 if(!keyOk(x.idempotencyKey))return fail('CASH_INVALID');
 const rid=p.restaurantId,key=String(x.idempotencyKey),guard=staffWriteGuard(p,'REGISTER_PAYMENT',at);
 const enabled='EXISTS(SELECT 1 FROM vertice_cash_shift_settings WHERE restaurant_id=? AND enabled=1)';
 if(action==='open'){
  const label=clean(x.registerLabel,24),amount=Number(x.openingCents);
  if(Object.keys(x).some(k=>!['registerLabel','openingCents','idempotencyKey'].includes(k))||!label||!validCents(x.openingCents))return fail('CASH_INVALID');
  const registerKey=label.normalize('NFKC').toLocaleLowerCase('pt-BR').replace(/\s+/g,' ').trim();
  if(!registerKey||registerKey.length>48)return fail('CASH_INVALID');
  const fp=await digest(JSON.stringify(['open',label,amount]));
  const replay=async()=>{const row=await db.prepare('SELECT id,operator_staff_id,open_fingerprint FROM vertice_cash_shifts WHERE restaurant_id=? AND open_key=?').bind(rid,key).first<any>();return row?row.operator_staff_id===p.staffId&&row.open_fingerprint===fp?ok({id:row.id,reused:true}):fail('IDEMPOTENCY_CONFLICT'):null;};
  const previous=await replay();if(previous)return previous;
  const id=randomId('vsh_');
  const result=await db.prepare(`INSERT INTO vertice_cash_shifts(id,restaurant_id,operator_staff_id,register_label,register_key,opened_at,opening_cents,open_key,open_fingerprint)
  SELECT ?,?,?,?,?,?,?,?,? WHERE ${enabled} AND ${guard.sql}
  AND NOT EXISTS(SELECT 1 FROM vertice_cash_shifts WHERE restaurant_id=? AND closed_at IS NULL AND (operator_staff_id=? OR register_key=?))
  AND NOT EXISTS(SELECT 1 FROM vertice_cash_shifts WHERE restaurant_id=? AND open_key=?)`).bind(id,rid,p.staffId,label,registerKey,at,amount,key,fp,rid,...guard.args,rid,p.staffId,registerKey,rid,key).run();
  const saved=await replay();return saved?.ok?{...saved,reused:saved.id!==id}:saved??fail('CASH_CONFLICT');
 }
 if(!shiftIdOk(x.shiftId)||!revOk(x.expectedRevision))return fail('CASH_INVALID');
 const shift=String(x.shiftId),rev=Number(x.expectedRevision);
 if(action==='movement'){
  const reason=clean(x.reason,160),kind=x.kind,amount=Number(x.amountCents);
  if(Object.keys(x).some(k=>!['shiftId','expectedRevision','kind','amountCents','reason','idempotencyKey'].includes(k))||(kind!=='SUPPLY'&&kind!=='WITHDRAWAL')||!validCents(x.amountCents,1)||!reason||reason.length<2)return fail('CASH_INVALID');
  const fp=await digest(JSON.stringify(['movement',shift,rev,kind,amount,reason]));
  const replay=async()=>{const row=await db.prepare('SELECT id,actor_staff_id,fingerprint FROM vertice_cash_movements WHERE restaurant_id=? AND idempotency_key=?').bind(rid,key).first<any>();return row?row.actor_staff_id===p.staffId&&row.fingerprint===fp?ok({id:row.id,reused:true}):fail('IDEMPOTENCY_CONFLICT'):null;};
  const previous=await replay();if(previous)return previous;
  const id=randomId('vcmv_');
  const result=await db.prepare(`INSERT INTO vertice_cash_movements(id,restaurant_id,shift_id,actor_staff_id,kind,amount_cents,reason,occurred_at,idempotency_key,fingerprint)
  SELECT ?,s.restaurant_id,s.id,s.operator_staff_id,?,?,?,?,?,? FROM vertice_cash_shift_totals s
  WHERE s.restaurant_id=? AND s.id=? AND s.operator_staff_id=? AND s.closed_at IS NULL AND s.revision=?
  AND (?<>'WITHDRAWAL' OR (${expected})>=?) AND ${enabled} AND ${guard.sql}
  AND NOT EXISTS(SELECT 1 FROM vertice_cash_movements WHERE restaurant_id=? AND idempotency_key=?)`).bind(id,kind,amount,reason,at,key,fp,rid,shift,p.staffId,rev,kind,amount,rid,...guard.args,rid,key).run();
  const saved=await replay();return saved?.ok?{...saved,reused:saved.id!==id}:saved??fail('CASH_CONFLICT');
 }
 const reason=clean(x.reason,160),counted=Number(x.countedCents);
 if(Object.keys(x).some(k=>!['shiftId','expectedRevision','countedCents','reason','idempotencyKey'].includes(k))||!validCents(x.countedCents)||reason===null)return fail('CASH_INVALID');
 const fp=await digest(JSON.stringify(['close',shift,rev,counted,reason]));
 const replay=async()=>{const row=await db.prepare('SELECT id,operator_staff_id,close_fingerprint,expected_cash_cents,counted_cents FROM vertice_cash_shifts WHERE restaurant_id=? AND close_key=?').bind(rid,key).first<any>();return row?row.operator_staff_id===p.staffId&&row.close_fingerprint===fp?ok({id:row.id,reused:true,expectedCents:row.expected_cash_cents,differenceCents:row.counted_cents-row.expected_cash_cents}):fail('IDEMPOTENCY_CONFLICT'):null;};
 const previous=await replay();if(previous)return previous;
 const expr=`(SELECT ${expected} FROM vertice_cash_shift_totals s WHERE s.restaurant_id=vertice_cash_shifts.restaurant_id AND s.id=vertice_cash_shifts.id)`;
 const result=await db.prepare(`UPDATE vertice_cash_shifts SET closed_at=?,counted_cents=?,expected_cash_cents=${expr},close_reason=?,close_key=?,close_fingerprint=?,revision=revision+1
 WHERE restaurant_id=? AND id=? AND operator_staff_id=? AND closed_at IS NULL AND revision=?
 AND (?=${expr} OR length(trim(?))>=2) AND ${enabled} AND ${guard.sql}
 AND NOT EXISTS(SELECT 1 FROM vertice_cash_shifts WHERE restaurant_id=? AND close_key=?)`).bind(at,counted,reason,key,fp,rid,shift,p.staffId,rev,counted,reason,rid,...guard.args,rid,key).run();
 const saved=await replay();return saved?.ok?{...saved,reused:Number(result.meta?.changes??0)!==1}:saved??fail('CASH_CONFLICT');
}
