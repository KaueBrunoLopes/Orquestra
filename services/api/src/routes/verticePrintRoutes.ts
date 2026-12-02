import type {Database,Prepared} from '../platform';
import {verticeStaffAuth,staffMay,type StaffHelpers} from '../verticeStaffRoutes';
import {staffWriteGuard} from '../auth/staffWriteGuard';
import {createInitialPrintJobs,normalizePrintProfiles,readPrintProfiles,printQueue,refreshTicket,requestPrint,recordPrintEvent} from '../domain/verticePrint';
type Helpers=StaffHelpers&{newEvent:(db:Database,rid:string,type:string,payload:unknown,at:string,predicate?:string,params?:unknown[])=>Prepared[];notify:(rid:string)=>void};
const base='/api/v1/vertice/print/';
export async function handleVerticePrintRoute(req:Request,url:URL,db:Database,h:Helpers):Promise<Response|null>{
 if(!url.pathname.startsWith(base))return null;
 const route=url.pathname.slice(base.length),p=await verticeStaffAuth(req,db,h),rid=p.restaurantId;
 const job=route.match(/^jobs\/(vpj_[a-f0-9-]{16,64})\/(refresh|attempts)$/);
 const attempt=route.match(/^attempts\/(vpa_[a-f0-9-]{16,64})\/events$/);
 const canPrint=staffMay(p,'PRINT_ORDER'),canReprint=staffMay(p,'REPRINT_ORDER');
 if(!['jobs','jobs/sync','settings'].includes(route)&&!job&&!attempt)h.fail(404,'NOT_FOUND');
 if(route==='settings'?!staffMay(p,'CONFIGURE_OPERATION'):!canPrint&&!canReprint)h.fail(403,'PRINT_NOT_AUTHORIZED');
 const flags=await h.one(db,'SELECT manual_print_enabled,kds_enabled,orders_enabled FROM vertice_restaurant_modules WHERE restaurant_id=?',rid);
 if(!flags||flags.manual_print_enabled!==1||flags.kds_enabled!==1||flags.orders_enabled!==1)h.fail(404,'PRINT_UNAVAILABLE');
 if(route==='jobs'){
  if(req.method!=='GET')h.fail(405,'METHOD_NOT_ALLOWED');
  return h.json(await printQueue(db,rid));
 }
 if(route==='settings'){
  if(req.method==='GET')return h.json(await readPrintProfiles(db,rid));
  if(req.method!=='PATCH')h.fail(405,'METHOD_NOT_ALLOWED');
  const body=await h.readBody(req);
  if(!body||Object.keys(body).some(k=>!['profiles','revision'].includes(k))||!Number.isSafeInteger(body.revision)||body.revision<0)h.fail(422,'PRINT_INVALID');
  const profiles=normalizePrintProfiles(body.profiles);if(!profiles)h.fail(422,'PRINT_INVALID');
  const at=h.now(),guard=staffWriteGuard(p,'CONFIGURE_OPERATION',at);
  const rs=await db.prepare(`INSERT INTO vertice_print_configs(restaurant_id,revision,profiles_json,actor_staff_id,created_at)
   SELECT ?,?,?,?,? WHERE COALESCE((SELECT MAX(revision) FROM vertice_print_configs WHERE restaurant_id=?),0)=?
   AND ${guard.sql} AND EXISTS(SELECT 1 FROM vertice_restaurant_modules WHERE restaurant_id=? AND manual_print_enabled=1 AND kds_enabled=1)
   AND NOT EXISTS(SELECT 1 FROM json_each(?) s WHERE s.value<>'central'
    AND NOT EXISTS(SELECT 1 FROM vertice_kds_configs c JOIN json_each(c.config_json,'$.stations') j WHERE c.restaurant_id=? AND json_extract(j.value,'$.id')=s.value)
    AND NOT EXISTS(SELECT 1 FROM vertice_order_items i WHERE i.restaurant_id=? AND i.station_id=s.value))`)
   .bind(rid,body.revision+1,JSON.stringify(profiles),p.staffId,at,rid,body.revision,...guard.args,rid,JSON.stringify(Object.keys(profiles)),rid,rid).run();
  if(Number(rs.meta?.changes??0)!==1)h.fail(409,'PRINT_CONFLICT');
  return h.json({revision:body.revision+1,profiles});
 }
 if(req.method!=='POST')h.fail(405,'METHOD_NOT_ALLOWED');
 if(route==='jobs/sync'){
  if(!canPrint)h.fail(403,'PRINT_NOT_AUTHORIZED');
  const at=h.now(),guard=staffWriteGuard(p,'PRINT_ORDER',at);
  const result=await createInitialPrintJobs(db,rid,null,at,guard.sql,guard.args).run();
  return h.json({created:Number(result.meta?.changes??0)});
 }
 const raw=await h.readBody(req);
 if(job&&job[2]==='refresh'&&!canReprint&&!canPrint)h.fail(403,'PRINT_NOT_AUTHORIZED');
 if(job&&job[2]==='attempts'&&((raw?.action==='PRINT'&&!canPrint)||(raw?.action==='REPRINT'&&!canReprint)))h.fail(403,'PRINT_NOT_AUTHORIZED');
 const result=attempt?await recordPrintEvent(db,p,attempt[1],raw,h.now(),h.newEvent):
  job![2]==='refresh'?await refreshTicket(db,p,job![1],raw,h.now(),h.newEvent):
   await requestPrint(db,p,job![1],raw,h.now(),h.newEvent);
 if(!result.ok)h.fail(result.error==='PRINT_INVALID'?422:409,result.error);
 if(!result.reused)h.notify(rid);
 return h.json(result,result.reused?200:201);
}
