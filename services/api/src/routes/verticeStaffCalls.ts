import type {Database,Prepared} from '../platform';
import {verticeStaffAuth,staffMay,type StaffHelpers} from '../verticeStaffRoutes';
import {staffWriteGuard} from '../auth/staffWriteGuard';
type Helpers=StaffHelpers&{newEvent:(db:Database,rid:string,type:string,payload:unknown,at:string,predicate?:string,params?:unknown[])=>Prepared[];notify:(rid:string)=>void};

/** Garçom marca chamado como atendido pelo /equipe (decisão do proprietário, 05/12/2026).
 * Somente "Chamar garçom" e pedidos rápidos: o pedido de conta (BILL) libera a mesa ou inicia o
 * fechamento financeiro e continua exclusivo do painel do restaurante. Nunca libera mesa.
 * Permissão VIEW_TABLES revalidada na mesma transação; tenant sempre do principal autenticado. */
const route=/^\/api\/v1\/vertice\/calls\/((?:req|qreq)_[a-f0-9-]{8,64})\/attend$/;
export async function handleVerticeStaffCalls(req:Request,url:URL,db:Database,h:Helpers):Promise<Response|null>{
 const matched=url.pathname.match(route);
 if(!matched)return null;
 if(req.method!=='POST')h.fail(405,'METHOD_NOT_ALLOWED');
 const p=await verticeStaffAuth(req,db,h),rid=p.restaurantId,id=matched[1],quick=id.startsWith('qreq_');
 if(!staffMay(p,'VIEW_TABLES'))h.fail(403,'STAFF_PERMISSION_DENIED');
 const row=quick
  ?await h.one(db,`SELECT q.id,'QUICK' AS type,q.status,q.table_session_id,ts.table_id,ts.closed_at FROM quick_requests q
    JOIN table_sessions ts ON ts.id=q.table_session_id AND ts.restaurant_id=q.restaurant_id WHERE q.id=? AND q.restaurant_id=?`,id,rid)
  :await h.one(db,`SELECT r.id,r.type,r.status,r.table_session_id,ts.table_id,ts.closed_at FROM service_requests r
    JOIN table_sessions ts ON ts.id=r.table_session_id AND ts.restaurant_id=r.restaurant_id WHERE r.id=? AND r.restaurant_id=?`,id,rid);
 if(!row)h.fail(404,'REQUEST_NOT_FOUND');
 if(row.type==='BILL')h.fail(422,'STAFF_BILL_IN_RESTAURANT_PANEL');
 if(row.status!=='PENDING'||row.closed_at)h.fail(409,'REQUEST_STATE_CONFLICT');
 const at=h.now(),guard=staffWriteGuard(p,'VIEW_TABLES',at),table=quick?'quick_requests':'service_requests';
 const done=`EXISTS(SELECT 1 FROM ${table} WHERE id=? AND restaurant_id=? AND status='ATTENDED' AND completed_at=? AND completed_by_session_id=?)`;
 const doneArgs=[id,rid,at,p.sessionId];
 const rs=await db.batch([
  db.prepare(`UPDATE ${table} SET status='ATTENDED',completed_at=?,completed_by_session_id=?
    WHERE id=? AND restaurant_id=? AND status='PENDING'${quick?'':" AND type='WAITER'"}
    AND EXISTS(SELECT 1 FROM table_sessions WHERE id=? AND restaurant_id=? AND closed_at IS NULL) AND ${guard.sql}`)
   .bind(at,p.sessionId,id,rid,row.table_session_id,rid,...guard.args),
  // quick_request_events só aceita CLIENT/RESTAURANT/SYSTEM (sem migração): a equipe age pelo restaurante,
  // actor_ref é a sessão individual, e a autoria fica explícita na auditoria da equipe abaixo.
  quick
   ?db.prepare(`INSERT INTO quick_request_events(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref)
     SELECT ?,?,?,'ATTENDED',?,'RESTAURANT',? WHERE ${done}`).bind('qev_'+crypto.randomUUID(),rid,id,at,p.sessionId,...doneArgs)
   :db.prepare(`INSERT INTO request_events(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref)
     SELECT ?,?,?,'ATTENDED',?,'STAFF',? WHERE ${done}`).bind('rev_'+crypto.randomUUID(),rid,id,at,p.sessionId,...doneArgs),
  db.prepare(`INSERT INTO vertice_staff_audit(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at)
    SELECT ?,?,'STAFF',?,?,'SESSION',?,? WHERE ${done}`)
   .bind('vsa_'+crypto.randomUUID(),rid,p.staffId,quick?'QUICK_REQUEST_ATTENDED':'WAITER_CALL_ATTENDED',p.sessionId,at,...doneArgs),
  ...h.newEvent(db,rid,'sync.required',{requestId:id,tableId:row.table_id},at,done,doneArgs)
 ]);
 if(!Number(rs[0]?.meta?.changes??0))h.fail(409,'REQUEST_STATE_CONFLICT');
 h.notify(rid);
 return h.json({status:'ATTENDED',tableReleased:false});
}
