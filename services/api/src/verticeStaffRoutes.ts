/** Vértice P2 — rotas de autenticação individual de funcionários e aparelhos.
 * Módulo `staff` OFF por padrão: sem entitlement todas as rotas respondem 404 e nada muda no legado.
 * O portal do restaurante (login compartilhado atual) administra equipe e aparelhos.
 * Funcionários entram com PIN somente em aparelho pareado; nenhuma rota aqui abre mesa, conclui BILL ou libera sessão NFC.
 */
import {isOperationArea,operationAvailable,operationAllowed,type OperationArea} from './verticeOperationAreas';
import {staffWriteGuard} from './auth/staffWriteGuard';
import {handleStaffMfa} from './auth/staffMfaRoutes';
import {csrfAllowed,sessionCsrfToken} from './auth/requestSecurity';
import type {Database,Env,Prepared} from './platform';
import {readVerticeModules,type ModuleDatabaseRow} from './verticeCatalog';
import {callRouting,parseQuickCatalog,sortedOperationalRequests} from './quickCatalog';
import {canStaffPerform,createStaffPinHash,verifyStaffPin,validStaffPin,STAFF_PERMISSIONS,type Permission,type StaffRole} from './verticeStaffSeats';
import {
 PAIRING_TTL_MS,PIN_LOCK_MS,PIN_MAX_FAILURES,STAFF_DEVICE_TTL_S,STAFF_SESSION_TTL_MS,
 createPairingCode,effectivePermissionOverrides,isDeviceId,isPinLocked,isStaffId,
 normalizeLabel,normalizeNewStaff,normalizePairingCode,normalizeStaffPatch,staffPepperReady
} from './verticeStaffAuth';

type Row=Record<string,any>;
export type StaffHelpers={
 restaurantAuth:(req:Request,db:Database)=>Promise<Row>;
 one:(db:Database,sql:string,...values:unknown[])=>Promise<Row|null>;
 all:(db:Database,sql:string,...values:unknown[])=>Promise<Row[]>;
 readBody:(req:Request)=>Promise<any>;
 fail:(status:number,code:string)=>never;
 json:(data:unknown,status?:number)=>Response;
 now:()=>string;
 throttle:(db:Database,scope:string,identifier:string,limit:number,windowMs:number)=>Promise<void>;
 digest:(value:string)=>Promise<string>;
 randomToken:()=>string;
 cookies:(req:Request)=>Record<string,string>;
 /** Após revogação confirmada, solicita ao Hub a revalidação sem transmitir eventos. */
 notifyRevocation?:(rid:string)=>void;
};
export const STAFF_SESSION_COOKIE='tooru_staff';
export const STAFF_DEVICE_COOKIE='tooru_vdev';
const MAX_STAFF_PER_RESTAURANT=200;
const MODULES_SQL=`SELECT menu_enabled,orders_enabled,staff_enabled,kds_enabled,billing_enabled,manual_print_enabled,loyalty_enabled
 FROM vertice_restaurant_modules WHERE restaurant_id=?`;
const changed=(r:{meta?:{changes?:number}}|undefined)=>Number(r?.meta?.changes??0)>0;
const uuid=(prefix:string)=>prefix+crypto.randomUUID();
const b64url=(v:Uint8Array)=>btoa(String.fromCharCode(...v)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
/** Hash bem formado que nunca confere: executa uma derivação PBKDF2 completa para IDs inexistentes. */
const DUMMY_PIN_HASH='pbkdf2-sha256:100000:'+b64url(new Uint8Array(16))+':'+b64url(new Uint8Array(32));

function staffCookie(env:Env,name:string,value:string,maxAge:number){
 // Strict: o painel da equipe é servido no mesmo host; nenhum fluxo legítimo chega por link externo.
 return `${name}=${value}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${maxAge}${env.ENVIRONMENT!=='development'?'; Secure':''}`;
}
function audit(db:Database,rid:string,actorType:'RESTAURANT'|'STAFF'|'DEVICE'|'SYSTEM',actorRef:string|null,
 action:string,targetType:'STAFF'|'DEVICE'|'PAIRING'|'SESSION',targetId:string|null,at:string,predicate='1=1',params:unknown[]=[]){
 return db.prepare(`INSERT INTO vertice_staff_audit(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at)
  SELECT ?,?,?,?,?,?,?,? WHERE (${predicate})`).bind(uuid('vsa_'),rid,actorType,actorRef,action,targetType,targetId,at,...params);
}
async function staffModuleOn(db:Database,h:StaffHelpers,rid:string){
 const modules=readVerticeModules(await h.one(db,MODULES_SQL,rid) as ModuleDatabaseRow|null);
 if(!modules.staff)h.fail(404,'VERTICE_STAFF_NOT_AVAILABLE');
}

/** Aparelho pareado, ativo, de restaurante ativo e com módulo staff ligado. */
async function deviceAuth(req:Request,db:Database,h:StaffHelpers){
 const token=h.cookies(req)[STAFF_DEVICE_COOKIE];
 if(!token)h.fail(401,'STAFF_DEVICE_REQUIRED');
 const tokenDigest=await h.digest(token);
 const device=await h.one(db,`SELECT d.id,d.restaurant_id,d.status,d.device_token_digest,r.status AS restaurant_status
  FROM vertice_staff_devices d JOIN restaurants r ON r.id=d.restaurant_id WHERE d.device_token_digest=?`,tokenDigest);
 if(!device||device.status!=='AUTHORIZED'||device.restaurant_status!=='ACTIVE')h.fail(401,'STAFF_DEVICE_REVOKED');
 await staffModuleOn(db,h,device.restaurant_id);
 return device;
}

export type StaffPrincipal={
 sessionId:string;restaurantId:string;staffId:string;deviceId:string;
 role:StaffRole;displayName:string;expiresAt:string;managerMfaVerified:boolean;
 permissions:Partial<Record<Permission,boolean>>;
};
/** Autorizador para P3+ (comandas, KDS, caixa). Revalida tudo a cada requisição: sem cache de permissão revogada.
 * MFA gerencial é vinculado à sessão, nunca inferido do PIN ou aparelho. */
export async function verticeStaffAuth(req:Request,db:Database,h:StaffHelpers,csrfHeader='x-csrf-token'):Promise<StaffPrincipal>{
 const jar=h.cookies(req);
 const token=jar[STAFF_SESSION_COOKIE],deviceToken=jar[STAFF_DEVICE_COOKIE];
 if(!token)h.fail(401,'STAFF_AUTH_REQUIRED');
 if(!deviceToken)h.fail(401,'STAFF_DEVICE_REQUIRED');
 const row=await h.one(db,`SELECT s.id,s.restaurant_id,s.staff_id,s.device_id,s.expires_at,s.revoked_at,
  m.display_name,m.role,m.status AS staff_status,d.status AS device_status,d.device_token_digest,
  r.status AS restaurant_status
  FROM vertice_staff_sessions s
  JOIN vertice_staff_members m ON m.id=s.staff_id AND m.restaurant_id=s.restaurant_id
  JOIN vertice_staff_devices d ON d.id=s.device_id AND d.restaurant_id=s.restaurant_id
  JOIN restaurants r ON r.id=s.restaurant_id
  WHERE s.token_digest=?`,await h.digest(token));
 if(!row||row.revoked_at||row.expires_at<=h.now()||row.staff_status!=='ACTIVE'||
    row.device_status!=='AUTHORIZED'||row.restaurant_status!=='ACTIVE')h.fail(401,'STAFF_SESSION_EXPIRED');
 // A sessão só vale no aparelho em que foi aberta.
 if(row.device_token_digest!==await h.digest(deviceToken))h.fail(401,'STAFF_SESSION_EXPIRED');
 await staffModuleOn(db,h,row.restaurant_id);
 if(!await csrfAllowed(req,'staff-session',token,h.digest,csrfHeader))h.fail(403,'CSRF_FAILED');
 const [grants,overrides]=await Promise.all([
  h.all(db,'SELECT permission,allowed FROM vertice_role_grants WHERE restaurant_id=? AND role=?',row.restaurant_id,row.role),
  h.all(db,'SELECT permission,allowed FROM vertice_staff_overrides WHERE restaurant_id=? AND staff_id=?',row.restaurant_id,row.staff_id)
 ]);
 return {sessionId:row.id,restaurantId:row.restaurant_id,staffId:row.staff_id,deviceId:row.device_id,
  role:row.role,displayName:row.display_name,expiresAt:row.expires_at,
  // Sem segundo fator de gerente (05/12/2026): mantido no contrato por compatibilidade.
  managerMfaVerified:row.role==='MANAGER',
  permissions:effectivePermissionOverrides(grants as any,overrides as any)};
}
export function staffMay(p:StaffPrincipal,permission:Permission):boolean{
 return canStaffPerform({role:p.role,active:true,deviceAuthorized:true,managerMfaVerified:p.managerMfaVerified,permissions:p.permissions},permission);
}
export function allowedPermissions(p:StaffPrincipal):Permission[]{
 return STAFF_PERMISSIONS.filter(x=>staffMay(p,x));
}

// O identificador do link nunca escolhe o tenant: apenas confere o tenant já autenticado.
async function operationScope(db:Database,h:StaffHelpers,rid:string,rawArea:unknown,rawSlug:unknown):Promise<OperationArea|null>{
 if(rawArea===null||rawArea===undefined)return null;
 if(!isOperationArea(rawArea)||typeof rawSlug!=='string'||!(/^[a-z0-9-]{2,80}$/).test(rawSlug))h.fail(400,'STAFF_OPERATION_INVALID');
 const restaurant=await h.one(db,'SELECT slug FROM restaurants WHERE id=?',rid);
 if(!restaurant||restaurant.slug!==rawSlug)h.fail(403,'STAFF_OPERATION_RESTAURANT_MISMATCH');
 return rawArea;
}
async function operationModules(db:Database,h:StaffHelpers,rid:string){
 return readVerticeModules(await h.one(db,MODULES_SQL,rid) as ModuleDatabaseRow|null);
}
function memberMayOperate(area:OperationArea,modules:ReturnType<typeof readVerticeModules>,member:Row,grants:Row[],overrides:Row[]){
 const permissions=effectivePermissionOverrides(grants.filter(g=>g.role===member.role) as any,overrides.filter(g=>g.staff_id===member.id) as any);
 return operationAllowed(area,modules,member.role,p=>canStaffPerform({role:member.role,active:true,deviceAuthorized:true,permissions},p));
}
async function operationGrants(db:Database,h:StaffHelpers,rid:string){
 return Promise.all([
  h.all(db,'SELECT role,permission,allowed FROM vertice_role_grants WHERE restaurant_id=?',rid),
  h.all(db,'SELECT staff_id,permission,allowed FROM vertice_staff_overrides WHERE restaurant_id=?',rid)
 ]);
}
const PORTAL_STAFF='/api/v1/restaurant/vertice/staff';
const PORTAL_DEVICES='/api/v1/restaurant/vertice/devices';
export async function handleVerticeStaffRoute(req:Request,url:URL,db:Database,env:Env,h:StaffHelpers):Promise<Response|null>{
 const path=url.pathname,m=req.method;
 const isPortal=path===PORTAL_STAFF||path.startsWith(PORTAL_STAFF+'/')||path===PORTAL_DEVICES+'/pairings'||path.startsWith(PORTAL_DEVICES+'/');
 const isStaff=path==='/api/v1/vertice/devices/pair'||path.startsWith('/api/v1/vertice/staff/');
 if(!isPortal&&!isStaff)return null;
 const ip=req.headers.get('cf-connecting-ip')||'unknown';

 // ---------- Aparelho e funcionário ----------
 if(path==='/api/v1/vertice/devices/pair'){
  if(m!=='POST')h.fail(405,'METHOD_NOT_ALLOWED');
  const body=await h.readBody(req);
  const slug=typeof body.restaurantSlug==='string'?body.restaurantSlug.trim().toLowerCase():'';
  await h.throttle(db,'vertice-device-pair',`${ip}:${slug}`,10,15*60_000);
  const code=normalizePairingCode(body.code);
  if(!code||!/^[a-z0-9-]{2,80}$/.test(slug))h.fail(400,'PAIRING_INVALID');
  const at=h.now();
  const pairing=await h.one(db,`SELECT p.id,p.restaurant_id FROM vertice_device_pairings p JOIN restaurants r ON r.id=p.restaurant_id
   WHERE p.code_digest=? AND r.slug=? AND r.status='ACTIVE' AND p.consumed_at IS NULL AND p.expires_at>?`,
   await h.digest('vdp:'+code),slug,at);
  if(!pairing)h.fail(400,'PAIRING_INVALID');
  await staffModuleOn(db,h,pairing.restaurant_id);
  const deviceId=uuid('vsd_'),deviceToken=h.randomToken(),rid=pairing.restaurant_id;
  const rs=await db.batch([
   db.prepare(`INSERT INTO vertice_staff_devices(id,restaurant_id,device_token_digest,label,authorized_at)
    SELECT ?,restaurant_id,?,label,? FROM vertice_device_pairings WHERE id=? AND restaurant_id=? AND consumed_at IS NULL AND expires_at>?`)
    .bind(deviceId,await h.digest(deviceToken),at,pairing.id,rid,at),
   db.prepare(`UPDATE vertice_device_pairings SET consumed_at=?,device_id=? WHERE id=? AND restaurant_id=? AND consumed_at IS NULL
    AND EXISTS(SELECT 1 FROM vertice_staff_devices WHERE id=? AND restaurant_id=?)`).bind(at,deviceId,pairing.id,rid,deviceId,rid),
   audit(db,rid,'DEVICE',deviceId,'DEVICE_PAIRED','DEVICE',deviceId,at,
    'EXISTS(SELECT 1 FROM vertice_staff_devices WHERE id=? AND restaurant_id=?)',[deviceId,rid])
  ]);
  if(!changed(rs[0]))h.fail(400,'PAIRING_INVALID');
  const response=h.json({deviceId},201);
  response.headers.append('Set-Cookie',staffCookie(env,STAFF_DEVICE_COOKIE,deviceToken,STAFF_DEVICE_TTL_S));
  return response;
 }
 if(path==='/api/v1/vertice/staff/roster'){
  if(m!=='GET')h.fail(405,'METHOD_NOT_ALLOWED');
  const device=await deviceAuth(req,db,h);
  const staff=await h.all(db,`SELECT id,display_name AS displayName,role FROM vertice_staff_members
   WHERE restaurant_id=? AND status='ACTIVE' ORDER BY display_name,id LIMIT ${MAX_STAFF_PER_RESTAURANT}`,device.restaurant_id);
  const area=await operationScope(db,h,device.restaurant_id,url.searchParams.get('area'),url.searchParams.get('restaurante'));
  if(!area)return h.json({staff});
  const modules=await operationModules(db,h,device.restaurant_id);
  if(!operationAvailable(area,modules))return h.json({staff:[]});
  const [grants,overrides]=await operationGrants(db,h,device.restaurant_id);
  return h.json({staff:staff.filter(member=>memberMayOperate(area,modules,member,grants,overrides))});
 }
 if(path==='/api/v1/vertice/staff/login'){
  if(m!=='POST')h.fail(405,'METHOD_NOT_ALLOWED');
  const device=await deviceAuth(req,db,h),rid=device.restaurant_id;
  await h.throttle(db,'vertice-staff-login',`${ip}:${device.id}`,20,15*60_000);
  if(!staffPepperReady(env.STAFF_PIN_PEPPER))h.fail(503,'STAFF_AUTH_NOT_CONFIGURED');
  const pepper=env.STAFF_PIN_PEPPER;
  const body=await h.readBody(req);
  const area=await operationScope(db,h,rid,body.area,body.restaurantSlug);
  const pin=typeof body.pin==='string'?body.pin:'';
  const staffId=isStaffId(body.staffId)?body.staffId:null;
  const at=h.now();
  const staff=staffId?await h.one(db,`SELECT id,role,pin_hash,failed_pin_attempts,locked_until FROM vertice_staff_members
   WHERE id=? AND restaurant_id=? AND status='ACTIVE'`,staffId,rid):null;
  if(!staff){
   // Custo equivalente ao caminho válido: não revela quais IDs existem pela latência.
   await verifyStaffPin(validStaffPin(pin)?pin:'135790',pepper,DUMMY_PIN_HASH);
   h.fail(401,'INVALID_CREDENTIALS');
  }
  if(isPinLocked(staff.locked_until,at))h.fail(423,'STAFF_PIN_LOCKED');
  if(!(await verifyStaffPin(pin,pepper,staff.pin_hash))){
   const lockUntil=new Date(Date.parse(at)+PIN_LOCK_MS).toISOString();
   // Contagem atômica no servidor: corridas não ultrapassam o limite e não reabrem bloqueio vigente.
   await db.batch([
    db.prepare(`UPDATE vertice_staff_members SET
      locked_until=CASE WHEN failed_pin_attempts+1>=? THEN ? ELSE locked_until END,
      failed_pin_attempts=CASE WHEN failed_pin_attempts+1>=? THEN 0 ELSE failed_pin_attempts+1 END
     WHERE id=? AND restaurant_id=? AND (locked_until IS NULL OR locked_until<=?)`)
     .bind(PIN_MAX_FAILURES,lockUntil,PIN_MAX_FAILURES,staff.id,rid,at),
    audit(db,rid,'DEVICE',device.id,'STAFF_PIN_FAILED','STAFF',staff.id,at),
    audit(db,rid,'SYSTEM',null,'STAFF_PIN_LOCKED','STAFF',staff.id,at,
     'EXISTS(SELECT 1 FROM vertice_staff_members WHERE id=? AND restaurant_id=? AND locked_until=?)',[staff.id,rid,lockUntil])
   ]);
   h.fail(401,'INVALID_CREDENTIALS');
  }
  if(area){
   const modules=await operationModules(db,h,rid);
   const [grants,overrides]=await operationGrants(db,h,rid);
   if(!memberMayOperate(area,modules,staff,grants,overrides))h.fail(403,'STAFF_PERMISSION_DENIED');
  }
  const token=h.randomToken(),sessionId=uuid('vss_'),expiresAt=new Date(Date.parse(at)+STAFF_SESSION_TTL_MS).toISOString();
  const rs=await db.batch([
   db.prepare(`INSERT INTO vertice_staff_sessions(id,restaurant_id,staff_id,device_id,token_digest,created_at,expires_at)
    SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM vertice_staff_members WHERE id=? AND restaurant_id=? AND status='ACTIVE'
     AND (locked_until IS NULL OR locked_until<=?) AND pin_hash=?)
    AND EXISTS(SELECT 1 FROM vertice_staff_devices WHERE id=? AND restaurant_id=? AND status='AUTHORIZED')`)
    .bind(sessionId,rid,staff.id,device.id,await h.digest(token),at,expiresAt,staff.id,rid,at,staff.pin_hash,device.id,rid),
   db.prepare(`UPDATE vertice_staff_members SET failed_pin_attempts=0 WHERE id=? AND restaurant_id=?
    AND EXISTS(SELECT 1 FROM vertice_staff_sessions WHERE id=?)`).bind(staff.id,rid,sessionId),
   audit(db,rid,'STAFF',staff.id,'STAFF_LOGIN','SESSION',sessionId,at,'EXISTS(SELECT 1 FROM vertice_staff_sessions WHERE id=?)',[sessionId])
  ]);
  if(!changed(rs[0]))h.fail(401,'INVALID_CREDENTIALS');
  const response=h.json({expiresAt},201);
  response.headers.append('Set-Cookie',staffCookie(env,STAFF_SESSION_COOKIE,token,Math.floor(STAFF_SESSION_TTL_MS/1000)));
  return response;
 }
 if(path.startsWith('/api/v1/vertice/staff/mfa/')){
  return handleStaffMfa(req,path,db,env,h,await verticeStaffAuth(req,db,h));
 }
 if(path==='/api/v1/vertice/staff/me'){
  if(m!=='GET')h.fail(405,'METHOD_NOT_ALLOWED');
  const p=await verticeStaffAuth(req,db,h);
  await operationScope(db,h,p.restaurantId,url.searchParams.get('area'),url.searchParams.get('restaurante'));
  // Só os interruptores contratados (sem dados de outros restaurantes): o painel explica o que está desligado.
  const modules=readVerticeModules(await h.one(db,MODULES_SQL,p.restaurantId) as ModuleDatabaseRow|null);
  return h.json({staffId:p.staffId,displayName:p.displayName,role:p.role,deviceId:p.deviceId,
   expiresAt:p.expiresAt,permissions:allowedPermissions(p),managerMfaVerified:p.managerMfaVerified,
   modules:{menu:modules.menu,orders:modules.orders,kds:modules.kds,billing:modules.billing,manualPrint:modules.manualPrint,loyalty:modules.loyalty},
   csrfToken:await sessionCsrfToken('staff-session',h.cookies(req)[STAFF_SESSION_COOKIE],h.digest)});
 }
 if(path==='/api/v1/vertice/staff/floor'){
  // Mesas e chamados (matriz §5: "ver mesas/chamados autorizados"). Somente leitura: atender,
  // liberar mesa e o ramo BILL continuam no painel do restaurante, sem alteração do legado.
  // Sem nomes ou telefones de clientes (minimização; a equipe recebe só o necessário).
  if(m!=='GET')h.fail(405,'METHOD_NOT_ALLOWED');
  const p=await verticeStaffAuth(req,db,h);
  if(!staffMay(p,'VIEW_TABLES'))h.fail(403,'STAFF_PERMISSION_DENIED');
  const rid=p.restaurantId;
  const tables=await h.all(db,`SELECT t.id,t.label,t.status,ts.opened_at AS openedAt,
    (SELECT COUNT(*) FROM service_requests r WHERE r.restaurant_id=t.restaurant_id AND r.table_session_id=ts.id AND r.status='PENDING' AND r.type='WAITER') AS waiterPending,
    (SELECT COUNT(*) FROM service_requests r WHERE r.restaurant_id=t.restaurant_id AND r.table_session_id=ts.id AND r.status='PENDING' AND r.type='BILL') AS billPending,
    (SELECT COUNT(*) FROM quick_requests q WHERE q.restaurant_id=t.restaurant_id AND q.table_session_id=ts.id AND q.status='PENDING') AS quickPending
    FROM tables t LEFT JOIN table_sessions ts ON ts.table_id=t.id AND ts.restaurant_id=t.restaurant_id AND ts.closed_at IS NULL
    WHERE t.restaurant_id=? AND t.service_kind='TABLE' AND t.deleted_at IS NULL ORDER BY t.label,t.id LIMIT 500`,rid);
  const service=await h.all(db,`SELECT r.id,r.type,NULL AS itemLabel,r.created_at,t.id AS tableId,t.label AS tableLabel FROM service_requests r
    JOIN table_sessions ts ON ts.id=r.table_session_id AND ts.restaurant_id=r.restaurant_id AND ts.closed_at IS NULL
    JOIN tables t ON t.id=ts.table_id AND t.restaurant_id=r.restaurant_id
    WHERE r.restaurant_id=? AND r.status='PENDING' ORDER BY r.created_at LIMIT 250`,rid);
  const quick=await h.all(db,`SELECT q.id,'QUICK' AS type,q.item_id AS itemId,q.item_label AS itemLabel,q.quantity,q.created_at,t.id AS tableId,t.label AS tableLabel FROM quick_requests q
    JOIN table_sessions ts ON ts.id=q.table_session_id AND ts.restaurant_id=q.restaurant_id AND ts.closed_at IS NULL
    JOIN tables t ON t.id=ts.table_id AND t.restaurant_id=q.restaurant_id
    WHERE q.restaurant_id=? AND q.status='PENDING' ORDER BY q.created_at LIMIT 250`,rid);
  const catalogRow=await h.one(db,'SELECT content_json FROM restaurant_quick_catalog WHERE restaurant_id=?',rid),catalog=parseQuickCatalog(catalogRow?.content_json);
  const requests=sortedOperationalRequests([...service,...quick]).slice(0,250)
   .map(r=>({id:r.id,type:r.type,itemLabel:r.itemLabel??null,quantity:Number(r.quantity)||1,createdAt:r.created_at,tableId:r.tableId,tableLabel:r.tableLabel,...callRouting(catalog,String(r.type),r.itemId)}));
  return h.json({tables:tables.map(t=>({id:t.id,label:t.label,status:t.status,occupied:!!t.openedAt,openedAt:t.openedAt??null,
   waiterPending:Number(t.waiterPending)||0,billPending:Number(t.billPending)||0,quickPending:Number(t.quickPending)||0})),
   requests,serverTime:h.now()});
 }
 if(path==='/api/v1/vertice/staff/logout'){
  if(m!=='POST')h.fail(405,'METHOD_NOT_ALLOWED');
  const p=await verticeStaffAuth(req,db,h),at=h.now();
  await db.batch([
   db.prepare('UPDATE vertice_staff_sessions SET revoked_at=? WHERE id=? AND restaurant_id=? AND revoked_at IS NULL').bind(at,p.sessionId,p.restaurantId),
   audit(db,p.restaurantId,'STAFF',p.staffId,'STAFF_LOGOUT','SESSION',p.sessionId,at)
  ]);
  h.notifyRevocation?.(p.restaurantId);
  const response=new Response(null,{status:204});
  response.headers.append('Set-Cookie',staffCookie(env,STAFF_SESSION_COOKIE,'',0));
  return response;
 }
 // ---------- Gerente logado no /equipe: cadastro da equipe e dos aparelhos ----------
 // 05/12/2026 (decisão do proprietário): o gerente administra a equipe pelo próprio /equipe, sem segundo fator
 // e sem depender do painel do restaurante aberto no mesmo navegador.
 const teamOp=matchTeamOp(path,m,'/api/v1/vertice/staff/team','/api/v1/vertice/staff/pairings','/api/v1/vertice/staff/devices');
 if(teamOp){
  const p=await verticeStaffAuth(req,db,h);
  if(!staffMay(p,'MANAGE_STAFF'))h.fail(403,'STAFF_PERMISSION_DENIED');
  const rid=p.restaurantId;
  return runTeamOp(req,db,env,h,teamOp,{rid,kind:'MANAGER',selfStaffId:p.staffId,selfDeviceId:p.deviceId,
   authorize:staffAuthorizer(db,rid,'STAFF',p.staffId,at=>staffWriteGuard(p,'MANAGE_STAFF',at)),
   // Identificador público do restaurante para o botão "Copiar link do /equipe" (07/12/2026); não é segredo.
   extra:async()=>({restaurantSlug:(await h.one(db,'SELECT slug FROM restaurants WHERE id=?',rid))?.slug??null})});
 }
 if(isStaff)h.fail(404,'NOT_FOUND');

 // ---------- Portal do restaurante: gestão da equipe e dos aparelhos com o login do restaurante ----------
 const auth=await h.restaurantAuth(req,db),rid=auth.restaurant_id as string;
 await staffModuleOn(db,h,rid);
 const portalToken=h.cookies(req).tooru_rest;
 if(!await csrfAllowed(req,'restaurant-staff-management',portalToken,h.digest))h.fail(403,'CSRF_FAILED');
 const op=matchTeamOp(path,m,PORTAL_STAFF,PORTAL_DEVICES+'/pairings',PORTAL_DEVICES);
 if(!op)h.fail(405,'METHOD_NOT_ALLOWED');
 // A autorização é registrada como marcador único na MESMA transação das mutações (portal, restaurante e módulo).
 return runTeamOp(req,db,env,h,op,{rid,kind:'RESTAURANT',
  authorize:staffAuthorizer(db,rid,'RESTAURANT',auth.id,at=>({sql:`EXISTS(SELECT 1 FROM auth_sessions a JOIN restaurants r ON r.id=a.restaurant_id
   JOIN vertice_restaurant_modules v ON v.restaurant_id=r.id
   WHERE a.id=? AND a.restaurant_id=? AND a.revoked_at IS NULL AND a.expires_at>? AND r.status='ACTIVE' AND v.staff_enabled=1)`,args:[auth.id,rid,at]})),
  extra:async()=>({restaurantSlug:(await h.one(db,'SELECT slug FROM restaurants WHERE id=?',rid))?.slug??null,csrfToken:await sessionCsrfToken('restaurant-staff-management',portalToken,h.digest)})});
}

type TeamOp={op:'list'|'create'|'patch'|'pin'|'pair'|'revoke';id?:string};
function matchTeamOp(path:string,m:string,staffBase:string,pairingsPath:string,devicesBase:string):TeamOp|null{
 if(path===staffBase)return m==='GET'?{op:'list'}:m==='POST'?{op:'create'}:null;
 if(path===pairingsPath)return m==='POST'?{op:'pair'}:null;
 if(path.startsWith(staffBase+'/')){
  const x=path.slice(staffBase.length+1).match(/^(vst_[a-f0-9-]{16,64})(\/pin)?$/);
  if(!x)return null;
  if(!x[2]&&m==='PATCH')return {op:'patch',id:x[1]};
  if(x[2]&&m==='POST')return {op:'pin',id:x[1]};
  return null;
 }
 if(path.startsWith(devicesBase+'/')){
  const x=path.slice(devicesBase.length+1).match(/^(vsd_[a-f0-9-]{16,64})\/revoke$/);
  return x&&m==='POST'?{op:'revoke',id:x[1]}:null;
 }
 return null;
}
type Proof={statements:Prepared[];sql:string;args:unknown[]};
type Authorizer=(at:string,action:string,targetType:'STAFF'|'DEVICE'|'PAIRING',targetId:string,condition?:string,args?:unknown[])=>Proof;
type TeamContext={rid:string;kind:'RESTAURANT'|'MANAGER'|'ADMIN';selfStaffId?:string;selfDeviceId?:string;
 authorize:Authorizer;extra:()=>Promise<Record<string,unknown>>};
/** Marcador de auditoria em vertice_staff_audit condicionado à autorização revalidada na escrita. */
function staffAuthorizer(db:Database,rid:string,actorType:'RESTAURANT'|'STAFF'|'SYSTEM',actorRef:string,guard:(at:string)=>{sql:string;args:unknown[]}):Authorizer{
 return (at,action,targetType,targetId,condition='1=1',args=[])=>{
  const id=uuid('vsa_'),g=guard(at);
  return {statements:[db.prepare(`INSERT INTO vertice_staff_audit(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at)
   SELECT ?,?,?,?,?,?,?,? WHERE (${g.sql}) AND (${condition})`).bind(id,rid,actorType,actorRef,action,targetType,targetId,at,...g.args,...args)],
   sql:'EXISTS(SELECT 1 FROM vertice_staff_audit WHERE id=? AND restaurant_id=?)',args:[id,rid]};
 };
}
async function runTeamOp(req:Request,db:Database,env:Env,h:StaffHelpers,op:TeamOp,ctx:TeamContext):Promise<Response>{
 const {rid,authorize}=ctx,admin=ctx.kind==='ADMIN';
 // A TOORU (Admin) só cria e mantém o acesso da gerência; o restante da equipe é do restaurante.
 const managerOnly=admin?" AND role='MANAGER'":"";
 if(op.op==='list'){
  const at=h.now();
  const [staff,devices]=await Promise.all([
   h.all(db,`SELECT id,display_name AS displayName,role,status,revision,locked_until AS lockedUntil,created_at AS createdAt,updated_at AS updatedAt
    FROM vertice_staff_members WHERE restaurant_id=?${managerOnly} ORDER BY status,display_name,id LIMIT ${MAX_STAFF_PER_RESTAURANT}`,rid),
   admin?Promise.resolve([]):h.all(db,`SELECT id,label,status,authorized_at AS authorizedAt,revoked_at AS revokedAt FROM vertice_staff_devices
    WHERE restaurant_id=? ORDER BY status,authorized_at DESC LIMIT 200`,rid)
  ]);
  return h.json({staff:staff.map(s=>({...s,locked:isPinLocked(s.lockedUntil,at)})),devices,
   managerRequired:false,canManage:true,...await ctx.extra()});
 }
 if(op.op==='create'){
  if(!staffPepperReady(env.STAFF_PIN_PEPPER))h.fail(503,'STAFF_AUTH_NOT_CONFIGURED');
  const input=normalizeNewStaff(await h.readBody(req));
  if(!input||admin&&input.role!=='MANAGER')h.fail(422,'INVALID_STAFF');
  const salt=crypto.getRandomValues(new Uint8Array(16)),pinHash=await createStaffPinHash(input.pin,env.STAFF_PIN_PEPPER,salt);
  if(!pinHash)h.fail(422,'INVALID_STAFF');
  const id=uuid('vst_'),at=h.now();
  const proof=authorize(at,'STAFF_CREATED','STAFF',id,'(SELECT COUNT(*) FROM vertice_staff_members WHERE restaurant_id=?)<?',[rid,MAX_STAFF_PER_RESTAURANT]);
  const rs=await db.batch([...proof.statements,
   db.prepare(`INSERT INTO vertice_staff_members(id,restaurant_id,display_name,role,pin_hash,pin_salt,created_at,updated_at)
    SELECT ?,?,?,?,?,?,?,? WHERE ${proof.sql}`).bind(id,rid,input.displayName,input.role,pinHash,b64url(salt),at,at,...proof.args)
  ]);
  if(!changed(rs[proof.statements.length]))h.fail(409,'STAFF_WRITE_CONFLICT');
  return h.json({id,displayName:input.displayName,role:input.role,status:'ACTIVE',revision:1},201);
 }
 if(op.op==='patch'&&op.id){
  const id=op.id,patch=normalizeStaffPatch(await h.readBody(req));
  if(!patch||admin&&patch.role!==undefined&&patch.role!=='MANAGER')h.fail(422,'INVALID_STAFF');
  if(ctx.selfStaffId===id&&(patch.status==='DISABLED'||patch.role!==undefined&&patch.role!=='MANAGER'))h.fail(409,'STAFF_MANAGER_SELF_LOCKOUT');
  const at=h.now(),next=patch.revision+1;
  const proof=authorize(at,patch.status==='DISABLED'?'STAFF_DISABLED':'STAFF_UPDATED','STAFF',id,
    `EXISTS(SELECT 1 FROM vertice_staff_members WHERE id=? AND restaurant_id=? AND revision=?${managerOnly})`,[id,rid,patch.revision]);
  const rs=await db.batch([...proof.statements,
   db.prepare(`UPDATE vertice_staff_members SET display_name=COALESCE(?,display_name),role=COALESCE(?,role),
     status=COALESCE(?,status),revision=revision+1,updated_at=? WHERE id=? AND restaurant_id=? AND revision=? AND ${proof.sql}`)
    .bind(patch.displayName??null,patch.role??null,patch.status??null,at,id,rid,patch.revision,...proof.args),
   db.prepare(`UPDATE vertice_staff_sessions SET revoked_at=? WHERE restaurant_id=? AND staff_id=? AND revoked_at IS NULL
    AND ${proof.sql} AND EXISTS(SELECT 1 FROM vertice_staff_members WHERE id=? AND restaurant_id=? AND revision=? AND (status='DISABLED' OR ?=1))`)
    .bind(at,rid,id,...proof.args,id,rid,next,patch.role!==undefined?1:0)
  ]);
  if(!changed(rs[proof.statements.length]))h.fail(409,'STAFF_REVISION_CONFLICT');
  if(changed(rs[proof.statements.length+1]))h.notifyRevocation?.(rid);
  return h.json(await h.one(db,'SELECT id,display_name AS displayName,role,status,revision FROM vertice_staff_members WHERE id=? AND restaurant_id=?',id,rid));
 }
 if(op.op==='pin'&&op.id){
  if(!staffPepperReady(env.STAFF_PIN_PEPPER))h.fail(503,'STAFF_AUTH_NOT_CONFIGURED');
  const id=op.id,body=await h.readBody(req);
  if(!validStaffPin(body.pin)||!Number.isSafeInteger(body.revision)||body.revision<1)h.fail(422,'INVALID_PIN');
  const salt=crypto.getRandomValues(new Uint8Array(16)),pinHash=await createStaffPinHash(body.pin,env.STAFF_PIN_PEPPER,salt);
  if(!pinHash)h.fail(422,'INVALID_PIN');
  const at=h.now(),next=body.revision+1;
  const proof=authorize(at,'STAFF_PIN_RESET','STAFF',id,
   `EXISTS(SELECT 1 FROM vertice_staff_members WHERE id=? AND restaurant_id=? AND revision=?${managerOnly})`,[id,rid,body.revision]);
  const rs=await db.batch([...proof.statements,
   db.prepare(`UPDATE vertice_staff_members SET pin_hash=?,pin_salt=?,failed_pin_attempts=0,locked_until=NULL,
     revision=revision+1,updated_at=? WHERE id=? AND restaurant_id=? AND revision=? AND ${proof.sql}`)
    .bind(pinHash,b64url(salt),at,id,rid,body.revision,...proof.args),
   db.prepare(`UPDATE vertice_staff_sessions SET revoked_at=? WHERE restaurant_id=? AND staff_id=? AND revoked_at IS NULL AND ${proof.sql}`)
    .bind(at,rid,id,...proof.args)
  ]);
  if(!changed(rs[proof.statements.length]))h.fail(409,'STAFF_REVISION_CONFLICT');
  h.notifyRevocation?.(rid);
  return h.json({id,revision:next});
 }
 if(op.op==='pair'){
  await staffModuleOn(db,h,rid);
  await h.throttle(db,'vertice-pairing-create',rid,10,15*60_000);
  const body=await h.readBody(req),label=normalizeLabel(body.label,2,80);
  if(!label)h.fail(422,'INVALID_DEVICE_LABEL');
  const code=createPairingCode(),id=uuid('vdp_'),at=h.now(),expiresAt=new Date(Date.parse(at)+PAIRING_TTL_MS).toISOString();
  const proof=authorize(at,'DEVICE_PAIRING_CREATED','PAIRING',id);
  const rs=await db.batch([...proof.statements,
   db.prepare(`INSERT INTO vertice_device_pairings(id,restaurant_id,code_digest,label,created_at,expires_at) SELECT ?,?,?,?,?,? WHERE ${proof.sql}`)
    .bind(id,rid,await h.digest('vdp:'+code),label,at,expiresAt,...proof.args)
  ]);
  if(!changed(rs[proof.statements.length]))h.fail(409,'STAFF_WRITE_CONFLICT');
  const restaurant=await h.one(db,'SELECT slug FROM restaurants WHERE id=?',rid);
  return h.json({pairingId:id,code,label,expiresAt,restaurantSlug:restaurant?.slug??null},201);
 }
 if(op.op==='revoke'&&op.id&&!admin){
  const id=op.id;
  if(!isDeviceId(id))h.fail(422,'INVALID_DEVICE');
  if(ctx.selfDeviceId===id)h.fail(409,'STAFF_MANAGER_SELF_LOCKOUT');
  const at=h.now(),proof=authorize(at,'DEVICE_REVOKED','DEVICE',id,
   "EXISTS(SELECT 1 FROM vertice_staff_devices WHERE id=? AND restaurant_id=? AND status='AUTHORIZED')",[id,rid]);
  const rs=await db.batch([...proof.statements,
   db.prepare(`UPDATE vertice_staff_devices SET status='REVOKED',revoked_at=? WHERE id=? AND restaurant_id=? AND status='AUTHORIZED' AND ${proof.sql}`).bind(at,id,rid,...proof.args),
   db.prepare(`UPDATE vertice_staff_sessions SET revoked_at=? WHERE restaurant_id=? AND device_id=? AND revoked_at IS NULL AND ${proof.sql}`).bind(at,rid,id,...proof.args)
  ]);
  if(!changed(rs[proof.statements.length]))h.fail(404,'DEVICE_NOT_ACTIVE');
  h.notifyRevocation?.(rid);
  return new Response(null,{status:204});
 }
 return h.fail(405,'METHOD_NOT_ALLOWED');
}

/** TOORU (Admin com MFA): cria e mantém o acesso da gerência de um restaurante e gera o código do primeiro aparelho.
 * 05/12/2026 (decisão do proprietário). Auditoria dupla: marcador em vertice_staff_audit (ator SYSTEM, referência do admin)
 * e registro ADMIN em audit_logs, ambos na mesma transação e condicionados à sessão admin com MFA. */
export async function handleAdminVerticeTeam(req:Request,rid:string,subpath:string,db:Database,env:Env,admin:{id:string;admin_id:string},h:StaffHelpers):Promise<Response>{
 const token=h.cookies(req).tooru_admin;
 if(!await csrfAllowed(req,'admin-vertice-team',token,h.digest))return h.fail(403,'CSRF_FAILED');
 const restaurant=await h.one(db,'SELECT id,slug,status FROM restaurants WHERE id=? AND deleted_at IS NULL',rid);
 if(!restaurant)return h.fail(404,'RESTAURANT_NOT_FOUND');
 const base='/team',op=matchTeamOp(subpath,req.method,base,'/pairings','/devices');
 if(!op||op.op==='revoke')return h.fail(405,'METHOD_NOT_ALLOWED');
 const adminGuard=(at:string)=>({sql:`EXISTS(SELECT 1 FROM admin_sessions s JOIN admin_accounts a ON a.id=s.admin_id
  WHERE s.id=? AND s.admin_id=? AND s.revoked_at IS NULL AND s.expires_at>? AND s.mfa_verified=1 AND a.status='ACTIVE')
  AND EXISTS(SELECT 1 FROM restaurants WHERE id=? AND deleted_at IS NULL)`,args:[admin.id,admin.admin_id,at,rid]});
 const staffMarker=staffAuthorizer(db,rid,'SYSTEM',admin.admin_id,adminGuard);
 const authorize:Authorizer=(at,action,targetType,targetId,condition='1=1',args=[])=>{
  const first=staffMarker(at,action,targetType,targetId,condition,args);
  const id=uuid('aud_');
  // O segundo marcador (audit_logs) depende do primeiro: a mutação só ocorre com os dois registrados.
  const adminLog=db.prepare(`INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at)
   SELECT ?,?,'ADMIN',?,?,?,?,? WHERE ${first.sql}`).bind(id,rid,admin.admin_id,'VERTICE_'+action,targetType,targetId,at,...first.args);
  return {statements:[...first.statements,adminLog],sql:first.sql+' AND EXISTS(SELECT 1 FROM audit_logs WHERE id=? AND restaurant_id=?)',args:[...first.args,id,rid]};
 };
 return runTeamOp(req,db,env,h,op,{rid,kind:'ADMIN',authorize,
  extra:async()=>({restaurantSlug:restaurant.slug,csrfToken:await sessionCsrfToken('admin-vertice-team',token,h.digest)})});
}
