/** TOORU: gestão explícita de recursos contratados. Não define preço/plano comercial.
 * Somente admin MFA (TOORU) + CSRF, versão otimista e autorização revalidada no batch.
 * Mantém operação financeira e produção acessíveis até encerrar todas as ocupações.
 */
import type {Database,Env,Prepared} from '../platform';
import {csrfAllowed,sessionCsrfToken} from '../auth/requestSecurity';
import {staffPepperReady} from '../verticeStaffAuth';
import {VERTICE_MODULES,DISABLED_MODULES,type ModuleFlags} from '../verticeCatalog';
import {randomId} from '../crypto';
type Helpers={one:(db:Database,sql:string,...args:unknown[])=>Promise<Record<string,any>|null>;readBody:(req:Request)=>Promise<any>;
 fail:(status:number,code:string)=>never;json:(data:unknown,status?:number)=>Response;now:()=>string;
 digest:(s:string)=>Promise<string>;cookies:(req:Request)=>Record<string,string>;
 newEvent:(db:Database,rid:string,type:string,payload:unknown,at:string,predicate?:string,args?:unknown[])=>Prepared[];notify:(rid:string)=>void;notifyRevocation?:(rid:string)=>void};
const cols=['menu_enabled','orders_enabled','staff_enabled','kds_enabled','billing_enabled','manual_print_enabled','loyalty_enabled'] as const;
function rawFlags(row:Record<string,any>|null):ModuleFlags{
 return Object.fromEntries(VERTICE_MODULES.map((key,i)=>[key,row?.[cols[i]]===1])) as ModuleFlags;
}
/** `loyalty` (0031) é opcional no corpo: telas antigas continuam enviando os seis módulos originais. */
function validFlags(raw:unknown):raw is Partial<ModuleFlags>{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return false;
 const x=raw as Record<string,unknown>;
 const required=VERTICE_MODULES.filter(k=>k!=='loyalty');
 return Object.keys(x).every(k=>(VERTICE_MODULES as readonly string[]).includes(k))&&required.every(k=>typeof x[k]==='boolean')&&(x.loyalty===undefined||typeof x.loyalty==='boolean');
}
export function validDependencies(f:ModuleFlags):boolean{
 return (!f.orders||f.menu&&f.staff&&f.kds)&&(!f.kds||f.orders)&&(!f.billing||f.orders)&&(!f.manualPrint||f.kds)&&(!f.loyalty||f.staff);
}
const modulesSql='SELECT '+cols.join(',')+',revision FROM vertice_restaurant_modules WHERE restaurant_id=?';
const occupancySql='EXISTS(SELECT 1 FROM table_sessions WHERE restaurant_id=? AND closed_at IS NULL)';
const checkSql='EXISTS(SELECT 1 FROM vertice_checks WHERE restaurant_id=? AND closed_at IS NULL)';
// 05/12/2026 (decisão do proprietário): basta um gerente ativo, criado pela TOORU no Admin; sem segundo fator.
// Mantém dois parâmetros (restaurant_id) para não alterar os binds existentes.
const managerSql=`EXISTS(SELECT 1 FROM vertice_staff_members m WHERE m.restaurant_id=? AND m.status='ACTIVE'
 AND m.role='MANAGER'
 AND COALESCE((SELECT allowed FROM vertice_staff_overrides WHERE restaurant_id=m.restaurant_id AND staff_id=m.id AND permission='MANAGE_STAFF'),
 (SELECT allowed FROM vertice_role_grants WHERE restaurant_id=m.restaurant_id AND role=m.role AND permission='MANAGE_STAFF'),1)=1)
 AND EXISTS(SELECT 1 FROM restaurants WHERE id=?)`;
export async function handleAdminModules(req:Request,rid:string,db:Database,env:Env,admin:{id:string;admin_id:string},h:Helpers){
 const token=h.cookies(req).tooru_admin;
 if(!await csrfAllowed(req,'admin-vertice-modules',token,h.digest))return h.fail(403,'CSRF_FAILED');
 const restaurant=await h.one(db,'SELECT id,status FROM restaurants WHERE id=? AND deleted_at IS NULL',rid);
 if(!restaurant)return h.fail(404,'RESTAURANT_NOT_FOUND');
 const row=await h.one(db,modulesSql,rid),current=rawFlags(row),revision=Number(row?.revision??0);
 const readiness=await h.one(db,`SELECT (${occupancySql}) AS occupied,(${checkSql}) AS openChecks,(${managerSql}) AS managerReady`,rid,rid,rid,rid);
 const keysReady=staffPepperReady(env.STAFF_PIN_PEPPER);
 const response={modules:current,revision,occupied:!!readiness?.occupied,openChecks:!!readiness?.openChecks,managerReady:!!readiness?.managerReady,keysReady,csrfToken:await sessionCsrfToken('admin-vertice-modules',token,h.digest)};
 if(req.method==='GET')return h.json(response);
 if(req.method!=='PATCH')return h.fail(405,'METHOD_NOT_ALLOWED');
 const body=await h.readBody(req);
 if(!body||typeof body!=='object'||Object.keys(body).some(k=>!['modules','revision','reason'].includes(k))||!validFlags(body.modules)||!Number.isSafeInteger(body.revision)||body.revision<0||typeof body.reason!=='string'||body.reason.trim().length<5||body.reason.trim().length>160||/[\u0000-\u001f\u007f]/.test(body.reason))return h.fail(422,'MODULES_INVALID');
 const next={...body.modules,loyalty:typeof body.modules.loyalty==='boolean'?body.modules.loyalty:current.loyalty&&body.modules.staff} as ModuleFlags;
 if(!validDependencies(next))return h.fail(422,'MODULE_DEPENDENCY_REQUIRED');
 if(body.revision!==revision)return h.fail(409,'MODULE_REVISION_CONFLICT');
 if(VERTICE_MODULES.every(k=>current[k]===next[k]))return h.json(response);
 if(next.staff&&!current.staff&&!keysReady)return h.fail(409,'MODULE_STAFF_KEYS_REQUIRED');
 const startingOrders=!current.orders&&next.orders;
 const financialChange=current.orders!==next.orders||current.billing!==next.billing||current.kds!==next.kds||current.staff!==next.staff||current.menu!==next.menu;
 const requireEmpty=(current.orders||next.orders)&&financialChange;
 if(startingOrders&&(!keysReady||!readiness?.managerReady))return h.fail(409,'MODULE_MANAGER_REQUIRED');
 if(requireEmpty&&(readiness?.occupied||readiness?.openChecks))return h.fail(409,'MODULE_OCCUPANCIES_OPEN');
 const at=h.now(),marker=randomId('aud_'),reason=body.reason.trim();
 const guard=`EXISTS(SELECT 1 FROM admin_sessions s JOIN admin_accounts a ON a.id=s.admin_id WHERE s.id=? AND s.admin_id=? AND s.revoked_at IS NULL AND s.expires_at>? AND s.mfa_verified=1 AND a.status='ACTIVE')
 AND EXISTS(SELECT 1 FROM restaurants WHERE id=? AND deleted_at IS NULL)
 AND COALESCE((SELECT revision FROM vertice_restaurant_modules WHERE restaurant_id=?),0)=?
 AND (?=0 OR (NOT (${occupancySql}) AND NOT (${checkSql})))
 AND (?=0 OR (${managerSql}))`;
 const proof='EXISTS(SELECT 1 FROM audit_logs WHERE id=? AND restaurant_id=?)',proofArgs=[marker,rid];
 const vals=VERTICE_MODULES.map(k=>next[k]?1:0);
 const results=await db.batch([
  db.prepare(`INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at,metadata)
   SELECT ?,?,'ADMIN',?,'VERTICE_MODULES_CHANGED','RESTAURANT',?,?,? WHERE ${guard}`)
  .bind(marker,rid,admin.admin_id,rid,at,JSON.stringify({reason,previous:current,next,revision:revision+1}),admin.id,admin.admin_id,at,rid,rid,revision,requireEmpty?1:0,rid,rid,startingOrders?1:0,rid,rid),
  db.prepare(`INSERT INTO vertice_restaurant_modules(restaurant_id,${cols.join(',')},revision,updated_at)
   SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${proof}
   ON CONFLICT(restaurant_id) DO UPDATE SET ${cols.map(c=>c+'=excluded.'+c).join(',')},revision=excluded.revision,updated_at=excluded.updated_at
   WHERE vertice_restaurant_modules.revision=?`).bind(rid,...vals,revision+1,at,...proofArgs,revision),
  // Desligar staff revoga todas as sessões, inclusive para uma reativação posterior.
  db.prepare(`UPDATE vertice_staff_sessions SET revoked_at=? WHERE restaurant_id=? AND revoked_at IS NULL AND ?=0 AND ${proof}`).bind(at,rid,next.staff?1:0,...proofArgs),
  ...h.newEvent(db,rid,'sync.required',{reason:'VERTICE_MODULES_CHANGED'},at,proof,proofArgs)
 ]);
 if(Number(results[1]?.meta?.changes??0)!==1)return h.fail(409,'MODULE_REVISION_CONFLICT');
 if(!next.staff)h.notifyRevocation?.(rid);
 h.notify(rid);
 return h.json({...response,modules:next,revision:revision+1});
}
