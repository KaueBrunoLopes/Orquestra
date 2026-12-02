import type {Database,Prepared} from '../platform';
import {verticeStaffAuth,staffMay,type StaffHelpers} from '../verticeStaffRoutes';
import {staffWriteGuard} from '../auth/staffWriteGuard';
import {currentKitchen,normalizeKitchen} from '../domain/verticeKitchenConfig';
import {advanceKitchen,kitchenSnapshot} from '../domain/verticeKitchen';
type Helpers=StaffHelpers&{newEvent:(db:Database,rid:string,type:string,payload:unknown,at:string,predicate?:string,params?:unknown[])=>Prepared[];notify:(rid:string)=>void};
const base='/api/v1/vertice/kitchen/';
export async function handleVerticeKitchenRoute(req:Request,url:URL,db:Database,h:Helpers):Promise<Response|null>{
 if(!url.pathname.startsWith(base))return null;
 const route=url.pathname.slice(base.length),p=await verticeStaffAuth(req,db,h),rid=p.restaurantId;
 const advance=route.match(/^items\/(voi_[a-f0-9-]{16,64})\/advance$/);
 const permission=route==='settings'?'CONFIGURE_OPERATION':route==='salon'?'VIEW_TABLES':advance?'UPDATE_KDS':'VIEW_KDS';
 if(!['settings','queue','salon'].includes(route)&&!advance)h.fail(404,'NOT_FOUND');
 if(!staffMay(p,permission))h.fail(403,'KDS_NOT_AUTHORIZED');
 const flags=await h.one(db,'SELECT kds_enabled,orders_enabled,staff_enabled FROM vertice_restaurant_modules WHERE restaurant_id=?',rid);
 if(!flags||flags.kds_enabled!==1||flags.orders_enabled!==1||flags.staff_enabled!==1)h.fail(404,'KDS_UNAVAILABLE');
 if(route==='queue'||route==='salon'){
  if(req.method!=='GET')h.fail(405,'METHOD_NOT_ALLOWED');
  return h.json(await kitchenSnapshot(db,rid,route==='salon'));
 }
 if(advance){
  if(req.method!=='POST')h.fail(405,'METHOD_NOT_ALLOWED');
  const result=await advanceKitchen(db,p,advance[1],await h.readBody(req),h.now(),h.newEvent);
  if(!result.ok)h.fail(result.error==='KDS_INVALID'?422:409,result.error);
  if(!result.reused)h.notify(rid);
  return h.json(result,result.reused?200:201);
 }
 if(req.method==='GET'){
  const [current,products]=await Promise.all([currentKitchen(db,rid),h.all(db,"SELECT id,name FROM vertice_menu_products WHERE restaurant_id=? AND availability<>'ARCHIVED' ORDER BY name,id LIMIT 750",rid)]);
  return h.json({...current,products});
 }
 if(req.method!=='PATCH')h.fail(405,'METHOD_NOT_ALLOWED');
 const body=await h.readBody(req);
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['revision','config'].includes(k))||
 !Number.isSafeInteger(body.revision)||body.revision<0)h.fail(422,'KDS_CONFIG_INVALID');
 const config=normalizeKitchen(body.config);
 if(!config)h.fail(422,'KDS_CONFIG_INVALID');
 const at=h.now(),nonce=crypto.randomUUID(),revision=body.revision+1,guard=staffWriteGuard(p,'CONFIGURE_OPERATION',at);
 const event='EXISTS(SELECT 1 FROM vertice_kds_configs WHERE restaurant_id=? AND mutation_id=?)';
 const rs=await db.batch([
  db.prepare(`INSERT INTO vertice_kds_configs(restaurant_id,revision,mode,config_json,actor_staff_id,mutation_id,created_at)
   SELECT ?,?,?,?,?,?,? WHERE COALESCE((SELECT MAX(revision) FROM vertice_kds_configs WHERE restaurant_id=?),0)=?
   AND ${guard.sql} AND EXISTS(SELECT 1 FROM vertice_restaurant_modules WHERE restaurant_id=? AND kds_enabled=1 AND orders_enabled=1)
   AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(SELECT 1 FROM vertice_menu_products m WHERE m.restaurant_id=? AND m.id=j.value))`)
   .bind(rid,revision,config.mode,JSON.stringify(config),p.staffId,nonce,at,rid,body.revision,...guard.args,rid,JSON.stringify(Object.keys(config.assignments)),rid),
  ...h.newEvent(db,rid,'sync.required',{reason:'VERTICE_KDS_CONFIG_CHANGED'},at,event,[rid,nonce])
 ]);
 if(Number(rs[0]?.meta?.changes??0)!==1)h.fail(409,'KDS_CONFIG_CONFLICT');
 h.notify(rid);return h.json({revision,config});
}
