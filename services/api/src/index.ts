import {originAllowed} from './auth/requestSecurity';
import {RestaurantHub,revalidateRestaurantSockets} from './hub';
import {getCapacitySnapshot} from './platformCapacity';
import {BodyReadError,parseBoundedJson} from './body';
import {ADMIN_OVERVIEW_SQL,adminOverviewDayWindow,overviewCounts} from './adminOverview';
import {ADMIN_TENANT_LINKS_SQL,tenantLinkStatus,type TenantLinkStatus} from './adminSystemStatus';
import {ADMIN_CATALOG_COUNT_SQL,ADMIN_CATALOG_ROWS_SQL,adminCatalogFilters,adminCatalogTotal} from './adminCatalog';
import {validOperatorPassword} from './operatorPassword';
import {emptyGuestContent,normalizeGuestContent,parseGuestContent,publicGuestInfo} from './guestContent';
import {normalizeSatisfaction,summarizeSatisfaction} from './satisfaction';
import {INDICATOR_QUICK_MINUTES,INDICATOR_WAITLIST_HOURS,indicatorSince,localHourHistogram,parseIndicatorPeriod,percent,rankedLabels,roundMinutes} from './indicators';
import {WAITLIST_ACTIONS,WAITLIST_KEEP_DAYS,WAITLIST_MAX_ACTIVE,normalizeWaitlistJoin,waitlistWhatsapp,type WaitlistAction} from './waitlist';
import {activeCampaigns,interestLabel,isCampaignActive,normalizeCampaigns,parseCampaigns} from './campaigns';
import {DEFAULT_QUICK_ITEMS,callRouting,normalizeQuickCatalog,parseQuickCatalog,publicQuickItems,quickRequestTarget,sortedOperationalRequests,QUICK_MAX_QUANTITY} from './quickCatalog';
import {DEFAULT_NFC_BUTTON_ORDER,normalizeNfcButtonOrder,parseNfcButtonOrder} from './nfcButtonOrder';
import {eligibleAfterBillClose,normalizeGoogleReviewSettings,parseGoogleReviewSettings} from './googleReview';
import {normalizeTooruContactSettings,parseTooruContactSettings,publicTooruContactUrl} from './tooruContact';
import {canPurge, clientSessionRevocationCode, csvRows, immutableTagUrl, monthKey, purgeCutoff, safeMonth} from './domain';
import {publicMenuSelection,validPublicMenuMode} from './publicMenuMode';
import {DEFAULT_BRAND,normalizedColor,validBrandColors,validBrandUrl,validWelcomeMessage,validWelcomeSubtitle,validTimezone} from './branding';
import {createRecoveryCodes,decryptTotp,digest,hashPassword,normalizeRecoveryCode,randomId,randomToken,verifyPassword,verifyTotp} from './crypto';
import {cleanupInactiveSessions} from './privacyRetention';
import {createMfaSetup,readMfaSetup,encryptAdminTotp} from './adminMfaSetup';
import {handleCustomerRoute} from './customerRoutes';
import {handleAdminModules} from './routes/verticeAdminModules';
import {handleAdminClientTheme} from './routes/clientThemeAdmin';
import {parseClientTheme} from './clientTheme';
import {handleVerticeCatalogRoute} from './verticeCatalogRoutes';
import {handleVerticeFinanceRoute} from './routes/verticeFinanceRoutes';
import {handleManagerRelease} from './routes/verticeManagerRelease';
import {archiveOldSales} from './domain/verticePdvArchive';
import {archiveOldShift} from './domain/verticePdvShiftArchive';
import {materializeDailySummary} from './domain/verticeCashHistory';
import {handleVerticePrintRoute} from './routes/verticePrintRoutes';
import {handleVerticeKitchenRoute} from './routes/verticeKitchenRoutes';
import {handleVerticeStaffCalls} from './routes/verticeStaffCalls';
import {handleVerticeOperationControls} from './routes/verticeOperationControls';
import {handleVerticeOrderRoute} from './routes/verticeOrderRoutes';
import {handleVerticeClubRoute,expireClubPoints} from './routes/verticeClubRoutes';
import {handleVerticeStaffRoute,handleAdminVerticeTeam,verticeStaffAuth,staffMay} from './verticeStaffRoutes';
import {customerCollectionReady} from './customerIdentity';
import {cleanupInactiveCustomers} from './customerLifecycle';
import {loadDashboardCustomerNames} from './customerDashboardNames';
import {ADMIN_MAINTENANCE_SQL,ADMIN_PENDING_OUTBOX_SQL,maintenanceState,queueState,runWithMaintenanceHeartbeat} from './operationalHealth';
import type {Database,Env,Prepared} from './platform';

export {RestaurantHub};

type Row=Record<string,any>;
type ExecutionContextLike={waitUntil(promise:Promise<unknown>):void};
const now=()=>new Date().toISOString();
const isValidUrl=(value:unknown)=>{try{const u=new URL(String(value));return u.protocol==='https:';}catch{return false;}};
class HttpError extends Error{constructor(public status:number,public code:string,message?:string){super(message??code);}}
function fail(status:number,code:string,message?:string):never{throw new HttpError(status,code,message);}
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY'}});
const readBody=async(r:Request)=>{try{return await parseBoundedJson(r);}catch(e){if(e instanceof BodyReadError)fail(e.status,e.code);throw e;}};
const one=async(db:Database,sql:string,...args:unknown[]):Promise<Row|null>=>db.prepare(sql).bind(...args).first<Row>();
const all=async(db:Database,sql:string,...args:unknown[]):Promise<Row[]>=> (await db.prepare(sql).bind(...args).all<Row>()).results;
const exec=async(db:Database,sql:string,...args:unknown[])=>db.prepare(sql).bind(...args).run();
const changes=(r:{meta?:{changes?:number}})=>r.meta?.changes??0;
const today=()=>Date.now();
const cookies=(r:Request)=>Object.fromEntries((r.headers.get('cookie')||'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>{const at=x.indexOf('=');return [x.slice(0,at),x.slice(at+1)];}));
const cookie=(env:Env,name:string,value:string,maxAge:number)=>`${name}=${value}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${env.ENVIRONMENT!=='development'?'; Secure':''}`;
const noCookie=(env:Env,name:string)=>cookie(env,name,'',0);
const withCookie=(response:Response,value:string)=>{response.headers.append('Set-Cookie',value);return response;};
const checkOrigin=(r:Request,env:Env)=>{
 if(!originAllowed(r,env.APP_ORIGIN,env.ENVIRONMENT==='development'))fail(403,'ORIGIN_REJECTED');
};
async function throttle(db:Database,scope:string,identifier:string,limit:number,windowMs:number){
 const key=await digest(identifier);const window=new Date(Math.floor(today()/windowMs)*windowMs).toISOString();
 await exec(db,`INSERT INTO security_rate_limits(scope,key_digest,window_start,attempts) VALUES(?,?,?,1)
 ON CONFLICT(scope,key_digest) DO UPDATE SET attempts=CASE WHEN window_start=excluded.window_start THEN attempts+1 ELSE 1 END,window_start=excluded.window_start`,scope,key,window);
 const row=await one(db,'SELECT attempts FROM security_rate_limits WHERE scope=? AND key_digest=?',scope,key);
 if(Number(row?.attempts)>limit)fail(429,'RATE_LIMITED');
}
/** Limitação aproximada na borda evita escrita D1 por tentativa pública.
 * Se não houver binding ou ele falhar, usa a proteção persistente no D1.
 * Operações críticas de login/MFA continuam com controle persistente. */
async function throttlePublic(env:Env,db:Database,scope:'tag-open'|'client-requests',identifier:string,limit:number,windowMs:number){
 const limiter=scope==='tag-open'?env.TAG_OPEN_LIMIT:env.CLIENT_REQUEST_LIMIT;
 if(limiter){
  try{
   const result=await limiter.limit({key:await digest(`${scope}:${identifier}`)});
   if(!result.success)fail(429,'RATE_LIMITED');
   return;
  }catch(e){if(e instanceof HttpError)throw e; /* degrada com segurança para D1 */}
 }
 await throttle(db,scope,identifier,limit,windowMs);
}
async function clientAuth(req:Request,db:Database,publicTagId?:string){
 const token=cookies(req).tooru_client;if(!token)fail(401,'CLIENT_SESSION_REQUIRED');
 const row=await one(db,`SELECT cs.*,cs.access_epoch AS session_epoch,ts.table_id,ts.opened_at,ts.closed_at,ts.close_reason AS table_close_reason,t.access_epoch AS table_epoch,t.label AS table_label,t.status AS table_status,
 r.status AS restaurant_status,r.timezone,n.status AS session_tag_status,n.retired_at AS session_tag_retired_at,n.access_epoch AS current_tag_epoch FROM client_sessions cs
 JOIN table_sessions ts ON ts.id=cs.table_session_id AND ts.restaurant_id=cs.restaurant_id
 JOIN tables t ON t.id=ts.table_id AND t.restaurant_id=cs.restaurant_id
 JOIN restaurants r ON r.id=cs.restaurant_id
 LEFT JOIN nfc_tags n ON n.id=cs.nfc_tag_id AND n.restaurant_id=cs.restaurant_id AND n.table_id=ts.table_id WHERE cs.token_digest=?`,await digest(token));
 if(!row)fail(410,'CLIENT_SESSION_REVOKED');
 if(row.nfc_tag_id && (row.session_tag_status!=='ACTIVE'||row.session_tag_retired_at||row.tag_access_epoch!==row.current_tag_epoch))fail(410,'CLIENT_SESSION_TAG_BLOCKED');
 if(row.revoked_at||row.closed_at||row.session_epoch!==row.table_epoch||row.table_status!=='ACTIVE'||row.restaurant_status!=='ACTIVE')
  fail(410,clientSessionRevocationCode(row.table_close_reason));
 // Cookies são compartilhados entre abas: jamais permitir que uma aba da Mesa A envie pedidos para a Mesa B.
 if(publicTagId){
  const tag=await one(db,`SELECT n.id FROM nfc_tags n WHERE n.public_tag_id=? AND n.table_id=? AND n.restaurant_id=? AND n.status='ACTIVE' AND n.retired_at IS NULL`,publicTagId,row.table_id,row.restaurant_id);
  if(row.nfc_tag_id&&tag?.id!==row.nfc_tag_id)fail(409,'CLIENT_TABLE_MISMATCH');
  if(!tag)fail(409,'CLIENT_TABLE_MISMATCH');
 }
 return row;
}
async function restaurantAuth(req:Request,db:Database){
 const token=cookies(req).tooru_rest;if(!token)fail(401,'AUTH_REQUIRED');
 const row=await one(db,`SELECT s.id,s.restaurant_id,s.account_id,s.expires_at,s.revoked_at,r.status,r.timezone,r.name,r.logo_url,r.primary_color,r.accent_color
 FROM auth_sessions s JOIN restaurants r ON r.id=s.restaurant_id WHERE s.token_digest=?`,await digest(token));
 if(!row||row.revoked_at||row.expires_at<=now()||row.status!=='ACTIVE')fail(401,'AUTH_EXPIRED');
 return row;
}
async function adminAuth(req:Request,db:Database,requireMfa=true){
 const token=cookies(req).tooru_admin;if(!token)fail(401,'AUTH_REQUIRED');
 const row=await one(db,`SELECT s.id,s.admin_id,s.mfa_verified,s.expires_at,s.revoked_at,a.status
 FROM admin_sessions s JOIN admin_accounts a ON a.id=s.admin_id WHERE s.token_digest=?`,await digest(token));
 if(!row||row.revoked_at||row.expires_at<=now()||row.status!=='ACTIVE')fail(401,'AUTH_EXPIRED');
 if(requireMfa&&!row.mfa_verified)fail(403,'MFA_REQUIRED');
 return row;
}
function newEvent(db:Database,restaurantId:string,type:string,payload:unknown,at:string,predicate='1=1',params:unknown[]=[]):Prepared[]{
 const id=randomId('evt_');
 return [
  db.prepare(`INSERT INTO restaurant_event_counters(restaurant_id,last_version)
    SELECT ?,1 WHERE (${predicate}) ON CONFLICT(restaurant_id) DO UPDATE SET last_version=last_version+1`).bind(restaurantId,...params),
  db.prepare(`INSERT INTO event_outbox(id,restaurant_id,event_type,event_version,payload,created_at)
    SELECT ?,?, ?, last_version, ?,? FROM restaurant_event_counters WHERE restaurant_id=? AND (${predicate})`).bind(id,restaurantId,type,JSON.stringify({eventId:id,restaurantId,type,occurredAt:at,payload}),at,restaurantId,...params)
 ];
}

export async function drainEvents(env:Env,restaurantId?:string){
 const entries=restaurantId
   ?await all(env.DB,'SELECT * FROM event_outbox WHERE delivered_at IS NULL AND restaurant_id=? ORDER BY created_at,event_version LIMIT 40',restaurantId)
   :await all(env.DB,'SELECT * FROM event_outbox WHERE delivered_at IS NULL ORDER BY created_at,event_version LIMIT 40');
 for(const e of entries){
   try{
     const hub=env.ROOMS.get(env.ROOMS.idFromName(e.restaurant_id));
     const parsed=JSON.parse(e.payload);parsed.version=e.event_version;
     const sent=await hub.fetch('https://internal/broadcast',{method:'POST',body:JSON.stringify(parsed)});
     if(!sent.ok)throw Error('websocket unavailable');
     await exec(env.DB,'UPDATE event_outbox SET delivered_at=?,attempts=attempts+1 WHERE id=? AND delivered_at IS NULL',now(),e.id);
   }catch{await exec(env.DB,'UPDATE event_outbox SET attempts=attempts+1 WHERE id=?',e.id);}
 }
}
function closeTableStatements(db:Database,restaurantId:string,tableId:string,reason:string,actor:string,at:string){
 return [
 db.prepare(`UPDATE table_sessions SET closed_at=?,close_reason=? WHERE restaurant_id=? AND table_id=? AND closed_at IS NULL`).bind(at,reason,restaurantId,tableId),
 db.prepare(`UPDATE service_requests SET status='CLOSED',closed_at=?,close_reason=? WHERE restaurant_id=? AND status='PENDING'
 AND table_session_id IN(SELECT id FROM table_sessions WHERE restaurant_id=? AND table_id=? AND closed_at=? AND close_reason=?)`).bind(at,reason,restaurantId,restaurantId,tableId,at,reason),
 db.prepare(`INSERT INTO request_events(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref)
 SELECT 'rev_'||lower(hex(randomblob(16))),restaurant_id,id,'CLOSED',?,'SYSTEM',? FROM service_requests
 WHERE restaurant_id=? AND status='CLOSED' AND closed_at=? AND close_reason=? AND table_session_id IN
 (SELECT id FROM table_sessions WHERE restaurant_id=? AND table_id=?)`).bind(at,reason,restaurantId,at,reason,restaurantId,tableId),
 db.prepare(`UPDATE quick_requests SET status='CLOSED',closed_at=?,close_reason=? WHERE restaurant_id=? AND status='PENDING'
 AND table_session_id IN(SELECT id FROM table_sessions WHERE restaurant_id=? AND table_id=? AND closed_at=? AND close_reason=?)`)
 .bind(at,reason,restaurantId,restaurantId,tableId,at,reason),
 db.prepare(`INSERT INTO quick_request_events(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref)
 SELECT 'qev_'||lower(hex(randomblob(16))),restaurant_id,id,'CLOSED',?,'SYSTEM',? FROM quick_requests
 WHERE restaurant_id=? AND status='CLOSED' AND closed_at=? AND close_reason=? AND table_session_id IN
 (SELECT id FROM table_sessions WHERE restaurant_id=? AND table_id=?)`).bind(at,reason,restaurantId,at,reason,restaurantId,tableId),
 db.prepare(`UPDATE client_sessions SET revoked_at=? WHERE revoked_at IS NULL AND restaurant_id=? AND table_session_id IN
 (SELECT id FROM table_sessions WHERE restaurant_id=? AND table_id=? AND closed_at=? AND close_reason=?)`).bind(at,restaurantId,restaurantId,tableId,at,reason),
 db.prepare(`INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at)
 SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM table_sessions WHERE restaurant_id=? AND table_id=? AND closed_at=? AND close_reason=?)`)
 .bind(randomId('aud_'),restaurantId,actor.startsWith('admin_')?'ADMIN':'RESTAURANT',actor,reason,'TABLE',tableId,at,restaurantId,tableId,at,reason),
 ...newEvent(db,restaurantId,'sync.required',{tableId,reason},at,
   'EXISTS(SELECT 1 FROM table_sessions WHERE restaurant_id=? AND table_id=? AND closed_at=? AND close_reason=?)',[restaurantId,tableId,at,reason])
 ];
}
async function route(req:Request,env:Env,ctx:ExecutionContextLike){
 const url=new URL(req.url),p=url.pathname,m=req.method,db=env.DB;
 checkOrigin(req,env);
 // Revalidação best-effort em background, após a gravação. D1 continua sendo a autoridade.
 const notifyRevocation=(rid:string)=>ctx.waitUntil(revalidateRestaurantSockets(env,rid));
 // X-Forwarded-For é informável pelo cliente e não pode contornar os limites de tentativa.
 // Sem IP atribuído pela borda Cloudflare, usar bucket conservador comum.
 const ip=req.headers.get('cf-connecting-ip')||'unknown';
 const managerRelease=await handleManagerRelease(req,url,db,env,{restaurantAuth,one,all,readBody,fail,json,now,throttle,digest,randomToken,cookies,newEvent,notifyRevocation,notify:(rid:string)=>ctx.waitUntil(drainEvents(env,rid))});
 if(managerRelease)return managerRelease;
 // P0/P1: catálogo modular, OFF por padrão; não interfere no NFC/chamados legados.
 const vertice=await handleVerticeCatalogRoute(req,url,db,{
   auth:restaurantAuth,restaurantAuth,one,all,readBody,fail,json,now,newEvent,cookies,digest,throttle,randomToken,
   notify:(restaurantId:string)=>ctx.waitUntil(drainEvents(env,restaurantId))
 });
 if(vertice)return vertice;
 // Clube de Benefícios (06/12/2026): módulo OFF por padrão; antes das rotas da equipe por compartilhar o prefixo /vertice/staff.
 const club=await handleVerticeClubRoute(req,url,db,env,{restaurantAuth,clientAuth,one,all,readBody,fail,json,now,throttle,digest,randomToken,cookies,randomId});
 if(club)return club;
 // P2: equipe individual (PIN + aparelho pareado), módulo staff OFF por padrão; sem efeito no legado.
 const verticeStaff=await handleVerticeStaffRoute(req,url,db,env,{
   restaurantAuth,one,all,readBody,fail,json,now,throttle,digest,randomToken,cookies,notifyRevocation
 });
 if(verticeStaff)return verticeStaff;
 const finance=await handleVerticeFinanceRoute(req,url,db,{archive:env.PDV_ARCHIVE_ENABLED==='1'?env.PDV_ARCHIVE:undefined,restaurantAuth,one,all,readBody,fail,json,now,throttle,digest,randomToken,cookies,newEvent,notify:(rid:string)=>ctx.waitUntil(drainEvents(env,rid))});
 if(finance)return finance;
 const printing=await handleVerticePrintRoute(req,url,db,{restaurantAuth,one,all,readBody,fail,json,now,throttle,digest,randomToken,cookies,newEvent,notify:(rid:string)=>ctx.waitUntil(drainEvents(env,rid))});
 if(printing)return printing;
 const kitchen=await handleVerticeKitchenRoute(req,url,db,{restaurantAuth,one,all,readBody,fail,json,now,throttle,digest,randomToken,cookies,newEvent,notify:(rid:string)=>ctx.waitUntil(drainEvents(env,rid))});
 if(kitchen)return kitchen;
 const staffCalls=await handleVerticeStaffCalls(req,url,db,{restaurantAuth,one,all,readBody,fail,json,now,throttle,digest,randomToken,cookies,newEvent,notify:(rid:string)=>ctx.waitUntil(drainEvents(env,rid))});
 if(staffCalls)return staffCalls;
 const controls=await handleVerticeOperationControls(req,url,db,{restaurantAuth,one,all,readBody,fail,json,now,throttle,digest,randomToken,cookies,newEvent,notifyRevocation,notify:(rid:string)=>ctx.waitUntil(drainEvents(env,rid))});
 if(controls)return controls;
 const verticeOrder=await handleVerticeOrderRoute(req,url,db,{restaurantAuth,clientAuth,one,all,readBody,fail,json,now,throttle,digest,randomToken,cookies,newEvent,notify:(rid:string)=>ctx.waitUntil(drainEvents(env,rid))});
 if(verticeOrder)return verticeOrder;
 if(m==='GET'&&p==='/api/v1/vertice/stream'){
  const principal=await verticeStaffAuth(req,db,{restaurantAuth,one,all,readBody,fail,json,now,throttle,digest,randomToken,cookies});
  if(!staffMay(principal,'VIEW_TABLES')&&!staffMay(principal,'VIEW_KDS'))fail(403,'STAFF_STREAM_NOT_AUTHORIZED');
  if(req.headers.get('upgrade')?.toLowerCase()!=='websocket')fail(426,'WEBSOCKET_REQUIRED');
  const origin=req.headers.get('origin');
  if(!origin||![env.APP_ORIGIN,...(env.ENVIRONMENT==='development'?['http://localhost:5173','http://127.0.0.1:5173']:[])].includes(origin))fail(403,'ORIGIN_REJECTED');
  const hub=env.ROOMS.get(env.ROOMS.idFromName(principal.restaurantId));
  return hub.fetch('https://internal/connect',{headers:{upgrade:'websocket','x-session-id':principal.sessionId,'x-restaurant-id':principal.restaurantId,'x-session-kind':'staff'}});
 }
 if(m==='GET'&&p==='/api/v1/health')return json({ok:true,version:'0.1.0',mode:env.ENVIRONMENT});

 let matched=p.match(/^\/api\/v1\/public\/tags\/([A-Za-z0-9_-]{20,100})$/);
 if(m==='GET'&&matched){
  const tag=await one(db,`SELECT n.public_tag_id,n.status AS tag_status,n.retired_at AS tag_retired_at,t.id AS table_id,t.label,t.status AS table_status,r.name,r.logo_url,r.cover_url,r.menu_url,r.public_menu_mode,r.primary_color,r.accent_color,r.welcome_message,r.welcome_subtitle,r.status AS restaurant_status,r.timezone,rc.content_json AS campaigns_json,gc.content_json AS guest_content_json,ct.theme_json AS client_theme_json,qc.content_json AS quick_catalog_json,bo.order_json AS nfc_button_order_json,tc.enabled AS tooru_contact_enabled,tc.url AS tooru_contact_url,ci.enabled AS identification_enabled,COALESCE(vm.menu_enabled,0) AS native_menu_enabled,
   CASE WHEN COALESCE(vm.loyalty_enabled,0)=1 AND COALESCE(vm.staff_enabled,0)=1 AND COALESCE(cs.active,1)=1 THEN COALESCE(cs.program_name,'Clube de Benefícios') END AS club_name
   FROM nfc_tags n JOIN tables t ON t.id=n.table_id AND t.restaurant_id=n.restaurant_id JOIN restaurants r ON r.id=n.restaurant_id
   LEFT JOIN restaurant_guest_content gc ON gc.restaurant_id=n.restaurant_id
   LEFT JOIN restaurant_campaigns rc ON rc.restaurant_id=n.restaurant_id
   LEFT JOIN restaurant_client_theme ct ON ct.restaurant_id=n.restaurant_id
   LEFT JOIN restaurant_quick_catalog qc ON qc.restaurant_id=n.restaurant_id
   LEFT JOIN restaurant_nfc_button_order bo ON bo.restaurant_id=n.restaurant_id
   LEFT JOIN tooru_contact_settings tc ON tc.id=1
   LEFT JOIN restaurant_customer_settings ci ON ci.restaurant_id=n.restaurant_id
   LEFT JOIN vertice_restaurant_modules vm ON vm.restaurant_id=n.restaurant_id
   LEFT JOIN vertice_club_settings cs ON cs.restaurant_id=n.restaurant_id
   WHERE n.public_tag_id=?`,matched[1]);
  if(!tag)fail(404,'TAG_INVALID');
  if(tag.tag_status!=='ACTIVE'||tag.tag_retired_at||tag.table_status!=='ACTIVE'||tag.restaurant_status!=='ACTIVE')fail(403,'TABLE_BLOCKED');
  const menuSelection=publicMenuSelection(tag.public_menu_mode,tag.menu_url,tag.native_menu_enabled===1);
  return json({restaurant:tag.name,logoUrl:tag.logo_url,coverUrl:tag.cover_url,menuUrl:menuSelection.external,primaryColor:tag.primary_color,accentColor:tag.accent_color,welcomeMessage:tag.welcome_message,welcomeSubtitle:tag.welcome_subtitle,table:tag.label,guestInfo:publicGuestInfo(parseGuestContent(tag.guest_content_json)),quickItems:publicQuickItems(parseQuickCatalog(tag.quick_catalog_json)),buttonOrder:parseNfcButtonOrder(tag.nfc_button_order_json),tooruContactUrl:publicTooruContactUrl(tag.tooru_contact_enabled,tag.tooru_contact_url),identificationEnabled:!!tag.identification_enabled&&customerCollectionReady(env),nativeMenuEnabled:menuSelection.native,publicMenuMode:tag.public_menu_mode??'AUTO',clubName:tag.club_name??null,theme:parseClientTheme(tag.client_theme_json),campaigns:activeCampaigns(parseCampaigns(tag.campaigns_json),new Date(now()),String(tag.timezone||'America/Sao_Paulo'),String(tag.label))});
 }
 // 3.8-C: somente a sessão REVOGADA por conta concluída pode ler o convite.
 // Não reabre mesa, não reautoriza POST e não altera cookie ou sessão.
 // O link NUNCA aparece no GET público de metadados da tag NFC.
 matched=p.match(/^\/api\/v1\/public\/tags\/([A-Za-z0-9_-]{20,100})\/after-visit$/);
 if(m==='GET'&&matched){
  const token=cookies(req).tooru_client;
  if(!token)return json({eligible:false,reviewUrl:null});
  const row=await one(db,`SELECT cs.revoked_at,ts.closed_at,ts.close_reason,
    gr.enabled,gr.review_url,
    EXISTS(SELECT 1 FROM service_requests bill
      WHERE bill.restaurant_id=cs.restaurant_id AND bill.table_session_id=cs.table_session_id
        AND bill.type='BILL' AND bill.status='ATTENDED' AND bill.completed_at IS NOT NULL) AS bill_attended
    FROM client_sessions cs
    JOIN table_sessions ts ON ts.id=cs.table_session_id AND ts.restaurant_id=cs.restaurant_id
    JOIN tables t ON t.id=ts.table_id AND t.restaurant_id=cs.restaurant_id
    JOIN restaurants r ON r.id=cs.restaurant_id
    JOIN nfc_tags n ON n.id=cs.nfc_tag_id AND n.restaurant_id=cs.restaurant_id AND n.table_id=t.id
    LEFT JOIN restaurant_google_review_settings gr ON gr.restaurant_id=cs.restaurant_id
    WHERE cs.token_digest=? AND n.public_tag_id=? AND n.status='ACTIVE'
      AND n.retired_at IS NULL AND n.access_epoch=cs.tag_access_epoch
      AND t.status='ACTIVE' AND r.status='ACTIVE'`,await digest(token),matched[1]);
  if(!row||Number(row.bill_attended)!==1||
     !eligibleAfterBillClose(row.closed_at,row.close_reason,row.revoked_at))
    return json({eligible:false,reviewUrl:null});
  const settings=parseGoogleReviewSettings(row.enabled,row.review_url);
  return json({eligible:settings.enabled,reviewUrl:settings.enabled?settings.url:null});
 }
 matched=p.match(/^\/api\/v1\/public\/tags\/([A-Za-z0-9_-]{20,100})\/open$/);
 if(m==='POST'&&matched){
  await throttlePublic(env,db,'tag-open',`${ip}:${matched[1]}`,24,60_000);
  const tag=await one(db,`SELECT n.id AS tag_id,n.access_epoch AS tag_epoch,n.retired_at AS tag_retired_at,n.restaurant_id,n.table_id,r.timezone,t.access_epoch,t.status AS table_status,
  n.status AS tag_status,r.status AS restaurant_status FROM nfc_tags n JOIN tables t ON t.id=n.table_id AND t.restaurant_id=n.restaurant_id
  JOIN restaurants r ON r.id=n.restaurant_id WHERE n.public_tag_id=?`,matched[1]);
  if(!tag)fail(404,'TAG_INVALID');
  if(tag.tag_status!=='ACTIVE'||tag.tag_retired_at||tag.table_status!=='ACTIVE'||tag.restaurant_status!=='ACTIVE')fail(403,'TABLE_BLOCKED');
  const prev=cookies(req).tooru_client;
  if(prev){try{const current=await clientAuth(req,db,matched[1]);if(current.table_id===tag.table_id&&current.nfc_tag_id===tag.tag_id&&current.tag_access_epoch===tag.tag_epoch)return json({session:'ACTIVE',tableId:tag.table_id});}catch{/* sessão antiga pode ser substituída */}}
  const at=now(),occupancyId=randomId('occ_'),clientId=randomId('cli_'),token=randomToken();
  const results=await db.batch([
    db.prepare(`INSERT OR IGNORE INTO table_sessions(id,restaurant_id,table_id,opened_at,table_label_snapshot)
      SELECT ?,?,?,?,(SELECT label FROM tables WHERE id=?) WHERE EXISTS(SELECT 1 FROM nfc_tags n JOIN tables t ON t.id=n.table_id AND t.restaurant_id=n.restaurant_id
      JOIN restaurants r ON r.id=n.restaurant_id WHERE n.public_tag_id=? AND n.status='ACTIVE' AND n.retired_at IS NULL AND t.status='ACTIVE' AND r.status='ACTIVE')`).bind(occupancyId,tag.restaurant_id,tag.table_id,at,tag.table_id,matched[1]),
    db.prepare(`INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at,nfc_tag_id,tag_access_epoch)
      SELECT ?,ts.restaurant_id,ts.id,?,t.access_epoch,?,n.id,n.access_epoch FROM table_sessions ts
      JOIN tables t ON t.id=ts.table_id AND t.restaurant_id=ts.restaurant_id
      JOIN nfc_tags n ON n.table_id=t.id AND n.restaurant_id=t.restaurant_id
      WHERE ts.table_id=? AND ts.closed_at IS NULL AND t.status='ACTIVE' AND n.status='ACTIVE' AND n.retired_at IS NULL AND n.public_tag_id=? LIMIT 1`).bind(clientId,await digest(token),at,tag.table_id,matched[1]),
    ...newEvent(db,tag.restaurant_id,'table.occupied',{tableId:tag.table_id,occupancyId,openedAt:at},at,'EXISTS(SELECT 1 FROM table_sessions WHERE id=? AND opened_at=?)',[occupancyId,at])
  ]);
  if(!changes(results[1]))fail(409,'TABLE_SESSION_CLOSED');
  if(changes(results[0])){
    ctx.waitUntil(drainEvents(env,tag.restaurant_id));
  }
  return withCookie(json({session:'ACTIVE',tableId:tag.table_id}),cookie(env,'tooru_client',token,60*60*12));
 }

 const customerResponse=await handleCustomerRoute(req,url,env,{clientAuth,restaurantAuth,readBody,one,all,exec,throttlePublic,throttle,fail,json,now,changes,randomId,
  // Atualização opaca via WS: nomes e números NUNCA entram na outbox/evento.
  // O painel autenticado faz GET /dashboard para obter apenas os nomes.
  notifyDashboardRefresh:(restaurantId:string)=>{
   ctx.waitUntil((async()=>{
    const at=now();
    await db.batch(newEvent(db,restaurantId,'sync.required',{reason:'customer.visibility'},at));
    await drainEvents(env,restaurantId);
   })().catch(()=>{/* O polling de recuperação mantém o painel funcional. */}));
  }
 });
 if(customerResponse)return customerResponse;

 // P3.1: atividade informativa na outbox já existente (sem migration D1).
 matched=p.match(/^\/api\/v1\/public\/tags\/([A-Za-z0-9_-]{20,100})\/menu-view$/);
 if(m==='POST'&&matched){
  const client=await clientAuth(req,db,matched[1]);
  await throttle(db,'menu-view',client.id,8,60_000);
  const at=now();
  const validCurrentVisit=`EXISTS(
    SELECT 1 FROM client_sessions cs
    JOIN table_sessions ts ON ts.id=cs.table_session_id AND ts.restaurant_id=cs.restaurant_id
    JOIN tables t ON t.id=ts.table_id AND t.restaurant_id=cs.restaurant_id
    JOIN nfc_tags n ON n.id=cs.nfc_tag_id AND n.table_id=t.id AND n.restaurant_id=cs.restaurant_id
    JOIN restaurants r ON r.id=cs.restaurant_id
    WHERE cs.id=? AND cs.table_session_id=? AND cs.restaurant_id=?
     AND cs.revoked_at IS NULL AND ts.closed_at IS NULL AND cs.access_epoch=t.access_epoch
     AND cs.tag_access_epoch=n.access_epoch AND n.status='ACTIVE' AND n.retired_at IS NULL
     AND t.status='ACTIVE' AND r.status='ACTIVE'
     AND ((r.public_menu_mode IN ('AUTO','EXTERNAL','BOTH') AND r.menu_url IS NOT NULL AND length(trim(r.menu_url))>0)
       OR (r.public_menu_mode IN ('AUTO','NATIVE','BOTH') AND EXISTS(SELECT 1 FROM vertice_restaurant_modules vm
         WHERE vm.restaurant_id=r.id AND vm.menu_enabled=1)))
   )`;
  const results=await db.batch(newEvent(db,client.restaurant_id,'menu.viewed',
    {tableId:client.table_id,occupancyId:client.table_session_id,viewedAt:at},at,
    validCurrentVisit,[client.id,client.table_session_id,client.restaurant_id]));
  if(!changes(results[0]))fail(409,'MENU_VIEW_UNAVAILABLE');
  ctx.waitUntil(drainEvents(env,client.restaurant_id));
  return json({recorded:true,validForSeconds:120});
 }
 const scopedRequests=p.match(/^\/api\/v1\/public\/tags\/([A-Za-z0-9_-]{20,100})\/requests$/);
 if(m==='GET'&&scopedRequests){
  const client=await clientAuth(req,db,scopedRequests[1]);
  const rows=await all(db,`SELECT r.id,r.type,r.status,r.created_at,r.completed_at,r.closed_at FROM service_requests r
   JOIN request_participants p ON p.request_id=r.id AND p.restaurant_id=r.restaurant_id
   WHERE p.client_session_id=? AND r.restaurant_id=? ORDER BY r.created_at DESC LIMIT 50`,client.id,client.restaurant_id);
  // Estado agregado POR TIPO na ocupacao autenticada: nao expor IDs, dados,
  // horario ou participantes de outros celulares; a fonte da verdade e o D1.
  // Uma so consulta atende as duas funcoes sem alterar a deduplicacao do POST.
  const pending=await all(db,`SELECT type FROM service_requests
   WHERE restaurant_id=? AND table_session_id=? AND status='PENDING' AND type IN ('WAITER','BILL')`,
   client.restaurant_id,client.table_session_id);
  const tablePending={
   WAITER:pending.some(item=>item.type==='WAITER'),
   BILL:pending.some(item=>item.type==='BILL')
  };
  // Convite somente a quem tem pedido BILL em sua lista de participação.
  // O GET público da tag permanece sem link. Não é necessário atender o chamado.
  let reviewUrl:string|null=null;
  if(rows.some(r=>r.type==='BILL'&&(r.status==='PENDING'||r.status==='ATTENDED'))){
   const review=await one(db,'SELECT enabled,review_url FROM restaurant_google_review_settings WHERE restaurant_id=?',client.restaurant_id);
   const settings=parseGoogleReviewSettings(review?.enabled,review?.review_url);
   reviewUrl=settings.enabled?settings.url:null;
  }
  // E7: pesquisa de satisfação só para quem pediu a conta, se o restaurante ligou; não altera o link do Google.
  let survey:{answered:boolean}|null=null;
  if(rows.some(r=>r.type==='BILL'&&(r.status==='PENDING'||r.status==='ATTENDED'))){
   const s=await one(db,`SELECT ss.enabled,(SELECT 1 FROM satisfaction_responses sr WHERE sr.client_session_id=? AND sr.restaurant_id=ss.restaurant_id) AS answered
     FROM restaurant_satisfaction_settings ss WHERE ss.restaurant_id=?`,client.id,client.restaurant_id);
   if(s?.enabled===1)survey={answered:s.answered===1};
  }
  // Alias conservado para compatibilidade com paginas ja abertas em outra versao.
  return json({requests:rows,tablePending,tableWaiterPending:tablePending.WAITER,reviewUrl,survey});
 }
 if(m==='POST'&&scopedRequests){
  const client=await clientAuth(req,db,scopedRequests[1]),body=await readBody(req),type=body.type;
  if(type!=='WAITER'&&type!=='BILL')fail(422,'INVALID_REQUEST_TYPE');
  await throttlePublic(env,db,'client-requests',`${client.id}`,12,60_000);
  const key=req.headers.get('idempotency-key');if(!key||key.length<12||key.length>128)fail(400,'IDEMPOTENCY_KEY_REQUIRED');
  const keyDigest=await digest(key),bodyDigest=await digest(JSON.stringify({type})),scope=`client:${client.id}:create`;
  const existing=await one(db,'SELECT * FROM idempotency_records WHERE scope=? AND key_digest=?',scope,keyDigest);
  if(existing){if(existing.body_digest!==bodyDigest)fail(409,'IDEMPOTENCY_CONFLICT');const previous=await one(db,'SELECT id,type,status FROM service_requests WHERE id=? AND restaurant_id=?',existing.request_id,client.restaurant_id);if(previous)return json({requestId:previous.id,type:previous.type,status:previous.status,replayed:true});fail(410,'REQUEST_EXPIRED');}
  const at=now(),id=randomId('req_'),eventId=randomId('rev_');
  const results=await db.batch([
   db.prepare(`INSERT OR IGNORE INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at)
   SELECT ?,cs.restaurant_id,cs.table_session_id,?,'PENDING',?,? FROM client_sessions cs
   JOIN table_sessions ts ON ts.id=cs.table_session_id AND ts.restaurant_id=cs.restaurant_id
   JOIN tables t ON t.id=ts.table_id AND t.restaurant_id=ts.restaurant_id
   JOIN restaurants rr ON rr.id=cs.restaurant_id
   LEFT JOIN nfc_tags n ON n.id=cs.nfc_tag_id AND n.restaurant_id=cs.restaurant_id AND n.table_id=t.id
   WHERE cs.id=? AND cs.revoked_at IS NULL AND cs.access_epoch=t.access_epoch AND ts.closed_at IS NULL AND t.status='ACTIVE' AND rr.status='ACTIVE'
   AND (cs.nfc_tag_id IS NULL OR (n.status='ACTIVE' AND n.retired_at IS NULL AND n.access_epoch=cs.tag_access_epoch))`).bind(id,type,monthKey(new Date(at),client.timezone),at,client.id),
   db.prepare(`INSERT OR IGNORE INTO request_participants(restaurant_id,request_id,client_session_id,joined_at)
   SELECT r.restaurant_id,r.id,cs.id,? FROM service_requests r JOIN client_sessions cs
   ON cs.table_session_id=r.table_session_id AND cs.restaurant_id=r.restaurant_id
   JOIN table_sessions ts ON ts.id=r.table_session_id
   JOIN tables t ON t.id=ts.table_id AND t.restaurant_id=r.restaurant_id
   JOIN restaurants rr ON rr.id=r.restaurant_id
   WHERE r.table_session_id=? AND r.type=? AND r.status='PENDING' AND cs.id=? AND cs.revoked_at IS NULL
   AND ts.closed_at IS NULL AND t.status='ACTIVE' AND rr.status='ACTIVE' AND cs.access_epoch=t.access_epoch
   AND (cs.nfc_tag_id IS NULL OR EXISTS (SELECT 1 FROM nfc_tags n WHERE n.id=cs.nfc_tag_id AND n.restaurant_id=cs.restaurant_id AND n.table_id=t.id AND n.status='ACTIVE' AND n.retired_at IS NULL AND n.access_epoch=cs.tag_access_epoch)) LIMIT 1`).bind(at,client.table_session_id,type,client.id),
   db.prepare(`INSERT OR IGNORE INTO idempotency_records(scope,key_digest,body_digest,request_id,created_at,expires_at)
   SELECT ?,?,?,r.id,?,? FROM service_requests r JOIN request_participants p ON p.request_id=r.id
   WHERE r.table_session_id=? AND r.type=? AND r.status='PENDING' AND p.client_session_id=? LIMIT 1`).bind(scope,keyDigest,bodyDigest,at,new Date(today()+35*86400000).toISOString(),client.table_session_id,type,client.id),
   db.prepare(`INSERT INTO request_events(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref)
   SELECT ?,restaurant_id,id,'CREATED',?,'CLIENT',? FROM service_requests WHERE id=?`).bind(eventId,at,client.id,id),
   ...newEvent(db,client.restaurant_id,'request.created',{requestId:id,type,tableId:client.table_id,tableLabel:client.table_label,createdAt:at},at,'EXISTS(SELECT 1 FROM service_requests WHERE id=?)',[id])
  ]);
  const record=await one(db,'SELECT * FROM idempotency_records WHERE scope=? AND key_digest=?',scope,keyDigest);
  if(!record)fail(409,'REQUEST_STATE_CONFLICT');
  if(record.body_digest!==bodyDigest)fail(409,'IDEMPOTENCY_CONFLICT');
  const selected=await one(db,'SELECT id,type,status FROM service_requests WHERE id=?',record.request_id);
  if(!selected)fail(409,'REQUEST_STATE_CONFLICT');
  if(changes(results[0])){
    ctx.waitUntil(drainEvents(env,client.restaurant_id));
  }
  return json({requestId:selected.id,type,status:selected.status,sharedOperationalRequest:selected.id!==id},changes(results[0])?201:200);
 }

 // E7 (06/12/2026): resposta da pesquisa de satisfação. Só quem pediu a conta nesta visita, uma vez por celular.
 const satisfactionTag=p.match(/^\/api\/v1\/public\/tags\/([A-Za-z0-9_-]{20,100})\/satisfaction$/);
 if(m==='POST'&&satisfactionTag){
  const client=await clientAuth(req,db,satisfactionTag[1]),body=await readBody(req);
  const answer=normalizeSatisfaction(body);
  if(!answer)fail(422,'INVALID_SATISFACTION');
  await throttlePublic(env,db,'client-requests',client.id+':satisfaction',5,60_000);
  const result=await exec(db,`INSERT OR IGNORE INTO satisfaction_responses(id,restaurant_id,client_session_id,table_id,rating,tags_json,created_at)
   SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM restaurant_satisfaction_settings WHERE restaurant_id=? AND enabled=1)
    AND EXISTS(SELECT 1 FROM service_requests r JOIN request_participants rp ON rp.request_id=r.id AND rp.restaurant_id=r.restaurant_id
     WHERE rp.client_session_id=? AND r.restaurant_id=? AND r.type='BILL' AND r.status IN ('PENDING','ATTENDED'))`,
   randomId('sat_'),client.restaurant_id,client.id,client.table_id,answer.rating,JSON.stringify(answer.tags),now(),client.restaurant_id,client.id,client.restaurant_id);
  if(changes(result)===1)return json({saved:true},201);
  const already=await one(db,'SELECT 1 AS ok FROM satisfaction_responses WHERE client_session_id=? AND restaurant_id=?',client.id,client.restaurant_id);
  if(already)return json({saved:true,replayed:true});
  fail(409,'SATISFACTION_NOT_AVAILABLE');
 }

 // E7 (06/12/2026): fila de espera pública por link/QR próprio. Sem login: o celular guarda um cookie da própria entrada.
 const queueMatch=p.match(/^\/api\/v1\/public\/queue\/(wl_[A-Za-z0-9_-]{20,60})(\/leave)?$/);
 if(queueMatch){
  const place=await one(db,`SELECT ws.restaurant_id,ws.enabled,r.name,r.logo_url,r.primary_color,r.accent_color FROM restaurant_waitlist_settings ws
    JOIN restaurants r ON r.id=ws.restaurant_id WHERE ws.public_id=? AND r.status='ACTIVE'`,queueMatch[1]);
  if(!place)fail(404,'QUEUE_NOT_FOUND');
  const since=new Date(Date.parse(now())-WAITLIST_KEEP_DAYS*86400000).toISOString();
  const token=cookies(req).tooru_fila;
  const mine=async()=>token?await one(db,`SELECT e.id,e.name,e.party_size,e.status,e.called_at,
     (SELECT COUNT(*) FROM waitlist_entries o WHERE o.restaurant_id=e.restaurant_id AND o.status='WAITING' AND (o.created_at<e.created_at OR (o.created_at=e.created_at AND o.id<e.id))) AS ahead
    FROM waitlist_entries e WHERE e.token_digest=? AND e.restaurant_id=? AND e.created_at>=?`,await digest(token),place.restaurant_id,since):null;
  const view=(entry:Record<string,unknown>|null)=>entry?{status:entry.status,name:entry.name,partySize:Number(entry.party_size),
   position:entry.status==='WAITING'?Number(entry.ahead)+1:null,calledAt:entry.called_at??null}:null;
  if(m==='GET'&&!queueMatch[2]){
   const waiting=await one(db,`SELECT COUNT(*) AS n FROM waitlist_entries WHERE restaurant_id=? AND status='WAITING'`,place.restaurant_id);
   // UX7 (07/12/2026): espera média de quem foi chamado nas últimas 3 horas (só um número, sem nomes). Com menos de 3 chamados, não mostra.
   const paceSince=new Date(Date.parse(now())-3*3600000).toISOString();
   const pace=await one(db,`SELECT COUNT(*) AS n,AVG((julianday(called_at)-julianday(created_at))*1440) AS avg_wait FROM waitlist_entries
     WHERE restaurant_id=? AND called_at IS NOT NULL AND called_at>=?`,place.restaurant_id,paceSince);
   const averageWaitMinutes=Number(pace?.n??0)>=3&&Number.isFinite(Number(pace?.avg_wait))?Math.max(1,Math.round(Number(pace?.avg_wait))):null;
   return json({restaurant:place.name,logoUrl:place.logo_url??null,primaryColor:place.primary_color??null,accentColor:place.accent_color??null,
    enabled:place.enabled===1,waiting:Number(waiting?.n??0),averageWaitMinutes,mine:view(await mine())});
  }
  if(m==='POST'&&queueMatch[2]){
   const entry=await mine();
   if(entry&&(entry.status==='WAITING'||entry.status==='CALLED'))
    await exec(db,`UPDATE waitlist_entries SET status='LEFT',finished_at=? WHERE id=? AND restaurant_id=? AND status IN ('WAITING','CALLED')`,now(),entry.id,place.restaurant_id);
   return withCookie(json({left:true}),noCookie(env,'tooru_fila'));
  }
  if(m==='POST'){
   if(place.enabled!==1)fail(409,'QUEUE_CLOSED');
   const body=await readBody(req),join=normalizeWaitlistJoin(body);
   if(!join)fail(422,'INVALID_WAITLIST_ENTRY');
   const current=await mine();
   if(current&&(current.status==='WAITING'||current.status==='CALLED'))return json({mine:view(current),replayed:true});
   await throttlePublic(env,db,'tag-open',`${ip}:queue:${queueMatch[1]}`,6,10*60_000);
   const fresh=randomToken(),at=now(),id=randomId('wle_');
   const result=await exec(db,`INSERT INTO waitlist_entries(id,restaurant_id,token_digest,name,party_size,phone,status,created_at)
     SELECT ?,?,?,?,?,?,'WAITING',? WHERE EXISTS(SELECT 1 FROM restaurant_waitlist_settings WHERE restaurant_id=? AND enabled=1)
      AND (SELECT COUNT(*) FROM waitlist_entries WHERE restaurant_id=? AND status IN ('WAITING','CALLED'))<?`,
    id,place.restaurant_id,await digest(fresh),join.name,join.partySize,join.phone,at,place.restaurant_id,place.restaurant_id,WAITLIST_MAX_ACTIVE);
   if(changes(result)!==1)fail(409,'QUEUE_FULL');
   const ahead=await one(db,`SELECT COUNT(*) AS n FROM waitlist_entries WHERE restaurant_id=? AND status='WAITING' AND (created_at<? OR (created_at=? AND id<?))`,place.restaurant_id,at,at,id);
   return withCookie(json({mine:{status:'WAITING',name:join.name,partySize:join.partySize,position:Number(ahead?.n??0)+1,calledAt:null}},201),cookie(env,'tooru_fila',fresh,WAITLIST_KEEP_DAYS*86400));
  }
 }
 // Chamados rápidos: somente itens habilitados no catálogo do mesmo restaurante;
 // deduplicação por item/ocupação, participantes por celular e idempotência por POST.
 const scopedQuick=p.match(/^\/api\/v1\/public\/tags\/([A-Za-z0-9_-]{20,100})\/quick-requests$/);
 if(m==='GET'&&scopedQuick){
  const client=await clientAuth(req,db,scopedQuick[1]);
  const requests=await all(db,`SELECT q.id,q.item_id AS itemId,q.item_label AS label,q.quantity,q.status,q.created_at
    FROM quick_requests q JOIN quick_request_participants qp ON qp.request_id=q.id AND qp.restaurant_id=q.restaurant_id
    WHERE qp.client_session_id=? AND q.restaurant_id=? ORDER BY q.created_at DESC LIMIT 50`,client.id,client.restaurant_id);
  const pending=await all(db,`SELECT item_id AS itemId,quantity FROM quick_requests
    WHERE restaurant_id=? AND table_session_id=? AND status='PENDING'`,client.restaurant_id,client.table_session_id);
  return json({requests,pendingItems:pending.map(p=>p.itemId),pendingQuantities:Object.fromEntries(pending.map(p=>[p.itemId,Number(p.quantity)||1]))});
 }
 if(m==='POST'&&scopedQuick){
  const client=await clientAuth(req,db,scopedQuick[1]),body=await readBody(req);
  const itemId=body.itemId;
  // E6 (06/12/2026): além dos itens do catálogo (qi_), "Tenho interesse" num produto do cardápio (mp_<produto>)
  // e "Quero aproveitar" numa campanha ativa (cp_<campanha>) viram chamados para a equipe, com a mesma deduplicação.
  const kind=typeof itemId!=='string'?null:/^qi_[A-Za-z0-9_-]{3,64}$/.test(itemId)?'QUICK':/^mp_vmp_[a-f0-9-]{16,64}$/.test(itemId)?'MENU':/^cp_cmp_[A-Za-z0-9_-]{6,40}$/.test(itemId)?'CAMPAIGN':null;
  if(!kind||typeof itemId!=='string')fail(422,'INVALID_QUICK_ITEM');
  await throttlePublic(env,db,'client-requests',client.id,12,60_000);
  const key=req.headers.get('idempotency-key');if(!key||key.length<12||key.length>128)fail(400,'IDEMPOTENCY_KEY_REQUIRED');
  if(body.option!==undefined&&(kind!=='QUICK'||typeof body.option!=='string'||body.option.length>60))fail(422,'INVALID_QUICK_OPTION');
  if(body.sub!==undefined&&(body.option===undefined||typeof body.sub!=='string'||body.sub.length>60))fail(422,'INVALID_QUICK_OPTION');
  // Quantidade (07/12/2026): só nas opções do botão próprio (ex.: 2× Cerveja: Heineken), de 1 a 10 por pedido.
  const rawQuantity:unknown=body.quantity;
  if(rawQuantity!==undefined&&(body.option===undefined||typeof rawQuantity!=='number'||!Number.isInteger(rawQuantity)||rawQuantity<1||rawQuantity>QUICK_MAX_QUANTITY))fail(422,'INVALID_QUICK_QUANTITY');
  const quantity=typeof rawQuantity==='number'?rawQuantity:1;
  const digestBody:Record<string,unknown>=body.option===undefined?{itemId}:body.sub===undefined?{itemId,option:body.option}:{itemId,option:body.option,sub:body.sub};
  if(quantity!==1)digestBody.quantity=quantity;
  const keyDigest=await digest(key),bodyDigest=await digest(JSON.stringify(digestBody)),scope=`client:${client.id}:quick`;
  const existing=await one(db,'SELECT * FROM idempotency_records WHERE scope=? AND key_digest=?',scope,keyDigest);
  if(existing){
   if(existing.body_digest!==bodyDigest)fail(409,'IDEMPOTENCY_CONFLICT');
   const previous=await one(db,'SELECT id,item_id AS itemId,status FROM quick_requests WHERE id=? AND restaurant_id=?',existing.request_id,client.restaurant_id);
   if(previous)return json({requestId:previous.id,itemId:previous.itemId,status:previous.status,replayed:true});
   fail(410,'REQUEST_EXPIRED');
  }
  const catalogRow=await one(db,'SELECT content_json FROM restaurant_quick_catalog WHERE restaurant_id=?',client.restaurant_id);
  const quickCatalog=parseQuickCatalog(catalogRow?.content_json);
  let target:{itemId:string;label:string;option:string|null;optionIndex?:number|null;sub?:string|null}|null=null,guardSql='',guardArgs:unknown[]=[];
  if(kind==='QUICK'){
   const item=quickCatalog.find(i=>i.id===itemId&&i.enabled);
   if(!item)fail(409,'QUICK_ITEM_UNAVAILABLE');
   target=quickRequestTarget(item,body.option,body.sub);
   if(!target)fail(409,'QUICK_OPTION_UNAVAILABLE');
   // A opção (e o item do subgrupo) precisa continuar no catálogo no instante da gravação.
   guardSql=`EXISTS(SELECT 1 FROM restaurant_quick_catalog qc,json_each(qc.content_json) j
       WHERE qc.restaurant_id=cs.restaurant_id AND json_extract(j.value,'$.id')=?
         AND json_extract(j.value,'$.label')=? AND json_extract(j.value,'$.enabled')=1
         AND (? IS NULL OR EXISTS(SELECT 1 FROM json_each(j.value,'$.options') o WHERE o.value=?))
         AND (? IS NULL OR EXISTS(SELECT 1 FROM json_each(j.value,'$.suboptions['||CAST(? AS INTEGER)||']') so WHERE so.value=?)))`;
   guardArgs=[itemId,item.label,target.option,target.option,target.sub,target.optionIndex??0,target.sub];
  }else if(kind==='MENU'){
   const productSql=`FROM vertice_menu_products p JOIN vertice_menu_categories c ON c.id=p.category_id AND c.restaurant_id=p.restaurant_id
     JOIN vertice_restaurant_modules v ON v.restaurant_id=p.restaurant_id
     WHERE p.id=? AND p.availability='AVAILABLE' AND c.visible=1 AND v.menu_enabled=1
     AND NOT EXISTS(SELECT 1 FROM vertice_order_settings o WHERE o.restaurant_id=p.restaurant_id AND v.orders_enabled=1 AND o.order_mode IN ('NFC','BOTH'))`;
   const product=await one(db,`SELECT p.name ${productSql} AND p.restaurant_id=?`,itemId.slice(3),client.restaurant_id);
   if(!product)fail(409,'QUICK_ITEM_UNAVAILABLE');
   target={itemId,label:interestLabel('Interesse',String(product.name)),option:null};
   guardSql=`EXISTS(SELECT 1 ${productSql} AND p.restaurant_id=cs.restaurant_id)`;guardArgs=[itemId.slice(3)];
  }else{
   const row=await one(db,'SELECT content_json FROM restaurant_campaigns WHERE restaurant_id=?',client.restaurant_id);
   const campaign=parseCampaigns(row?.content_json).find(c=>c.id===itemId.slice(3));
   if(!campaign||!campaign.interest||!isCampaignActive(campaign,new Date(now()),String(client.timezone||'America/Sao_Paulo'),String(client.table_label)))fail(409,'QUICK_ITEM_UNAVAILABLE');
   target={itemId,label:interestLabel('Campanha',campaign.title),option:null};
   guardSql='EXISTS(SELECT 1 FROM restaurant_campaigns rc WHERE rc.restaurant_id=cs.restaurant_id)';
  }
  if(!target)fail(409,'QUICK_ITEM_UNAVAILABLE');
  const at=now(),id=randomId('qreq_');
  const results=await db.batch([
   db.prepare(`INSERT OR IGNORE INTO quick_requests(id,restaurant_id,table_session_id,item_id,item_label,quantity,status,retention_month,created_at)
    SELECT ?,cs.restaurant_id,cs.table_session_id,?,?,?,'PENDING',?,? FROM client_sessions cs
    JOIN table_sessions ts ON ts.id=cs.table_session_id AND ts.restaurant_id=cs.restaurant_id
    JOIN tables t ON t.id=ts.table_id AND t.restaurant_id=cs.restaurant_id
    JOIN restaurants rr ON rr.id=cs.restaurant_id
    LEFT JOIN nfc_tags n ON n.id=cs.nfc_tag_id AND n.restaurant_id=cs.restaurant_id AND n.table_id=t.id
    WHERE cs.id=? AND cs.revoked_at IS NULL AND cs.access_epoch=t.access_epoch AND ts.closed_at IS NULL
      AND t.status='ACTIVE' AND rr.status='ACTIVE'
      AND (cs.nfc_tag_id IS NULL OR (n.status='ACTIVE' AND n.retired_at IS NULL AND n.access_epoch=cs.tag_access_epoch))
      AND ${guardSql}`)
      .bind(id,target.itemId,target.label,quantity,monthKey(new Date(at),client.timezone),at,client.id,...guardArgs),
   db.prepare(`INSERT OR IGNORE INTO quick_request_participants(restaurant_id,request_id,client_session_id,joined_at)
    SELECT q.restaurant_id,q.id,cs.id,? FROM quick_requests q
    JOIN client_sessions cs ON cs.table_session_id=q.table_session_id AND cs.restaurant_id=q.restaurant_id
    JOIN table_sessions ts ON ts.id=q.table_session_id
    JOIN tables t ON t.id=ts.table_id AND t.restaurant_id=q.restaurant_id
    JOIN restaurants rr ON rr.id=q.restaurant_id
    WHERE q.restaurant_id=? AND q.table_session_id=? AND q.item_id=? AND q.status='PENDING' AND cs.id=?
      AND cs.revoked_at IS NULL AND ts.closed_at IS NULL AND t.status='ACTIVE' AND rr.status='ACTIVE'
      AND cs.access_epoch=t.access_epoch
      AND (cs.nfc_tag_id IS NULL OR EXISTS(SELECT 1 FROM nfc_tags n WHERE n.id=cs.nfc_tag_id AND n.restaurant_id=cs.restaurant_id AND n.table_id=t.id AND n.status='ACTIVE' AND n.retired_at IS NULL AND n.access_epoch=cs.tag_access_epoch)) LIMIT 1`)
      .bind(at,client.restaurant_id,client.table_session_id,target.itemId,client.id),
   db.prepare(`INSERT OR IGNORE INTO idempotency_records(scope,key_digest,body_digest,request_id,created_at,expires_at)
    SELECT ?,?,?,q.id,?,? FROM quick_requests q JOIN quick_request_participants qp
    ON qp.request_id=q.id AND qp.restaurant_id=q.restaurant_id
    WHERE q.restaurant_id=? AND q.table_session_id=? AND q.item_id=? AND q.status='PENDING'
     AND qp.client_session_id=? LIMIT 1`)
      .bind(scope,keyDigest,bodyDigest,at,new Date(today()+35*86400000).toISOString(),client.restaurant_id,client.table_session_id,target.itemId,client.id),
   // Mesmo pedido já pendente na mesa: soma a quantidade, uma vez por chave de idempotência (o registro acabou de ser gravado por este POST).
   db.prepare(`UPDATE quick_requests SET quantity=MIN(quantity+?,99)
    WHERE restaurant_id=? AND table_session_id=? AND item_id=? AND status='PENDING' AND id<>?
     AND EXISTS(SELECT 1 FROM idempotency_records ir WHERE ir.scope=? AND ir.key_digest=? AND ir.request_id=quick_requests.id AND ir.created_at=?)`)
      .bind(quantity,client.restaurant_id,client.table_session_id,target.itemId,id,scope,keyDigest,at),
   db.prepare(`INSERT INTO quick_request_events(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref)
    SELECT ?,restaurant_id,id,'CREATED',?,'CLIENT',? FROM quick_requests WHERE id=?`)
      .bind(randomId('qev_'),at,client.id,id),
   ...newEvent(db,client.restaurant_id,'request.created',{requestId:id,type:'QUICK',itemId:target.itemId,itemLabel:target.label,quantity,tableId:client.table_id,tableLabel:client.table_label,createdAt:at,...callRouting(quickCatalog,'QUICK',target.itemId)},at,
    'EXISTS(SELECT 1 FROM quick_requests WHERE id=? AND restaurant_id=?)',[id,client.restaurant_id]),
   ...newEvent(db,client.restaurant_id,'request.quantity',{itemId:target.itemId,tableId:client.table_id,added:quantity},at,
    `EXISTS(SELECT 1 FROM quick_requests q JOIN idempotency_records ir ON ir.request_id=q.id
      WHERE q.restaurant_id=? AND q.table_session_id=? AND q.item_id=? AND q.status='PENDING' AND q.id<>? AND ir.scope=? AND ir.key_digest=? AND ir.created_at=?)`,
    [client.restaurant_id,client.table_session_id,target.itemId,id,scope,keyDigest,at])
  ]);
  const record=await one(db,'SELECT * FROM idempotency_records WHERE scope=? AND key_digest=?',scope,keyDigest);
  if(!record)fail(409,'REQUEST_STATE_CONFLICT');
  if(record.body_digest!==bodyDigest)fail(409,'IDEMPOTENCY_CONFLICT');
  const selected=await one(db,'SELECT id,item_id AS itemId,status,quantity FROM quick_requests WHERE id=? AND restaurant_id=?',record.request_id,client.restaurant_id);
  if(!selected)fail(409,'REQUEST_STATE_CONFLICT');
  if(changes(results[0]))ctx.waitUntil(drainEvents(env,client.restaurant_id));
  const added=!changes(results[0])&&changes(results[3]);
  if(added)ctx.waitUntil(drainEvents(env,client.restaurant_id));
  return json({requestId:selected.id,itemId:selected.itemId,status:selected.status,quantity:Number(selected.quantity)||1,sharedOperationalRequest:selected.id!==id},changes(results[0])?201:200);
 }

 // Restaurante: login e revogação de sessões
 if(m==='POST'&&p==='/api/v1/auth/login'){
  const body=await readBody(req),slug=String(body.restaurantSlug||'').toLowerCase(),password=String(body.password||'');
  await throttle(db,'restaurant-login',`${ip}:${slug}`,8,15*60000);
  const account=await one(db,`SELECT a.*,r.status FROM restaurant_accounts a JOIN restaurants r ON r.id=a.restaurant_id WHERE r.slug=?`,slug);
  if(!account||account.status!=='ACTIVE'||!(await verifyPassword(password,account.password_hash)))fail(401,'INVALID_CREDENTIALS');
  const token=randomToken(),at=now(),expires=new Date(today()+24*3600000).toISOString(),sid=randomId('rs_');
  const result=await exec(db,`INSERT INTO auth_sessions(id,restaurant_id,account_id,token_digest,created_at,expires_at,last_seen_at)
    SELECT ?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM auth_sessions WHERE restaurant_id=? AND revoked_at IS NULL AND expires_at>?)<3`,sid,account.restaurant_id,account.id,await digest(token),at,expires,at,account.restaurant_id,at);
  if(!changes(result))fail(409,'DEVICE_LIMIT_REACHED');
  return withCookie(json({expiresAt:expires}),cookie(env,'tooru_rest',token,24*3600));
 }
 if(m==='POST'&&p==='/api/v1/auth/logout'){
  const auth=await restaurantAuth(req,db);await exec(db,'UPDATE auth_sessions SET revoked_at=? WHERE id=?',now(),auth.id);
  notifyRevocation(auth.restaurant_id);
  return withCookie(new Response(null,{status:204}),noCookie(env,'tooru_rest'));
 }
 if(m==='GET'&&p==='/api/v1/restaurant/sessions'){
  const auth=await restaurantAuth(req,db);
  return json({currentSessionId:auth.id,sessions:await all(db,'SELECT id,created_at,last_seen_at,expires_at FROM auth_sessions WHERE restaurant_id=? AND revoked_at IS NULL AND expires_at>? ORDER BY created_at',auth.restaurant_id,now())});
 }
 matched=p.match(/^\/api\/v1\/restaurant\/sessions\/(rs_[a-f0-9-]+)$/);
 if(m==='DELETE'&&matched){
  const auth=await restaurantAuth(req,db),at=now(),target=matched[1];
  const results=await db.batch([
   db.prepare('UPDATE auth_sessions SET revoked_at=? WHERE id=? AND restaurant_id=? AND revoked_at IS NULL AND expires_at>?').bind(at,target,auth.restaurant_id,at),
   db.prepare("INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM auth_sessions WHERE id=? AND restaurant_id=? AND revoked_at=?)")
    .bind(randomId('aud_'),auth.restaurant_id,'RESTAURANT',auth.id,'OPERATOR_SESSION_REVOKED','AUTH_SESSION',target,at,target,auth.restaurant_id,at),
   ...newEvent(db,auth.restaurant_id,'sync.required',{reason:'OPERATOR_SESSION_REVOKED'},at,
    'EXISTS(SELECT 1 FROM auth_sessions WHERE id=? AND restaurant_id=? AND revoked_at=?)',[target,auth.restaurant_id,at])
  ]);
  if(!changes(results[0]))fail(404,'SESSION_NOT_ACTIVE');
  notifyRevocation(auth.restaurant_id);
  ctx.waitUntil(drainEvents(env,auth.restaurant_id));
  const response=new Response(null,{status:204});
  return target===auth.id?withCookie(response,noCookie(env,'tooru_rest')):response;
 }
 if(m==='POST'&&p==='/api/v1/restaurant/sessions/revoke-others'){
  const auth=await restaurantAuth(req,db),at=now();
  const results=await db.batch([
   db.prepare('UPDATE auth_sessions SET revoked_at=? WHERE restaurant_id=? AND id<>? AND revoked_at IS NULL AND expires_at>?')
     .bind(at,auth.restaurant_id,auth.id,at),
   db.prepare("INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM auth_sessions WHERE restaurant_id=? AND id<>? AND revoked_at=?)")
     .bind(randomId('aud_'),auth.restaurant_id,'RESTAURANT',auth.id,'OTHER_SESSIONS_REVOKED','RESTAURANT',auth.restaurant_id,at,auth.restaurant_id,auth.id,at),
   ...newEvent(db,auth.restaurant_id,'sync.required',{reason:'OTHER_SESSIONS_REVOKED'},at,
     'EXISTS(SELECT 1 FROM auth_sessions WHERE restaurant_id=? AND id<>? AND revoked_at=?)',[auth.restaurant_id,auth.id,at])
  ]);
  if(changes(results[0])){notifyRevocation(auth.restaurant_id);ctx.waitUntil(drainEvents(env,auth.restaurant_id));}
  return json({revoked:changes(results[0]),currentSessionPreserved:true});
 }
 if(m==='POST'&&p==='/api/v1/restaurant/password'){
  const auth=await restaurantAuth(req,db),body=await readBody(req);
  const current=typeof body.currentPassword==='string'?body.currentPassword:'';
  const next=body.newPassword,confirmation=body.confirmPassword;
  await throttle(db,'operator-password-change',auth.restaurant_id+':'+ip,5,15*60000);
  if(!validOperatorPassword(next))fail(422,'WEAK_NEW_PASSWORD');
  if(next!==confirmation)fail(422,'PASSWORD_CONFIRMATION_MISMATCH');
  const account=await one(db,'SELECT id,password_hash,credentials_version FROM restaurant_accounts WHERE id=? AND restaurant_id=?',auth.account_id,auth.restaurant_id);
  if(!account||!(await verifyPassword(current,account.password_hash)))fail(401,'INVALID_CURRENT_PASSWORD');
  if(await verifyPassword(next,account.password_hash))fail(409,'PASSWORD_UNCHANGED');
  const newHash=await hashPassword(next),at=now(),newVersion=Number(account.credentials_version)+1;
  // Atualizacao condicional: solicitacao concorrente derrotada nao revoga sessoes.
  const results=await db.batch([
   db.prepare('UPDATE restaurant_accounts SET password_hash=?,credentials_version=credentials_version+1 WHERE id=? AND restaurant_id=? AND password_hash=? AND credentials_version=?')
     .bind(newHash,account.id,auth.restaurant_id,account.password_hash,account.credentials_version),
   db.prepare("UPDATE auth_sessions SET revoked_at=? WHERE restaurant_id=? AND revoked_at IS NULL AND EXISTS (SELECT 1 FROM restaurant_accounts WHERE id=? AND restaurant_id=? AND password_hash=? AND credentials_version=?)")
     .bind(at,auth.restaurant_id,account.id,auth.restaurant_id,newHash,newVersion),
   db.prepare("INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM restaurant_accounts WHERE id=? AND restaurant_id=? AND password_hash=? AND credentials_version=?)")
     .bind(randomId('aud_'),auth.restaurant_id,'RESTAURANT',auth.id,'OPERATOR_PASSWORD_CHANGED','RESTAURANT_ACCOUNT',account.id,at,account.id,auth.restaurant_id,newHash,newVersion),
   ...newEvent(db,auth.restaurant_id,'sync.required',{reason:'OPERATOR_PASSWORD_CHANGED'},at,
     'EXISTS(SELECT 1 FROM restaurant_accounts WHERE id=? AND restaurant_id=? AND password_hash=? AND credentials_version=?)',
     [account.id,auth.restaurant_id,newHash,newVersion])
  ]);
  if(!changes(results[0]))fail(409,'PASSWORD_UPDATE_CONFLICT');
  notifyRevocation(auth.restaurant_id);
  ctx.waitUntil(drainEvents(env,auth.restaurant_id));
  return withCookie(json({saved:true,reauthenticate:true,sessionsRevoked:true}),noCookie(env,'tooru_rest'));
 }
 if(m==='GET'&&p==='/api/v1/restaurant/dashboard'){
  const auth=await restaurantAuth(req,db);
  const tables=await all(db,`SELECT t.id,t.label,t.status,ts.id AS occupancy_id,ts.opened_at,
     ((SELECT COUNT(*) FROM service_requests r WHERE r.table_session_id=ts.id AND r.status='PENDING')
      +(SELECT COUNT(*) FROM quick_requests q WHERE q.table_session_id=ts.id AND q.status='PENDING')) AS pending_count
     FROM tables t LEFT JOIN table_sessions ts ON ts.table_id=t.id AND ts.closed_at IS NULL
     WHERE t.restaurant_id=? AND t.service_kind='TABLE' ORDER BY t.label`,auth.restaurant_id);
  // Indicador só permanece até o primeiro chamado/atendimento posterior ao clique.
  // Se o garçom foi atendido, pending_count zera, mas o menu não deve reaparecer.
  // Correlacionar pela mesma ocupação e tenant, sem migrar o banco.
  const menuRows=await all(db,`SELECT json_extract(e.payload,'$.payload.occupancyId') AS occupancy_id,
    MAX(e.created_at) AS menu_viewed_at FROM event_outbox e
    WHERE e.restaurant_id=? AND e.event_type='menu.viewed' AND e.created_at>=?
      AND NOT EXISTS(
        SELECT 1 FROM service_requests r
        WHERE r.restaurant_id=e.restaurant_id
          AND r.table_session_id=json_extract(e.payload,'$.payload.occupancyId')
          AND (r.created_at>=e.created_at OR r.completed_at>=e.created_at OR r.closed_at>=e.created_at)
      )
      AND NOT EXISTS(
        SELECT 1 FROM quick_requests q
        WHERE q.restaurant_id=e.restaurant_id
          AND q.table_session_id=json_extract(e.payload,'$.payload.occupancyId')
          AND (q.created_at>=e.created_at OR q.completed_at>=e.created_at OR q.closed_at>=e.created_at)
      )
    GROUP BY json_extract(e.payload,'$.payload.occupancyId')`,
    auth.restaurant_id,new Date(today()-120_000).toISOString());
  const activityByVisit=new Map(menuRows.map(row=>[row.occupancy_id,row.menu_viewed_at]));
  const withMenuActivity:Row[]=tables.map(t=>({...t,
   menu_viewed_at:t.occupancy_id?activityByVisit.get(t.occupancy_id)??null:null}));
  const requests=await all(db,`SELECT r.id,r.table_session_id,r.type,r.created_at,t.id AS table_id,t.label AS table_label FROM service_requests r
    JOIN table_sessions ts ON ts.id=r.table_session_id JOIN tables t ON t.id=ts.table_id
    WHERE r.restaurant_id=? AND r.status='PENDING'
    ORDER BY CASE WHEN r.type='BILL' THEN 0 ELSE 1 END,r.created_at LIMIT 250`,auth.restaurant_id);
  const quickPending=await all(db,`SELECT q.id,q.table_session_id,'QUICK' AS type,q.item_id AS itemId,q.item_label AS itemLabel,q.quantity,q.created_at,
    t.id AS table_id,t.label AS table_label FROM quick_requests q
    JOIN table_sessions ts ON ts.id=q.table_session_id AND ts.restaurant_id=q.restaurant_id
    JOIN tables t ON t.id=ts.table_id AND t.restaurant_id=q.restaurant_id
    WHERE q.restaurant_id=? AND q.status='PENDING'
    ORDER BY q.created_at LIMIT 250`,auth.restaurant_id);
  const names=await loadDashboardCustomerNames(db,auth.restaurant_id,env.CUSTOMER_DATA_KEY,customerCollectionReady(env));
   const tablesWithCustomers=withMenuActivity.map(t=>({
    ...t,customerNames:t.occupancy_id?names.byVisit.get(t.occupancy_id)??[]:[]
   }));
   const catalogRow=await one(db,'SELECT content_json FROM restaurant_quick_catalog WHERE restaurant_id=?',auth.restaurant_id),catalog=parseQuickCatalog(catalogRow?.content_json);
   const orderedRequests=sortedOperationalRequests([...requests,...quickPending]).slice(0,250)
    .map(r=>({...r,...callRouting(catalog,String(r.type),r.itemId),customerNames:names.byRequest.get(r.id)??[]}));
  const version=await one(db,'SELECT last_version FROM restaurant_event_counters WHERE restaurant_id=?',auth.restaurant_id);
  return json({restaurant:auth.name,logoUrl:auth.logo_url,primaryColor:auth.primary_color,accentColor:auth.accent_color,tables:tablesWithCustomers,pendingRequests:orderedRequests,serverTime:now(),snapshotVersion:version?.last_version??0,expiresAt:auth.expires_at});
 }
 matched=p.match(/^\/api\/v1\/restaurant\/quick-requests\/(qreq_[a-f0-9-]+)\/complete$/);
 if(m==='POST'&&matched){
  const auth=await restaurantAuth(req,db);
  const quickRequest=await one(db,`SELECT q.*,ts.table_id,ts.closed_at AS table_closed FROM quick_requests q
   JOIN table_sessions ts ON ts.id=q.table_session_id AND ts.restaurant_id=q.restaurant_id
   WHERE q.id=? AND q.restaurant_id=?`,matched[1],auth.restaurant_id);
  if(!quickRequest)fail(404,'REQUEST_NOT_FOUND');
  if(quickRequest.status!=='PENDING'||quickRequest.table_closed)fail(409,'REQUEST_STATE_CONFLICT');
  const at=now();
  const results=await db.batch([
   db.prepare(`UPDATE quick_requests SET status='ATTENDED',completed_at=?,completed_by_session_id=?
    WHERE id=? AND restaurant_id=? AND status='PENDING'
      AND EXISTS(SELECT 1 FROM table_sessions WHERE id=? AND restaurant_id=? AND closed_at IS NULL)`)
    .bind(at,auth.id,quickRequest.id,auth.restaurant_id,quickRequest.table_session_id,auth.restaurant_id),
   db.prepare(`INSERT INTO quick_request_events(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref)
    SELECT ?,restaurant_id,id,'ATTENDED',?,'RESTAURANT',? FROM quick_requests
    WHERE id=? AND completed_at=? AND completed_by_session_id=?`).bind(randomId('qev_'),at,auth.id,quickRequest.id,at,auth.id),
   ...newEvent(db,auth.restaurant_id,'sync.required',{requestId:quickRequest.id,tableId:quickRequest.table_id},at,
    'EXISTS(SELECT 1 FROM quick_requests WHERE id=? AND completed_at=? AND completed_by_session_id=?)',[quickRequest.id,at,auth.id])
  ]);
  if(!changes(results[0]))fail(409,'REQUEST_STATE_CONFLICT');
  ctx.waitUntil(drainEvents(env,auth.restaurant_id));
  return json({status:'ATTENDED',tableReleased:false});
 }
 matched=p.match(/^\/api\/v1\/restaurant\/requests\/(req_[a-f0-9-]+)\/complete$/);
 if(m==='POST'&&matched){
  const auth=await restaurantAuth(req,db);
  const request=await one(db,`SELECT r.*,ts.table_id FROM service_requests r JOIN table_sessions ts ON ts.id=r.table_session_id
   WHERE r.id=? AND r.restaurant_id=?`,matched[1],auth.restaurant_id);
  if(!request)fail(404,'REQUEST_NOT_FOUND');
  if(request.status!=='PENDING')fail(409,'REQUEST_STATE_CONFLICT');
  const at=now(),bill=request.type==='BILL';
  const financialMode=bill&&!!(await one(db,`SELECT 1 AS active WHERE EXISTS(SELECT 1 FROM vertice_restaurant_modules WHERE restaurant_id=? AND orders_enabled=1) OR EXISTS(SELECT 1 FROM vertice_checks WHERE restaurant_id=? AND table_session_id=? AND closed_at IS NULL)`,auth.restaurant_id,auth.restaurant_id,request.table_session_id));
  const operations:Prepared[]=[db.prepare(`UPDATE service_requests SET status='ATTENDED',completed_at=?,completed_by_session_id=?
    WHERE id=? AND restaurant_id=? AND status='PENDING'`).bind(at,auth.id,request.id,auth.restaurant_id)];
  if(bill&&!financialMode){
    operations.push(db.prepare(`UPDATE service_requests SET status='CLOSED',closed_at=?,close_reason='BILL_COMPLETED'
     WHERE table_session_id=? AND restaurant_id=? AND id<>? AND status='PENDING' AND EXISTS
     (SELECT 1 FROM service_requests WHERE id=? AND status='ATTENDED' AND completed_by_session_id=? AND completed_at=?)`)
     .bind(at,request.table_session_id,auth.restaurant_id,request.id,request.id,auth.id,at));
    operations.push(db.prepare(`INSERT INTO request_events(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref)
      SELECT 'rev_'||lower(hex(randomblob(16))),restaurant_id,id,'CLOSED',?,'SYSTEM',? FROM service_requests
      WHERE table_session_id=? AND restaurant_id=? AND id<>? AND status='CLOSED'
       AND closed_at=? AND close_reason='BILL_COMPLETED'`)
      .bind(at,'BILL_COMPLETED',request.table_session_id,auth.restaurant_id,request.id,at));
    operations.push(db.prepare(`UPDATE quick_requests SET status='CLOSED',closed_at=?,close_reason='BILL_COMPLETED'
     WHERE table_session_id=? AND restaurant_id=? AND status='PENDING' AND EXISTS
     (SELECT 1 FROM service_requests WHERE id=? AND status='ATTENDED' AND completed_by_session_id=? AND completed_at=?)`)
     .bind(at,request.table_session_id,auth.restaurant_id,request.id,auth.id,at));
    operations.push(db.prepare(`INSERT INTO quick_request_events(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref)
     SELECT 'qev_'||lower(hex(randomblob(16))),restaurant_id,id,'CLOSED',?,'SYSTEM',? FROM quick_requests
     WHERE table_session_id=? AND restaurant_id=? AND status='CLOSED' AND closed_at=? AND close_reason='BILL_COMPLETED'`)
     .bind(at,'BILL_COMPLETED',request.table_session_id,auth.restaurant_id,at));
    operations.push(db.prepare(`UPDATE table_sessions SET closed_at=?,close_reason='BILL_COMPLETED' WHERE id=? AND restaurant_id=? AND closed_at IS NULL
      AND EXISTS(SELECT 1 FROM service_requests WHERE id=? AND status='ATTENDED' AND completed_by_session_id=? AND completed_at=?)`)
      .bind(at,request.table_session_id,auth.restaurant_id,request.id,auth.id,at));
    operations.push(db.prepare(`UPDATE client_sessions SET revoked_at=? WHERE table_session_id=? AND restaurant_id=? AND revoked_at IS NULL
      AND EXISTS(SELECT 1 FROM table_sessions WHERE id=? AND closed_at=? AND close_reason='BILL_COMPLETED')`)
      .bind(at,request.table_session_id,auth.restaurant_id,request.table_session_id,at));
  }
  operations.push(db.prepare(`INSERT INTO request_events(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref)
    SELECT ?,restaurant_id,id,'ATTENDED',?,'RESTAURANT',? FROM service_requests WHERE id=? AND completed_at=? AND completed_by_session_id=?`)
    .bind(randomId('rev_'),at,auth.id,request.id,at,auth.id));
  operations.push(...newEvent(db,auth.restaurant_id,'sync.required',{requestId:request.id,tableId:request.table_id},at,
   'EXISTS(SELECT 1 FROM service_requests WHERE id=? AND completed_at=? AND completed_by_session_id=?)',[request.id,at,auth.id]));
  const results=await db.batch(operations);if(!changes(results[0]))fail(409,'REQUEST_STATE_CONFLICT');
  ctx.waitUntil(drainEvents(env,auth.restaurant_id));
  return json({status:'ATTENDED',tableReleased:bill&&!financialMode});
 }

 // P3.5: operação em massa restrita a um único tenant, atômica em D1.
 // Identificador temporário isolado por operação evita duplicar efeitos
 // mesmo quando duas solicitações concorrentes usam o mesmo milissegundo.
 if(m==='POST'&&p==='/api/v1/restaurant/tables/release-all'){
  const auth=await restaurantAuth(req,db),body=await readBody(req);
  if(body.confirmation!=='RELEASE_ALL_TABLES')fail(422,'BULK_RELEASE_CONFIRMATION_REQUIRED');
  await throttle(db,'bulk-release',auth.restaurant_id+':'+auth.id,5,60_000);
  const at=now(),marker='TABLES_BULK_RELEASED:'+randomId('op_');
  const sameBatch="restaurant_id=? AND closed_at=? AND close_reason=?";
  const operations:Prepared[]=[
   db.prepare(`UPDATE table_sessions SET closed_at=?,close_reason=?
     WHERE restaurant_id=? AND closed_at IS NULL AND EXISTS(SELECT 1 FROM tables t WHERE t.restaurant_id=table_sessions.restaurant_id AND t.id=table_sessions.table_id AND t.service_kind='TABLE')`).bind(at,marker,auth.restaurant_id),
   db.prepare(`UPDATE service_requests SET status='CLOSED',closed_at=?,close_reason='TABLES_BULK_RELEASED'
     WHERE restaurant_id=? AND status='PENDING' AND table_session_id IN(
       SELECT id FROM table_sessions WHERE ${sameBatch})`)
     .bind(at,auth.restaurant_id,auth.restaurant_id,at,marker),
   db.prepare(`INSERT INTO request_events(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref)
     SELECT 'rev_'||lower(hex(randomblob(16))),restaurant_id,id,'CLOSED',?,'SYSTEM',?
     FROM service_requests WHERE restaurant_id=? AND status='CLOSED'
       AND closed_at=? AND close_reason='TABLES_BULK_RELEASED'
       AND table_session_id IN(SELECT id FROM table_sessions WHERE ${sameBatch})`)
     .bind(at,'TABLES_BULK_RELEASED',auth.restaurant_id,at,auth.restaurant_id,at,marker),
   db.prepare(`UPDATE quick_requests SET status='CLOSED',closed_at=?,close_reason='TABLES_BULK_RELEASED'
     WHERE restaurant_id=? AND status='PENDING' AND table_session_id IN(
       SELECT id FROM table_sessions WHERE ${sameBatch})`)
     .bind(at,auth.restaurant_id,auth.restaurant_id,at,marker),
   db.prepare(`INSERT INTO quick_request_events(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref)
     SELECT 'qev_'||lower(hex(randomblob(16))),restaurant_id,id,'CLOSED',?,'SYSTEM',? FROM quick_requests
     WHERE restaurant_id=? AND status='CLOSED' AND closed_at=? AND close_reason='TABLES_BULK_RELEASED'
       AND table_session_id IN(SELECT id FROM table_sessions WHERE ${sameBatch})`)
     .bind(at,'TABLES_BULK_RELEASED',auth.restaurant_id,at,auth.restaurant_id,at,marker),
   db.prepare(`UPDATE client_sessions SET revoked_at=? WHERE revoked_at IS NULL
     AND restaurant_id=? AND table_session_id IN(
       SELECT id FROM table_sessions WHERE ${sameBatch})`)
     .bind(at,auth.restaurant_id,auth.restaurant_id,at,marker),
   db.prepare(`INSERT INTO audit_logs(
     id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at,metadata)
     SELECT ?,?,'RESTAURANT',?,'TABLES_BULK_RELEASED','RESTAURANT',?,?,json_object(
       'releasedTables',(SELECT COUNT(*) FROM table_sessions WHERE ${sameBatch}))
     WHERE EXISTS(SELECT 1 FROM table_sessions WHERE ${sameBatch})`)
     .bind(randomId('aud_'),auth.restaurant_id,auth.id,auth.restaurant_id,at,
       auth.restaurant_id,at,marker,auth.restaurant_id,at,marker),
   ...newEvent(db,auth.restaurant_id,'sync.required',{reason:'TABLES_BULK_RELEASED'},at,
      'EXISTS(SELECT 1 FROM table_sessions WHERE '+sameBatch+')',
      [auth.restaurant_id,at,marker]),
   // Restaurar os códigos estáveis de encerramento após registrar o evento.
   db.prepare(`UPDATE table_sessions SET close_reason='TABLES_BULK_RELEASED'
     WHERE ${sameBatch}`).bind(auth.restaurant_id,at,marker)
  ];
  const results=await db.batch(operations);
  const released=changes(results[0]);
  if(released>0)ctx.waitUntil(drainEvents(env,auth.restaurant_id));
  return json({released,tableReleased:released>0});
 }
 matched=p.match(/^\/api\/v1\/restaurant\/tables\/(tbl_[a-f0-9-]+)\/release$/);
 if(m==='POST'&&matched){
  const auth=await restaurantAuth(req,db),body=await readBody(req);
  const reason=String(body.reason||'').trim();if(reason.length<5||reason.length>200)fail(422,'RELEASE_REASON_REQUIRED');
  const at=now();const row=await one(db,'SELECT id FROM tables WHERE id=? AND restaurant_id=?',matched[1],auth.restaurant_id);if(!row)fail(404,'TABLE_NOT_FOUND');
  const operations=closeTableStatements(db,auth.restaurant_id,matched[1],'TABLE_MANUALLY_RELEASED',auth.id,at);
  // A motivação detalhada fica em log restrito, não vai para os clientes.
  operations.push(db.prepare(`INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at,metadata)
    SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM table_sessions WHERE restaurant_id=? AND table_id=? AND closed_at=? AND close_reason='TABLE_MANUALLY_RELEASED')`)
    .bind(randomId('aud_'),auth.restaurant_id,'RESTAURANT',auth.id,'MANUAL_RELEASE_REASON','TABLE',matched[1],at,JSON.stringify({reason}),auth.restaurant_id,matched[1],at));
  const results=await db.batch(operations);if(!changes(results[0]))fail(409,'TABLE_NOT_OCCUPIED');
  ctx.waitUntil(drainEvents(env,auth.restaurant_id));return json({tableReleased:true});
 }
 // Apenas preferência visual da tela NFC, sem alterar a ordem de prioridade da fila.
 if(m==='GET'&&p==='/api/v1/restaurant/nfc-button-order'){
  const auth=await restaurantAuth(req,db);
  const row=await one(db,'SELECT order_json,version FROM restaurant_nfc_button_order WHERE restaurant_id=?',auth.restaurant_id);
  return json({order:row?parseNfcButtonOrder(row.order_json):[...DEFAULT_NFC_BUTTON_ORDER],version:Number(row?.version??0)});
 }
 if(m==='PUT'&&p==='/api/v1/restaurant/nfc-button-order'){
  const auth=await restaurantAuth(req,db),body=await readBody(req);
  const order=normalizeNfcButtonOrder(body.order),version=body.version;
  if(!order||typeof version!=='number'||!Number.isSafeInteger(version)||version<0)fail(422,'INVALID_NFC_BUTTON_ORDER');
  await throttle(db,'nfc-button-order-update',auth.restaurant_id+':'+auth.id,20,60_000);
  const stored=await one(db,'SELECT version FROM restaurant_nfc_button_order WHERE restaurant_id=?',auth.restaurant_id);
  if(Number(stored?.version??0)!==version)fail(409,'NFC_BUTTON_ORDER_CONFLICT');
  const result=await exec(db,`INSERT INTO restaurant_nfc_button_order(restaurant_id,order_json,version,updated_at)
    VALUES(?,?,1,?) ON CONFLICT(restaurant_id) DO UPDATE
    SET order_json=excluded.order_json,version=restaurant_nfc_button_order.version+1,updated_at=excluded.updated_at
    WHERE restaurant_nfc_button_order.version=?`,auth.restaurant_id,JSON.stringify(order),now(),version);
  if(changes(result)!==1)fail(409,'NFC_BUTTON_ORDER_CONFLICT');
  const updated=await one(db,'SELECT version FROM restaurant_nfc_button_order WHERE restaurant_id=?',auth.restaurant_id);
  await exec(db,'INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at,metadata) VALUES(?,?,?,?,?,?,?,?,?)',
   randomId('aud_'),auth.restaurant_id,'RESTAURANT',auth.id,'NFC_BUTTON_ORDER_UPDATED','RESTAURANT',auth.restaurant_id,now(),JSON.stringify({version:updated?.version,order}));
  return json({saved:true,version:Number(updated?.version),order});
 }
 // Catálogo de itens simples, sem preço, com escopo de tenant e edição otimista.
 if(m==='GET'&&p==='/api/v1/restaurant/quick-catalog'){
  const auth=await restaurantAuth(req,db);
  const row=await one(db,'SELECT content_json,version FROM restaurant_quick_catalog WHERE restaurant_id=?',auth.restaurant_id);
  return json({items:row?parseQuickCatalog(row.content_json):DEFAULT_QUICK_ITEMS.map(i=>({...i})),version:Number(row?.version??0)});
 }
 if(m==='PUT'&&p==='/api/v1/restaurant/quick-catalog'){
  const auth=await restaurantAuth(req,db),body=await readBody(req);
  const items=normalizeQuickCatalog(body.items),version=body.version;
  if(!items||typeof version!=='number'||!Number.isSafeInteger(version)||version<0)fail(422,'INVALID_QUICK_CATALOG');
  await throttle(db,'quick-catalog-update',auth.restaurant_id+':'+auth.id,20,60_000);
  const row=await one(db,'SELECT version FROM restaurant_quick_catalog WHERE restaurant_id=?',auth.restaurant_id);
  if(Number(row?.version??0)!==version)fail(409,'QUICK_CATALOG_CONFLICT');
  const result=await exec(db,`INSERT INTO restaurant_quick_catalog(restaurant_id,content_json,version,updated_at)
    VALUES(?,?,1,?) ON CONFLICT(restaurant_id) DO UPDATE
    SET content_json=excluded.content_json,version=restaurant_quick_catalog.version+1,updated_at=excluded.updated_at
    WHERE restaurant_quick_catalog.version=?`,auth.restaurant_id,JSON.stringify(items),now(),version);
  if(changes(result)!==1)fail(409,'QUICK_CATALOG_CONFLICT');
  const updated=await one(db,'SELECT version FROM restaurant_quick_catalog WHERE restaurant_id=?',auth.restaurant_id);
  await exec(db,'INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at,metadata) VALUES(?,?,?,?,?,?,?,?,?)',
    randomId('aud_'),auth.restaurant_id,'RESTAURANT',auth.id,'QUICK_CATALOG_UPDATED','RESTAURANT',auth.restaurant_id,now(),
    JSON.stringify({version:updated?.version,totalItems:items.length,enabledItems:items.filter(i=>i.enabled).length}));
  return json({saved:true,version:Number(updated?.version),items});
 }
 // Conteúdo público: operadores editam somente o próprio restaurante.
 // Edição versionada para não sobrescrever alterações feitas em outra sessão.
 if(m==='GET'&&p==='/api/v1/restaurant/guest-content'){
  const auth=await restaurantAuth(req,db);
  const row=await one(db,'SELECT content_json,version FROM restaurant_guest_content WHERE restaurant_id=?',auth.restaurant_id);
  return json({content:row?parseGuestContent(row.content_json):emptyGuestContent(),version:Number(row?.version??0)});
 }
 if(m==='PUT'&&p==='/api/v1/restaurant/guest-content'){
  const auth=await restaurantAuth(req,db),body=await readBody(req);
  const content=normalizeGuestContent(body.content),version=body.version;
  if(!content||typeof version!=='number'||!Number.isSafeInteger(version)||version<0)fail(422,'INVALID_GUEST_CONTENT');
  const stored=await one(db,'SELECT version FROM restaurant_guest_content WHERE restaurant_id=?',auth.restaurant_id);
  if((stored?Number(stored.version):0)!==version)fail(409,'GUEST_CONTENT_CONFLICT');
  const result=await exec(db,`INSERT INTO restaurant_guest_content(restaurant_id,content_json,version,updated_at)
   VALUES(?,?,1,?) ON CONFLICT(restaurant_id) DO UPDATE
   SET content_json=excluded.content_json,version=restaurant_guest_content.version+1,updated_at=excluded.updated_at
   WHERE restaurant_guest_content.version=?`,auth.restaurant_id,JSON.stringify(content),now(),version);
  if(changes(result)!==1)fail(409,'GUEST_CONTENT_CONFLICT');
  const updated=await one(db,'SELECT version FROM restaurant_guest_content WHERE restaurant_id=?',auth.restaurant_id);
  await exec(db,'INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at,metadata) VALUES(?,?,?,?,?,?,?,?,?)',
   randomId('aud_'),auth.restaurant_id,'RESTAURANT',auth.id,'GUEST_CONTENT_UPDATED','RESTAURANT',auth.restaurant_id,now(),
   JSON.stringify({version:updated?.version,enabledFields:[...['wifi','hours','accessibility','notice'].filter(k=>content[k as 'wifi'|'hours'|'accessibility'|'notice'].enabled),...Object.keys(content.social).filter(k=>content.social[k as keyof typeof content.social].enabled)]}));
  return json({saved:true,version:Number(updated?.version),content});
 }
 // E6 (06/12/2026): campanhas da página do cliente. Contagem de "Quero aproveitar" do mês vem dos chamados já gravados.
 if(m==='GET'&&p==='/api/v1/restaurant/campaigns'){
  const auth=await restaurantAuth(req,db);
  const row=await one(db,'SELECT content_json,version FROM restaurant_campaigns WHERE restaurant_id=?',auth.restaurant_id);
  const counts=await all(db,`SELECT substr(item_id,4) AS id,COUNT(*) AS n FROM quick_requests
    WHERE restaurant_id=? AND retention_month=? AND substr(item_id,1,3)='cp_' GROUP BY item_id`,auth.restaurant_id,monthKey(new Date(now()),auth.timezone));
  return json({campaigns:parseCampaigns(row?.content_json),version:Number(row?.version??0),interestThisMonth:Object.fromEntries(counts.map(c=>[String(c.id),Number(c.n)]))});
 }
 if(m==='PUT'&&p==='/api/v1/restaurant/campaigns'){
  const auth=await restaurantAuth(req,db),body=await readBody(req);
  const campaigns=normalizeCampaigns(body.campaigns),version=body.version;
  if(!campaigns||typeof version!=='number'||!Number.isSafeInteger(version)||version<0)fail(422,'INVALID_CAMPAIGNS');
  const stored=await one(db,'SELECT version FROM restaurant_campaigns WHERE restaurant_id=?',auth.restaurant_id);
  if((stored?Number(stored.version):0)!==version)fail(409,'CAMPAIGNS_CONFLICT');
  const at=now(),result=await exec(db,`INSERT INTO restaurant_campaigns(restaurant_id,content_json,version,updated_at)
   VALUES(?,?,1,?) ON CONFLICT(restaurant_id) DO UPDATE
   SET content_json=excluded.content_json,version=restaurant_campaigns.version+1,updated_at=excluded.updated_at
   WHERE restaurant_campaigns.version=?`,auth.restaurant_id,JSON.stringify(campaigns),at,version);
  if(changes(result)!==1)fail(409,'CAMPAIGNS_CONFLICT');
  const updated=await one(db,'SELECT version FROM restaurant_campaigns WHERE restaurant_id=?',auth.restaurant_id);
  await exec(db,'INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at,metadata) VALUES(?,?,?,?,?,?,?,?,?)',
   randomId('aud_'),auth.restaurant_id,'RESTAURANT',auth.id,'CAMPAIGNS_UPDATED','RESTAURANT',auth.restaurant_id,at,
   JSON.stringify({version:updated?.version,total:campaigns.length,enabled:campaigns.filter(c=>c.enabled).length}));
  return json({saved:true,version:Number(updated?.version),campaigns});
 }
 // E8 (06/12/2026): indicadores. Só leitura e só contagens (nenhum nome, telefone ou mesa). Cada bloco só aparece com o módulo de origem ativo.
 if(m==='GET'&&p==='/api/v1/restaurant/indicators'){
  const auth=await restaurantAuth(req,db),period=parseIndicatorPeriod(url.searchParams.get('days'));
  if(period===null)fail(422,'INVALID_INDICATOR_PERIOD');
  const at=now(),since=indicatorSince(at,period),fromMonth=monthKey(new Date(since),auth.timezone);
  const sources=await one(db,`SELECT COALESCE(vm.menu_enabled,0) AS menu_on,
    CASE WHEN COALESCE(vm.loyalty_enabled,0)=1 AND COALESCE(vm.staff_enabled,0)=1 THEN 1 ELSE 0 END AS club_on,
    COALESCE(ss.enabled,0) AS survey_on,COALESCE(ws.enabled,0) AS queue_on,rc.content_json AS campaigns_json
   FROM restaurants r LEFT JOIN vertice_restaurant_modules vm ON vm.restaurant_id=r.id
   LEFT JOIN restaurant_satisfaction_settings ss ON ss.restaurant_id=r.id
   LEFT JOIN restaurant_waitlist_settings ws ON ws.restaurant_id=r.id
   LEFT JOIN restaurant_campaigns rc ON rc.restaurant_id=r.id WHERE r.id=?`,auth.restaurant_id);
  const callRows=`SELECT type AS kind,status,created_at,completed_at FROM service_requests WHERE restaurant_id=? AND retention_month>=? AND created_at>=?
   UNION ALL SELECT 'QUICK',status,created_at,completed_at FROM quick_requests WHERE restaurant_id=? AND retention_month>=? AND created_at>=?`;
  const callArgs=[auth.restaurant_id,fromMonth,since,auth.restaurant_id,fromMonth,since];
  const callTotals=await one(db,`SELECT COUNT(*) AS total,COALESCE(SUM(kind='WAITER'),0) AS waiter,COALESCE(SUM(kind='BILL'),0) AS bill,COALESCE(SUM(kind='QUICK'),0) AS quick,
    COALESCE(SUM(status='ATTENDED' AND completed_at IS NOT NULL),0) AS attended,
    AVG(CASE WHEN status='ATTENDED' AND completed_at IS NOT NULL THEN (julianday(completed_at)-julianday(created_at))*1440 END) AS avg_minutes,
    COALESCE(SUM(status='ATTENDED' AND completed_at IS NOT NULL AND (julianday(completed_at)-julianday(created_at))*1440<=?),0) AS on_time
   FROM (${callRows})`,INDICATOR_QUICK_MINUTES,...callArgs);
  const hourRows=await all(db,`SELECT substr(created_at,1,13) AS hour,COUNT(*) AS n FROM (${callRows}) GROUP BY hour LIMIT 800`,...callArgs);
  const labelRows=await all(db,`SELECT CASE WHEN substr(item_id,1,3)='mp_' THEN 'MENU' WHEN substr(item_id,1,3)='cp_' THEN 'CAMPAIGN' ELSE 'QUICK' END AS source,
    item_label AS label,COUNT(*) AS n FROM quick_requests WHERE restaurant_id=? AND retention_month>=? AND created_at>=?
   GROUP BY source,item_label ORDER BY n DESC LIMIT 300`,auth.restaurant_id,fromMonth,since);
  const occupancy=await one(db,`SELECT COUNT(*) AS total,AVG(CASE WHEN closed_at IS NOT NULL THEN (julianday(closed_at)-julianday(opened_at))*1440 END) AS avg_minutes
   FROM table_sessions s WHERE restaurant_id=? AND opened_at>=? AND EXISTS(SELECT 1 FROM tables t WHERE t.restaurant_id=s.restaurant_id AND t.id=s.table_id AND t.service_kind='TABLE')`,auth.restaurant_id,since);
  const bySource=(source:string)=>rankedLabels(labelRows.filter(r=>r.source===source));
  const campaignsOn=parseCampaigns(sources?.campaigns_json).length>0;
  let survey=null,queue=null,club=null;
  if(sources?.survey_on===1){
   const s=summarizeSatisfaction(await all(db,'SELECT rating,tags_json FROM satisfaction_responses WHERE restaurant_id=? AND created_at>=? LIMIT 5000',auth.restaurant_id,since));
   survey={count:s.count,average:s.average,distribution:s.distribution};
  }
  if(sources?.queue_on===1){
   const hours=Math.min(INDICATOR_WAITLIST_HOURS,period*24),queueSince=new Date(Date.parse(at)-hours*3600000).toISOString();
   const q=await one(db,`SELECT COUNT(*) AS joined,COALESCE(SUM(status='SEATED'),0) AS seated,COALESCE(SUM(status IN ('LEFT','REMOVED')),0) AS gave_up,
     AVG(CASE WHEN called_at IS NOT NULL THEN (julianday(called_at)-julianday(created_at))*1440 END) AS avg_wait
    FROM waitlist_entries WHERE restaurant_id=? AND created_at>=?`,auth.restaurant_id,queueSince);
   queue={hours,joined:Number(q?.joined??0),seated:Number(q?.seated??0),gaveUp:Number(q?.gave_up??0),averageWaitMinutes:roundMinutes(q?.avg_wait)};
  }
  if(sources?.club_on===1){
   const c=await one(db,`SELECT (SELECT COUNT(*) FROM vertice_club_members WHERE restaurant_id=? AND status='ACTIVE') AS members,
     (SELECT COUNT(*) FROM vertice_club_members WHERE restaurant_id=? AND status='ACTIVE' AND joined_at>=?) AS new_members,
     (SELECT COALESCE(SUM(l.points),0) FROM vertice_club_ledger l WHERE l.restaurant_id=? AND l.kind='EARN' AND l.occurred_at>=?
       AND NOT EXISTS(SELECT 1 FROM vertice_club_ledger x WHERE x.restaurant_id=l.restaurant_id AND x.reversal_of=l.id)) AS earned,
     (SELECT COUNT(*) FROM vertice_club_ledger l WHERE l.restaurant_id=? AND l.kind='REDEEM' AND l.occurred_at>=?
       AND NOT EXISTS(SELECT 1 FROM vertice_club_ledger x WHERE x.restaurant_id=l.restaurant_id AND x.reversal_of=l.id)) AS redemptions`,
    auth.restaurant_id,auth.restaurant_id,since,auth.restaurant_id,since,auth.restaurant_id,since);
   club={members:Number(c?.members??0),newMembers:Number(c?.new_members??0),pointsEarned:Number(c?.earned??0),redemptions:Number(c?.redemptions??0)};
  }
  return json({period,since,onTimeMinutes:INDICATOR_QUICK_MINUTES,
   calls:{total:Number(callTotals?.total??0),waiter:Number(callTotals?.waiter??0),bill:Number(callTotals?.bill??0),quick:Number(callTotals?.quick??0),
    attended:Number(callTotals?.attended??0),averageMinutes:roundMinutes(callTotals?.avg_minutes),onTimePercent:percent(callTotals?.on_time,callTotals?.attended),
    byHour:localHourHistogram(hourRows,auth.timezone),topQuick:bySource('QUICK')},
   tables:{occupancies:Number(occupancy?.total??0),averageMinutes:roundMinutes(occupancy?.avg_minutes)},
   menuInterest:sources?.menu_on===1?bySource('MENU'):null,campaigns:campaignsOn?bySource('CAMPAIGN'):null,
   satisfaction:survey,waitlist:queue,club});
 }
 // E7 (06/12/2026): pesquisa de satisfação no painel: liga/desliga e resumo dos últimos 30 dias.
 if(m==='GET'&&p==='/api/v1/restaurant/satisfaction'){
  const auth=await restaurantAuth(req,db);
  const satisfactionSettings=await one(db,'SELECT enabled FROM restaurant_satisfaction_settings WHERE restaurant_id=?',auth.restaurant_id);
  const rows=await all(db,'SELECT rating,tags_json FROM satisfaction_responses WHERE restaurant_id=? AND created_at>=? LIMIT 5000',
   auth.restaurant_id,new Date(Date.parse(now())-30*86400000).toISOString());
  return json({enabled:satisfactionSettings?.enabled===1,summary:summarizeSatisfaction(rows)});
 }
 if(m==='PUT'&&p==='/api/v1/restaurant/satisfaction'){
  const auth=await restaurantAuth(req,db),body=await readBody(req);
  if(typeof body.enabled!=='boolean')fail(422,'INVALID_SATISFACTION_SETTINGS');
  const at=now();
  await exec(db,`INSERT INTO restaurant_satisfaction_settings(restaurant_id,enabled,updated_at) VALUES(?,?,?)
   ON CONFLICT(restaurant_id) DO UPDATE SET enabled=excluded.enabled,updated_at=excluded.updated_at`,auth.restaurant_id,body.enabled?1:0,at);
  await exec(db,'INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at,metadata) VALUES(?,?,?,?,?,?,?,?,?)',
   randomId('aud_'),auth.restaurant_id,'RESTAURANT',auth.id,'SATISFACTION_UPDATED','RESTAURANT',auth.restaurant_id,at,JSON.stringify({enabled:body.enabled}));
  return json({enabled:body.enabled});
 }
 // E7 (06/12/2026): fila de espera no painel: liga/desliga, link próprio e ações Chamar / Sentou / Remover.
 if(m==='GET'&&p==='/api/v1/restaurant/waitlist'){
  const auth=await restaurantAuth(req,db);
  await exec(db,'DELETE FROM waitlist_entries WHERE restaurant_id=? AND created_at<?',auth.restaurant_id,new Date(Date.parse(now())-WAITLIST_KEEP_DAYS*86400000).toISOString());
  const waitSettings=await one(db,'SELECT enabled,public_id FROM restaurant_waitlist_settings WHERE restaurant_id=?',auth.restaurant_id);
  const rows=await all(db,`SELECT id,name,party_size,phone,status,created_at,called_at FROM waitlist_entries WHERE restaurant_id=? AND status IN ('WAITING','CALLED') ORDER BY created_at,id LIMIT ?`,auth.restaurant_id,WAITLIST_MAX_ACTIVE);
  const seated=await one(db,`SELECT COUNT(*) AS n FROM waitlist_entries WHERE restaurant_id=? AND status='SEATED'`,auth.restaurant_id);
  return json({enabled:waitSettings?.enabled===1,publicId:waitSettings?.public_id??null,seatedRecently:Number(seated?.n??0),
   entries:rows.map(r=>({id:r.id,name:r.name,partySize:Number(r.party_size),status:r.status,createdAt:r.created_at,calledAt:r.called_at??null,
    whatsappUrl:waitlistWhatsapp(r.phone??null,auth.name)}))});
 }
 if(m==='PUT'&&p==='/api/v1/restaurant/waitlist'){
  const auth=await restaurantAuth(req,db),body=await readBody(req);
  if(typeof body.enabled!=='boolean')fail(422,'INVALID_WAITLIST_SETTINGS');
  const at=now();
  await exec(db,`INSERT INTO restaurant_waitlist_settings(restaurant_id,enabled,public_id,updated_at) VALUES(?,?,?,?)
   ON CONFLICT(restaurant_id) DO UPDATE SET enabled=excluded.enabled,updated_at=excluded.updated_at`,auth.restaurant_id,body.enabled?1:0,randomId('wl_'),at);
  await exec(db,'INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at,metadata) VALUES(?,?,?,?,?,?,?,?,?)',
   randomId('aud_'),auth.restaurant_id,'RESTAURANT',auth.id,'WAITLIST_UPDATED','RESTAURANT',auth.restaurant_id,at,JSON.stringify({enabled:body.enabled}));
  const waitSettings=await one(db,'SELECT enabled,public_id FROM restaurant_waitlist_settings WHERE restaurant_id=?',auth.restaurant_id);
  return json({enabled:waitSettings?.enabled===1,publicId:waitSettings?.public_id});
 }
 const waitAction=p.match(/^\/api\/v1\/restaurant\/waitlist\/(wle_[A-Za-z0-9_-]{6,80})\/(call|seat|remove)$/);
 if(m==='POST'&&waitAction){
  const auth=await restaurantAuth(req,db);await readBody(req);
  const action=WAITLIST_ACTIONS[waitAction[2] as WaitlistAction],at=now();
  const result=await exec(db,`UPDATE waitlist_entries SET status=?,called_at=CASE WHEN ?='CALLED' THEN ? ELSE called_at END,finished_at=CASE WHEN ?='CALLED' THEN NULL ELSE ? END
    WHERE id=? AND restaurant_id=? AND status IN (${action.from.map(()=>'?').join(',')})`,action.to,action.to,at,action.to,at,waitAction[1],auth.restaurant_id,...action.from);
  if(changes(result)!==1)fail(409,'WAITLIST_STATE_CONFLICT');
  return json({id:waitAction[1],status:action.to});
 }
 // 3.8-C: operadores editam apenas seu próprio link de avaliação Google.
 if(m==='GET'&&p==='/api/v1/restaurant/google-review'){
  const auth=await restaurantAuth(req,db);
  const row=await one(db,'SELECT enabled,review_url,version FROM restaurant_google_review_settings WHERE restaurant_id=?',auth.restaurant_id);
  return json({settings:parseGoogleReviewSettings(row?.enabled,row?.review_url),version:Number(row?.version??0)});
 }
 if(m==='PUT'&&p==='/api/v1/restaurant/google-review'){
  const auth=await restaurantAuth(req,db),body=await readBody(req);
  const settings=normalizeGoogleReviewSettings(body.settings),version=body.version;
  if(!settings||typeof version!=='number'||!Number.isSafeInteger(version)||version<0)fail(422,'INVALID_GOOGLE_REVIEW_SETTINGS');
  await throttle(db,'google-review-update',auth.restaurant_id+':'+auth.id,20,60_000);
  const current=await one(db,'SELECT version FROM restaurant_google_review_settings WHERE restaurant_id=?',auth.restaurant_id);
  if(Number(current?.version??0)!==version)fail(409,'GOOGLE_REVIEW_CONFLICT');
  const result=await exec(db,`INSERT INTO restaurant_google_review_settings(restaurant_id,enabled,review_url,version,updated_at)
    VALUES(?,?,?,1,?) ON CONFLICT(restaurant_id) DO UPDATE SET
    enabled=excluded.enabled,review_url=excluded.review_url,
    version=restaurant_google_review_settings.version+1,updated_at=excluded.updated_at
    WHERE restaurant_google_review_settings.version=?`,
    auth.restaurant_id,settings.enabled?1:0,settings.url,now(),version);
  if(changes(result)!==1)fail(409,'GOOGLE_REVIEW_CONFLICT');
  const updated=await one(db,'SELECT version FROM restaurant_google_review_settings WHERE restaurant_id=?',auth.restaurant_id);
  await exec(db,'INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at,metadata) VALUES(?,?,?,?,?,?,?,?,?)',
    randomId('aud_'),auth.restaurant_id,'RESTAURANT',auth.id,'GOOGLE_REVIEW_UPDATED','RESTAURANT',auth.restaurant_id,now(),
    JSON.stringify({enabled:settings.enabled,version:updated?.version}));
  return json({saved:true,settings,version:Number(updated?.version)});
 }
 if(m==='GET'&&p==='/api/v1/restaurant/settings'){
   const auth=await restaurantAuth(req,db);const settings=await one(db,'SELECT sound_enabled,sound_id,table_view_mode FROM restaurant_settings WHERE restaurant_id=?',auth.restaurant_id);
   return json({soundEnabled:!!settings?.sound_enabled,soundId:settings?.sound_id||'soft',tableViewMode:settings?.table_view_mode||'AUTO',sounds:['soft','classic','discreet']});
 }
 if(m==='PATCH'&&p==='/api/v1/restaurant/settings'){
   const auth=await restaurantAuth(req,db),body=await readBody(req);
   // Som e visualização são preferências independentes: não sobrescrever a escolha
   // feita em outra sessão enquanto o operador atualiza apenas o alerta.
   const soundUpdate=body.soundEnabled!==undefined||body.soundId!==undefined;
   const viewUpdate=body.tableViewMode!==undefined;
   if(!soundUpdate&&!viewUpdate)fail(422,'INVALID_SETTINGS');
   if(soundUpdate&&(typeof body.soundEnabled!=='boolean'||!['soft','classic','discreet'].includes(String(body.soundId))))fail(422,'INVALID_SETTINGS');
   if(viewUpdate&&!(typeof body.tableViewMode==='string'&&['AUTO','COMFORTABLE','COMPACT'].includes(body.tableViewMode)))fail(422,'INVALID_SETTINGS');
   if(soundUpdate)await exec(db,'INSERT INTO restaurant_settings(restaurant_id,sound_enabled,sound_id,updated_at) VALUES(?,?,?,?) ON CONFLICT(restaurant_id) DO UPDATE SET sound_enabled=excluded.sound_enabled,sound_id=excluded.sound_id,updated_at=excluded.updated_at',auth.restaurant_id,body.soundEnabled?1:0,body.soundId,now());
   if(viewUpdate)await exec(db,'INSERT INTO restaurant_settings(restaurant_id,table_view_mode,updated_at) VALUES(?,?,?) ON CONFLICT(restaurant_id) DO UPDATE SET table_view_mode=excluded.table_view_mode,updated_at=excluded.updated_at',auth.restaurant_id,String(body.tableViewMode),now());
   return json({saved:true});
 }
 if(m==='GET'&&(p==='/api/v1/restaurant/history'||p==='/api/v1/restaurant/history/export.csv')){
   const auth=await restaurantAuth(req,db),month=url.searchParams.get('month')||'';
   if(!safeMonth(month))fail(422,'INVALID_MONTH');
   const cutoff=purgeCutoff(new Date(),auth.timezone);
   if(month<cutoff)fail(410,'HISTORY_EXPIRED');
   const standardRows=await all(db,`SELECT r.id AS id_chamado,COALESCE(ts.table_label_snapshot,t.label) AS mesa,r.type AS tipo,NULL AS item,r.created_at AS criado_em,r.status AS status,
   COALESCE(r.completed_at,r.closed_at) AS encerrado_em,r.close_reason AS motivo_encerramento
   FROM service_requests r JOIN table_sessions ts ON ts.id=r.table_session_id JOIN tables t ON t.id=ts.table_id
   WHERE r.restaurant_id=? AND r.retention_month=? AND r.status<>'PENDING' ORDER BY r.created_at DESC LIMIT 10001`,auth.restaurant_id,month);
   const quickRows=await all(db,`SELECT q.id AS id_chamado,COALESCE(ts.table_label_snapshot,t.label) AS mesa,'QUICK' AS tipo,CASE WHEN q.quantity>1 THEN q.quantity||'× '||q.item_label ELSE q.item_label END AS item,q.created_at AS criado_em,q.status AS status,
   COALESCE(q.completed_at,q.closed_at) AS encerrado_em,q.close_reason AS motivo_encerramento
   FROM quick_requests q JOIN table_sessions ts ON ts.id=q.table_session_id AND ts.restaurant_id=q.restaurant_id
   JOIN tables t ON t.id=ts.table_id AND t.restaurant_id=q.restaurant_id
   WHERE q.restaurant_id=? AND q.retention_month=? AND q.status<>'PENDING' ORDER BY q.created_at DESC LIMIT 10001`,auth.restaurant_id,month);
   const rows=[...standardRows,...quickRows].sort((a,b)=>b.criado_em.localeCompare(a.criado_em)).slice(0,10001);
   if(standardRows.length+quickRows.length>10000)fail(413,'EXPORT_TOO_LARGE');
   if(p.endsWith('.csv')){
    const mapped=rows.map(row=>({...row,duracao_segundos:Math.max(0,Math.floor((Date.parse(row.encerrado_em)-Date.parse(row.criado_em))/1000))}));
    return new Response(csvRows(mapped,['mesa','tipo','criado_em','status','encerrado_em','duracao_segundos','motivo_encerramento','id_chamado','item']),{headers:{'content-type':'text/csv; charset=utf-8','content-disposition':`attachment; filename="chamados-${month}.csv"`,'cache-control':'no-store','x-content-type-options':'nosniff'}});
   }
   const nextMonth=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),4));
   return json({month,requests:rows,availableUntil:`04/${String(nextMonth.getUTCMonth()+1).padStart(2,'0')}/${nextMonth.getUTCFullYear()}`});
 }
 if(m==='GET'&&p==='/api/v1/restaurant/stream'){
  const auth=await restaurantAuth(req,db);
  if(req.headers.get('upgrade')?.toLowerCase()!=='websocket')fail(426,'WEBSOCKET_REQUIRED');
  const origin=req.headers.get('origin');if(!origin||![env.APP_ORIGIN,...(env.ENVIRONMENT==='development'?['http://localhost:5173','http://127.0.0.1:5173']:[])].includes(origin))fail(403,'ORIGIN_REJECTED');
  const hub=env.ROOMS.get(env.ROOMS.idFromName(auth.restaurant_id));
  return hub.fetch('https://internal/connect',{headers:{upgrade:'websocket','x-session-id':auth.id,'x-restaurant-id':auth.restaurant_id}});
 }

 // Administração TOORU. MFA é exigido para TODAS as rotas de gestão.
 if(m==='POST'&&p==='/api/v1/admin/auth/login'){
  const body=await readBody(req),email=String(body.email||'').trim().toLowerCase(),password=String(body.password||'');
  await throttle(db,'admin-login',`${ip}:${email}`,6,15*60000);
  const admin=await one(db,'SELECT * FROM admin_accounts WHERE email_normalized=? AND status=\'ACTIVE\'',email);
  if(!admin||!(await verifyPassword(password,admin.password_hash)))fail(401,'INVALID_CREDENTIALS');
  const token=randomToken(),at=now(),expires=new Date(today()+10*60000).toISOString();
  await exec(db,'INSERT INTO admin_sessions(id,admin_id,token_digest,expires_at,mfa_verified) VALUES(?,?,?,?,0)',randomId('as_'),admin.id,await digest(token),expires);
  return withCookie(json({mfaRequired:true}),cookie(env,'tooru_admin',token,600));
 }
 if(m==='POST'&&p==='/api/v1/admin/auth/mfa/verify'){
  const session=await adminAuth(req,db,false);if(session.mfa_verified)fail(409,'MFA_ALREADY_VERIFIED');
  const body=await readBody(req),code=String(body.code||'');await throttle(db,'mfa',`${session.admin_id}`,8,15*60000);
  const admin=await one(db,'SELECT * FROM admin_accounts WHERE id=?',session.admin_id);
  if(!env.ADMIN_ENCRYPTION_KEY)fail(503,'MFA_NOT_CONFIGURED');
  const extended=new Date(today()+8*3600000).toISOString();
  const recovery=normalizeRecoveryCode(code);
  if(recovery){
    const codeDigest=await digest(recovery);
    // Consumir o código e liberar APENAS a sessão que efetivamente o consumiu, na mesma transação.
    const result=await db.batch([
      db.prepare('UPDATE admin_recovery_codes SET used_at=?,used_by_session_id=? WHERE admin_id=? AND code_digest=? AND used_at IS NULL')
        .bind(now(),session.id,session.admin_id,codeDigest),
      db.prepare(`UPDATE admin_sessions SET mfa_verified=1,expires_at=? WHERE id=? AND admin_id=? AND mfa_verified=0
       AND EXISTS(SELECT 1 FROM admin_recovery_codes WHERE admin_id=? AND code_digest=? AND used_by_session_id=?)`)
        .bind(extended,session.id,session.admin_id,session.admin_id,codeDigest,session.id)
    ]);
    if(!changes(result[0])||!changes(result[1]))fail(401,'INVALID_MFA_CODE');
  }else{
    const secret=await decryptTotp(admin!.totp_secret_enc,env.ADMIN_ENCRYPTION_KEY);
    const step=await verifyTotp(secret,code);
    if(step===null)fail(401,'INVALID_MFA_CODE');
    const result=await db.batch([
      db.prepare('UPDATE admin_sessions SET mfa_verified=1,expires_at=? WHERE id=? AND admin_id=? AND mfa_verified=0 AND EXISTS(SELECT 1 FROM admin_accounts WHERE id=? AND totp_secret_enc=? AND totp_last_step<?)').bind(extended,session.id,admin!.id,admin!.id,admin!.totp_secret_enc,step),
      db.prepare('UPDATE admin_accounts SET totp_last_step=? WHERE id=? AND totp_secret_enc=? AND totp_last_step<?').bind(step,admin!.id,admin!.totp_secret_enc,step)
    ]);
    if(!changes(result[0])||!changes(result[1]))fail(409,'MFA_REPLAYED');
  }
  return withCookie(json({authenticated:true}),cookie(env,'tooru_admin',cookies(req).tooru_admin,8*3600));
 }
 if(m==='POST'&&p==='/api/v1/admin/auth/logout'){
   const admin=await adminAuth(req,db,false);await exec(db,'UPDATE admin_sessions SET revoked_at=? WHERE id=?',now(),admin.id);
   return withCookie(new Response(null,{status:204}),noCookie(env,'tooru_admin'));
 }
 if(p.startsWith('/api/v1/admin/')){
   const admin=await adminAuth(req,db);
   const modulePath=p.match(/^\/api\/v1\/admin\/restaurants\/(rst_[A-Za-z0-9_-]{1,100})\/vertice\/modules$/);
   // 05/12/2026: a TOORU cria o acesso da gerência (nome + PIN) e o código do primeiro aparelho.
   const teamPath=p.match(/^\/api\/v1\/admin\/restaurants\/(rst_[A-Za-z0-9_-]{1,100})\/vertice(\/team(?:\/vst_[a-f0-9-]{16,64}(?:\/pin)?)?|\/pairings)$/);
   if(teamPath)return handleAdminVerticeTeam(req,teamPath[1],teamPath[2],db,env,{id:admin.id,admin_id:admin.admin_id},{restaurantAuth,one,all,readBody,fail,json,now,throttle,digest,randomToken,cookies,notifyRevocation});
   // 06/12/2026: tema da página do cliente sugerido por IA a partir da logo.
   const themePath=p.match(/^\/api\/v1\/admin\/restaurants\/(rst_[A-Za-z0-9_-]{1,100})\/client-theme(\/suggestions)?$/);
   if(themePath)return handleAdminClientTheme(req,themePath[1],themePath[2]??'',db,env,{id:admin.id,admin_id:admin.admin_id},{one,readBody,fail,json,now,digest,cookies,throttle});
   if(modulePath)return handleAdminModules(req,modulePath[1],db,env,{id:admin.id,admin_id:admin.admin_id},{one,readBody,fail,json,now,digest,cookies,newEvent,notifyRevocation,notify:rid=>ctx.waitUntil(drainEvents(env,rid))});

   // SEC01: adminAuth com MFA e verificação de Origin já executados.
   if(m==='GET'&&p==='/api/v1/admin/auth/security'){
    const counts=await one(db,'SELECT COUNT(*) AS n FROM admin_recovery_codes WHERE admin_id=? AND used_at IS NULL',admin.admin_id);
    const sessions=await all(db,'SELECT id,expires_at FROM admin_sessions WHERE admin_id=? AND revoked_at IS NULL AND expires_at>? AND mfa_verified=1 ORDER BY expires_at DESC LIMIT 100',admin.admin_id,now());
    const events=await all(db,"SELECT action,occurred_at FROM audit_logs WHERE actor_type='ADMIN' AND actor_ref=? AND action IN ('ADMIN_MFA_ROTATED','RECOVERY_CODES_ROTATED','ADMIN_SESSIONS_REVOKED') ORDER BY occurred_at DESC LIMIT 20",admin.admin_id);
    return json({environment:env.ENVIRONMENT,recoveryRemaining:Number(counts?.n??0),sessions:sessions.map(s=>({current:s.id===admin.id,expiresAt:s.expires_at})),events});
   }
   if(m==='POST'&&p==='/api/v1/admin/auth/security/setup'){
    await throttle(db,'admin-mfa-setup',admin.admin_id,6,15*60000);
    if(!env.ADMIN_ENCRYPTION_KEY)fail(503,'MFA_NOT_CONFIGURED');
    const account=await one(db,"SELECT email_normalized,totp_secret_enc FROM admin_accounts WHERE id=? AND status='ACTIVE'",admin.admin_id);
    if(!account)fail(401,'AUTH_EXPIRED');
    const setup=await createMfaSetup(env.ADMIN_ENCRYPTION_KEY,{sessionId:admin.id,adminId:admin.admin_id,currentCiphertext:account.totp_secret_enc});
    const issuer=env.ENVIRONMENT==='production'?'TOORU Orquestra PRODUCAO':'TOORU Orquestra '+env.ENVIRONMENT.toUpperCase();
    return json({...setup,accountLabel:issuer+' ('+account.email_normalized+')'});
   }
   if(m==='POST'&&p==='/api/v1/admin/auth/security/rotate'){
    await throttle(db,'admin-security-rotate',admin.admin_id,6,15*60000);
    const body=await readBody(req),mode=body.mode;
    if(mode!=='TOTP'&&mode!=='RECOVERY')fail(422,'INVALID_SECURITY_REQUEST');
    const password=String(body.password??''),factor=String(body.factor??'').trim();
    if(password.length>128||factor.length>35)fail(422,'INVALID_SECURITY_REQUEST');
    if(!env.ADMIN_ENCRYPTION_KEY)fail(503,'MFA_NOT_CONFIGURED');
    const account=await one(db,"SELECT password_hash,totp_secret_enc,totp_last_step FROM admin_accounts WHERE id=? AND status='ACTIVE'",admin.admin_id);
    if(!account||!await verifyPassword(password,account.password_hash))fail(401,'INVALID_CREDENTIALS');
    let newCipher=String(account.totp_secret_enc),newStep=Number(account.totp_last_step);
    if(mode==='TOTP'){
     if(body.savedAuthenticator!==true)fail(422,'MFA_SETUP_NOT_SAVED');
     const secret=await readMfaSetup(env.ADMIN_ENCRYPTION_KEY,{sessionId:admin.id,adminId:admin.admin_id,currentCiphertext:account.totp_secret_enc},String(body.challenge??''));
     if(!secret)fail(409,'MFA_SETUP_EXPIRED');
     const step=await verifyTotp(secret,String(body.newCode??'').trim());
     if(step===null)fail(401,'INVALID_NEW_MFA_CODE');
     newCipher=await encryptAdminTotp(secret,env.ADMIN_ENCRYPTION_KEY);newStep=step;
    }
    // Código consumido no login: reautenticação apenas na sessão que o
    // consumiu, com senha atual; nunca reutilizável para novo login.
    const recovery=normalizeRecoveryCode(factor);
    let proofSql:string,proofArgs:unknown[];
    if(recovery&&mode==='TOTP'){
     const codeDigest=await digest(recovery);
     proofSql='EXISTS(SELECT 1 FROM admin_recovery_codes WHERE admin_id=a.id AND code_digest=? AND (used_at IS NULL OR (used_at IS NOT NULL AND used_by_session_id=?)))';
     proofArgs=[codeDigest,admin.id];
    }else{
     const oldSecret=await decryptTotp(account.totp_secret_enc,env.ADMIN_ENCRYPTION_KEY);
     const step=await verifyTotp(oldSecret,factor);
     if(step===null)fail(401,'INVALID_MFA_CODE');
     if(step<=Number(account.totp_last_step))fail(409,'MFA_REPLAYED');
     proofSql='a.totp_last_step<?';proofArgs=[step];
     if(mode==='RECOVERY')newStep=step;
    }
    const issued=await createRecoveryCodes(),at=now(),auditId=randomId('aud_');
    // Batch atômico; o marcador de auditoria só existe se conta, sessão
    // e fator ainda forem válidos. Nenhuma mutação ocorre sem o marcador.
    const guard='EXISTS(SELECT 1 FROM audit_logs WHERE id=?)';
    const statements:Prepared[]=[
     db.prepare("INSERT INTO audit_logs(id,actor_type,actor_ref,action,target_type,target_id,occurred_at) SELECT ?,'ADMIN',a.id,?,'ADMIN',a.id,? FROM admin_accounts a WHERE a.id=? AND a.status='ACTIVE' AND a.password_hash=? AND a.totp_secret_enc=? AND a.totp_last_step=? AND EXISTS(SELECT 1 FROM admin_sessions s WHERE s.id=? AND s.admin_id=a.id AND s.mfa_verified=1 AND s.revoked_at IS NULL AND s.expires_at>?) AND "+proofSql).bind(auditId,mode==='TOTP'?'ADMIN_MFA_ROTATED':'RECOVERY_CODES_ROTATED',at,admin.admin_id,account.password_hash,account.totp_secret_enc,account.totp_last_step,admin.id,at,...proofArgs),
     db.prepare('UPDATE admin_accounts SET totp_secret_enc=?,totp_last_step=? WHERE id=? AND '+guard).bind(newCipher,newStep,admin.admin_id,auditId),
     db.prepare('DELETE FROM admin_recovery_codes WHERE admin_id=? AND '+guard).bind(admin.admin_id,auditId)
    ];
    for(const codeDigest of issued.digests)statements.push(db.prepare('INSERT INTO admin_recovery_codes(admin_id,code_digest) SELECT ?,? WHERE '+guard).bind(admin.admin_id,codeDigest,auditId));
    if(mode==='TOTP')statements.push(db.prepare('UPDATE admin_sessions SET revoked_at=? WHERE admin_id=? AND id<>? AND revoked_at IS NULL AND '+guard).bind(at,admin.admin_id,admin.id,auditId));
    const results=await db.batch(statements);
    if(changes(results[0])!==1)fail(409,'MFA_SECURITY_CONFLICT');
    return json({codes:issued.codes,displayOnce:true});
   }
   if(m==='POST'&&p==='/api/v1/admin/auth/security/revoke-others'){
    await throttle(db,'admin-security-revoke',admin.admin_id,5,15*60000);
    const body=await readBody(req),password=String(body.password??'');
    const account=await one(db,"SELECT password_hash FROM admin_accounts WHERE id=? AND status='ACTIVE'",admin.admin_id);
    if(!account||password.length>128||!await verifyPassword(password,account.password_hash))fail(401,'INVALID_CREDENTIALS');
    const at=now(),auditId=randomId('aud_');
    const result=await db.batch([
     db.prepare("INSERT INTO audit_logs(id,actor_type,actor_ref,action,target_type,target_id,occurred_at) SELECT ?,'ADMIN',a.id,'ADMIN_SESSIONS_REVOKED','ADMIN',a.id,? FROM admin_accounts a WHERE a.id=? AND a.status='ACTIVE' AND a.password_hash=? AND EXISTS(SELECT 1 FROM admin_sessions s WHERE s.id=? AND s.admin_id=a.id AND s.mfa_verified=1 AND s.revoked_at IS NULL AND s.expires_at>?)").bind(auditId,at,admin.admin_id,account.password_hash,admin.id,at),
     db.prepare('UPDATE admin_sessions SET revoked_at=? WHERE admin_id=? AND id<>? AND revoked_at IS NULL AND EXISTS(SELECT 1 FROM audit_logs WHERE id=?)').bind(at,admin.admin_id,admin.id,auditId)
    ]);
    if(changes(result[0])!==1)fail(409,'MFA_SECURITY_CONFLICT');
    return json({revoked:changes(result[1])});
   }
   if(m==='POST'&&p==='/api/v1/admin/auth/recovery-codes'){
     const body=await readBody(req),code=String(body.totpCode||'');
     await throttle(db,'recovery-rotation',admin.admin_id,5,15*60000);
     if(!env.ADMIN_ENCRYPTION_KEY)fail(503,'MFA_NOT_CONFIGURED');
     const account=await one(db,"SELECT totp_secret_enc,totp_last_step FROM admin_accounts WHERE id=? AND status='ACTIVE'",admin.admin_id);
     if(!account)fail(401,'AUTH_EXPIRED');
     const secret=await decryptTotp(account.totp_secret_enc,env.ADMIN_ENCRYPTION_KEY);
     const step=await verifyTotp(secret,code);
     if(step===null)fail(401,'INVALID_MFA_CODE');
     if(step<=Number(account.totp_last_step))fail(409,'MFA_REPLAYED');
     const at=now(),recovery=await createRecoveryCodes(),auditId=randomId('aud_');
     const guard='EXISTS(SELECT 1 FROM audit_logs WHERE id=?)';
     const statements:Prepared[]=[
      db.prepare("INSERT INTO audit_logs(id,actor_type,actor_ref,action,target_type,target_id,occurred_at) SELECT ?,'ADMIN',a.id,'RECOVERY_CODES_ROTATED','ADMIN',a.id,? FROM admin_accounts a WHERE a.id=? AND a.status='ACTIVE' AND a.totp_secret_enc=? AND a.totp_last_step<? AND EXISTS(SELECT 1 FROM admin_sessions s WHERE s.id=? AND s.admin_id=a.id AND s.mfa_verified=1 AND s.revoked_at IS NULL AND s.expires_at>?)").bind(auditId,at,admin.admin_id,account.totp_secret_enc,step,admin.id,at),
      db.prepare('UPDATE admin_accounts SET totp_last_step=? WHERE id=? AND '+guard).bind(step,admin.admin_id,auditId),
      db.prepare('DELETE FROM admin_recovery_codes WHERE admin_id=? AND '+guard).bind(admin.admin_id,auditId)
     ];
     for(const codeDigest of recovery.digests)statements.push(db.prepare('INSERT INTO admin_recovery_codes(admin_id,code_digest) SELECT ?,? WHERE '+guard).bind(admin.admin_id,codeDigest,auditId));
     const results=await db.batch(statements);
     if(changes(results[0])!==1)fail(409,'MFA_REPLAYED');
     return json({codes:recovery.codes,displayOnce:true});
   }
   // Endereço de divulgação da TOORU, global. Só Admin com MFA pode modificar.
   if(m==='GET'&&p==='/api/v1/admin/tooru-contact'){
    const row=await one(db,'SELECT enabled,url,version FROM tooru_contact_settings WHERE id=1');
    return json({settings:parseTooruContactSettings(row?.enabled,row?.url),version:Number(row?.version??0)});
   }
   if(m==='PUT'&&p==='/api/v1/admin/tooru-contact'){
    const body=await readBody(req);
    const settings=normalizeTooruContactSettings(body.settings),version=body.version;
    if(!settings||typeof version!=='number'||!Number.isSafeInteger(version)||version<1)fail(422,'INVALID_TOORU_CONTACT_SETTINGS');
    await throttle(db,'admin-tooru-contact-update',admin.admin_id,12,60_000);
    const at=now();
    const results=await db.batch([
     db.prepare(`UPDATE tooru_contact_settings SET enabled=?,url=?,version=version+1,updated_at=?
       WHERE id=1 AND version=?`).bind(settings.enabled?1:0,settings.url,at,version),
     db.prepare(`INSERT INTO audit_logs(id,actor_type,actor_ref,action,target_type,target_id,occurred_at,metadata)
       SELECT ?,'ADMIN',?,'TOORU_CONTACT_UPDATED','PLATFORM','1',?,?
       FROM tooru_contact_settings WHERE id=1 AND version=?`)
      .bind(randomId('aud_'),admin.admin_id,at,JSON.stringify({enabled:settings.enabled,version:version+1}),version+1)
    ]);
    if(changes(results[0])!==1)fail(409,'TOORU_CONTACT_CONFLICT');
    return json({saved:true,settings,version:version+1});
   }
   // 4.2-D: consumo REAL somente se token Analytics Read estiver configurado.
   // Endpoint isolado para não tornar o diagnóstico operacional dependente da API externa.
   if(m==='GET'&&p==='/api/v1/admin/capacity-usage'){
     return json(await getCapacitySnapshot(env));
   }
   // Verificações read-only, executadas sob adminAuth + MFA. Nenhum dado identificável.
   if(m==='GET'&&p==='/api/v1/admin/system-status'){
     let database:'ok'|'error'='error';
     let tenantLinks:TenantLinkStatus='unknown';
     try{
       const probe=await one(db,'SELECT 1 AS ready');
       if(Number(probe?.ready)===1)database='ok';
     }catch{/* Falha na consulta D1: reportar, nunca simular sucesso. */}
     if(database==='ok'){
       try{
         tenantLinks=tenantLinkStatus(await one(db,ADMIN_TENANT_LINKS_SQL));
       }catch{/* Inspeção inconclusiva, sem afirmar isolamento. */}
     }
     // Sinais operacionais adicionais, somente agregados e sob MFA.
     // A ausência do batimento não deve ser interpretada como sucesso.
     let maintenance=maintenanceState(null);
     let outbox=queueState(null);
     if(database==='ok'){
       const at=new Date();
       try{maintenance=maintenanceState(await one(db,ADMIN_MAINTENANCE_SQL),at);}catch{/* inconclusivo */}
       try{outbox=queueState(await one(db,ADMIN_PENDING_OUTBOX_SQL),at);}catch{/* inconclusivo */}
     }
     return json({
       checkedAt:now(),api:'responding',database,tenantLinks,
       operations:{maintenance,outbox},operationalScope:'db-job-heartbeat-and-event-outbox',
       adminMfa:'verified',
       // Não existe nesta consulta evidência para declarar conformidade LGPD.
       lgpdAssessment:'not_assessed',
       scope:'api-d1-and-tenant-links'
     });
   }
   if(m==='GET'&&p==='/api/v1/admin/overview'){
     // Rota no bloco /admin/, protegido pelo adminAuth com MFA.
     // Dados somente agregados da plataforma; nenhuma identidade de cliente.
     const period=adminOverviewDayWindow();
     const counts=overviewCounts(await one(db,ADMIN_OVERVIEW_SQL,
       period.start,period.end,period.start,period.end,
       period.start,period.end,period.start,period.end));
     return json({...counts,day:period.day,timezone:period.timezone,
       periodStart:period.start,periodEnd:period.end,computedAt:now()});
   }
   // A3: listagem independente do menu lateral, paginada no D1 e protegida por MFA.
   if(m==='GET'&&p==='/api/v1/admin/restaurants/catalog'){
     let filters:ReturnType<typeof adminCatalogFilters>;
     try{filters=adminCatalogFilters(new URL(req.url).searchParams);}
     catch{fail(422,'INVALID_CATALOG_FILTER');}
     const total=adminCatalogTotal(await one(db,ADMIN_CATALOG_COUNT_SQL,...filters.binds));
     const restaurants=await all(db,ADMIN_CATALOG_ROWS_SQL,...filters.binds,filters.pageSize,filters.offset);
     return json({restaurants,total,page:filters.page,pageSize:filters.pageSize,
       totalPages:Math.ceil(total/filters.pageSize),computedAt:now()});
   }
   if(m==='GET'&&p==='/api/v1/admin/restaurants'){
     return json({restaurants:await all(db,'SELECT id,slug,name,status,timezone,menu_url,public_menu_mode,logo_url,cover_url,primary_color,accent_color,welcome_message,welcome_subtitle,COALESCE((SELECT menu_enabled FROM vertice_restaurant_modules WHERE restaurant_id=restaurants.id),0) AS native_menu_enabled FROM restaurants WHERE deleted_at IS NULL ORDER BY name LIMIT 200')});
   }
   if(m==='POST'&&p==='/api/v1/admin/restaurants'){
     const body=await readBody(req),name=String(body.name||'').trim(),slug=String(body.slug||'').toLowerCase(),tz=String(body.timezone||'America/Sao_Paulo');
     if(name.length<2||name.length>120||!/^[-a-z0-9]{3,50}$/.test(slug))fail(422,'INVALID_RESTAURANT');
     if(!validTimezone(tz))fail(422,'INVALID_TIMEZONE');
     // Suspenso até marca, acesso, mesas e NFC serem configurados.
     const id=randomId('rst_'),at=now();await db.batch([
      db.prepare('INSERT INTO restaurants(id,slug,name,status,timezone,created_at) VALUES(?,?,?,?,?,?)').bind(id,slug,name,'SUSPENDED',tz,at),
      db.prepare('INSERT INTO restaurant_settings(restaurant_id,sound_enabled,sound_id,updated_at) VALUES(?,1,\'soft\',?)').bind(id,at),
      db.prepare('INSERT INTO restaurant_event_counters(restaurant_id,last_version) VALUES(?,0)').bind(id)
     ]);return json({id,slug,name},201);
   }
   matched=p.match(/^\/api\/v1\/admin\/restaurants\/(rst_[a-f0-9-]+)$/);
   if(m==='DELETE'&&matched){
     const id=matched[1],body=await readBody(req);
     const target=await one(db,'SELECT id,slug,name,deleted_at FROM restaurants WHERE id=?',id);
     if(!target||target.deleted_at)fail(404,'RESTAURANT_NOT_FOUND');
     if(body.intent!=='ARCHIVE_RESTAURANT'||body.confirmSlug!==target.slug)fail(422,'RESTAURANT_DELETE_CONFIRMATION');
     const at=now();
     // D1 batch: todas as ações em uma transação, sem perda de histórico.
     const results=await db.batch([
       db.prepare("UPDATE restaurants SET status='SUSPENDED',deleted_at=? WHERE id=? AND slug=? AND deleted_at IS NULL").bind(at,id,target.slug),
       db.prepare("UPDATE table_sessions SET closed_at=?,close_reason='RESTAURANT_REMOVED' WHERE restaurant_id=? AND closed_at IS NULL").bind(at,id),
       db.prepare("UPDATE service_requests SET status='CLOSED',closed_at=?,close_reason='RESTAURANT_REMOVED' WHERE restaurant_id=? AND status='PENDING'").bind(at,id),
       db.prepare("INSERT INTO request_events(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref) SELECT 'rev_'||lower(hex(randomblob(16))),restaurant_id,id,'CLOSED',?,'SYSTEM',? FROM service_requests WHERE restaurant_id=? AND status='CLOSED' AND closed_at=? AND close_reason='RESTAURANT_REMOVED'").bind(at,'admin_'+admin.admin_id,id,at),
       db.prepare("UPDATE quick_requests SET status='CLOSED',closed_at=?,close_reason='RESTAURANT_REMOVED' WHERE restaurant_id=? AND status='PENDING'").bind(at,id),
       db.prepare("INSERT INTO quick_request_events(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref) SELECT 'qev_'||lower(hex(randomblob(16))),restaurant_id,id,'CLOSED',?,'SYSTEM',? FROM quick_requests WHERE restaurant_id=? AND status='CLOSED' AND closed_at=? AND close_reason='RESTAURANT_REMOVED'").bind(at,'admin_'+admin.admin_id,id,at),
       db.prepare("UPDATE client_sessions SET revoked_at=? WHERE restaurant_id=? AND revoked_at IS NULL").bind(at,id),
       db.prepare("UPDATE auth_sessions SET revoked_at=? WHERE restaurant_id=? AND revoked_at IS NULL").bind(at,id),
       db.prepare("UPDATE tables SET status='BLOCKED',disabled_at=COALESCE(disabled_at,?),deleted_at=COALESCE(deleted_at,?),access_epoch=access_epoch+1 WHERE restaurant_id=? AND deleted_at IS NULL").bind(at,at,id),
       db.prepare("UPDATE nfc_tags SET status='BLOCKED',disabled_at=COALESCE(disabled_at,?),retired_at=COALESCE(retired_at,?),access_epoch=access_epoch+1 WHERE restaurant_id=? AND retired_at IS NULL").bind(at,at,id),
       ...newEvent(db,id,'sync.required',{reason:'RESTAURANT_REMOVED'},at,
         'EXISTS(SELECT 1 FROM restaurants WHERE id=? AND deleted_at=?)',[id,at]),
       db.prepare("INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at,metadata) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM restaurants WHERE id=? AND deleted_at=?)")
         .bind(randomId('aud_'),id,'ADMIN',admin.admin_id,'RESTAURANT_ARCHIVED','RESTAURANT',id,at,JSON.stringify({slug:target.slug,name:target.name,method:'logical_archive'}),id,at)
     ]);
     if(!changes(results[0]))fail(409,'RESTAURANT_STATE_CONFLICT');
     notifyRevocation(id);
     ctx.waitUntil(drainEvents(env,id));
     return json({archived:true,historyPreserved:true,nfcRetired:true});
   }
   if(m==='PATCH'&&matched){
     const body=await readBody(req),id=matched[1];
     const r=await one(db,'SELECT * FROM restaurants WHERE id=? AND deleted_at IS NULL',id);if(!r)fail(404,'RESTAURANT_NOT_FOUND');
     const name=body.name===undefined?r.name:String(body.name).trim();const status=body.status===undefined?r.status:String(body.status);
     const tz=body.timezone===undefined?r.timezone:body.timezone;
     const menu=body.menuUrl===undefined?r.menu_url:body.menuUrl;
     const menuMode=body.publicMenuMode===undefined?r.public_menu_mode:body.publicMenuMode;
     if(!validPublicMenuMode(menuMode)||((body.publicMenuMode!==undefined||body.menuUrl!==undefined)&&(menuMode==='EXTERNAL'||menuMode==='BOTH')&&!menu))fail(422,'INVALID_RESTAURANT_BRANDING');
     const logo=body.logoUrl===undefined?r.logo_url:body.logoUrl;
     const cover=body.coverUrl===undefined?r.cover_url:body.coverUrl;
     const primary=normalizedColor(body.primaryColor===undefined?r.primary_color:body.primaryColor);
     const accent=normalizedColor(body.accentColor===undefined?r.accent_color:body.accentColor);
     const welcome=body.welcomeMessage===undefined?r.welcome_message:body.welcomeMessage;
     const subtitle=body.welcomeSubtitle===undefined?r.welcome_subtitle:body.welcomeSubtitle;
     if(name.length<2||name.length>120||!['ACTIVE','SUSPENDED'].includes(status)||!validTimezone(tz)
       ||![menu,logo,cover].every(validBrandUrl)||!primary||!accent||!validBrandColors(primary,accent)
       ||!validWelcomeMessage(welcome)||!validWelcomeSubtitle(subtitle))fail(422,'INVALID_RESTAURANT_BRANDING');
     if(tz!==r.timezone){
       const historical=await one(db,'SELECT id FROM service_requests WHERE restaurant_id=? LIMIT 1',id);
       const quickHistorical=await one(db,'SELECT id FROM quick_requests WHERE restaurant_id=? LIMIT 1',id);
       if(historical||quickHistorical)fail(409,'TIMEZONE_LOCKED');
     }
     if(status==='ACTIVE'&&r.status!=='ACTIVE'){
       const readiness=await one(db,`SELECT
        (SELECT COUNT(*) FROM tables WHERE restaurant_id=? AND service_kind='TABLE' AND status='ACTIVE') AS tables_count,
        (SELECT COUNT(*) FROM restaurant_accounts WHERE restaurant_id=?) AS account_count,
        (SELECT COUNT(*) FROM nfc_tags n JOIN tables t ON t.id=n.table_id AND t.restaurant_id=n.restaurant_id WHERE n.restaurant_id=? AND n.status='ACTIVE' AND n.retired_at IS NULL AND t.status='ACTIVE') AS tags_count`,id,id,id);
       if(!Number(readiness?.tables_count)||!Number(readiness?.account_count)||!Number(readiness?.tags_count))fail(409,'RESTAURANT_SETUP_INCOMPLETE');
     }
     const at=now(),suspending=r.status==='ACTIVE'&&status==='SUSPENDED';
     const updates:Prepared[]=[
      db.prepare("UPDATE restaurants SET name=?,status=?,timezone=?,menu_url=?,public_menu_mode=?,logo_url=?,cover_url=?,primary_color=?,accent_color=?,welcome_message=?,welcome_subtitle=? WHERE id=?")
       .bind(name,status,tz,menu,menuMode,logo,cover,primary,accent,welcome.trim(),subtitle.trim(),id)
     ];
     if(suspending){
      // Suspensao revoga acesso e encerra TODAS as ocupacoes/pendencias sem apagar cadastro, tags nem historico.
      updates.push(
       db.prepare("UPDATE table_sessions SET closed_at=?,close_reason='RESTAURANT_SUSPENDED' WHERE restaurant_id=? AND closed_at IS NULL").bind(at,id),
       db.prepare("UPDATE service_requests SET status='CLOSED',closed_at=?,close_reason='RESTAURANT_SUSPENDED' WHERE restaurant_id=? AND status='PENDING' AND table_session_id IN (SELECT id FROM table_sessions WHERE restaurant_id=? AND closed_at=? AND close_reason='RESTAURANT_SUSPENDED')").bind(at,id,id,at),
       db.prepare("INSERT INTO request_events(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref) SELECT 'rev_'||lower(hex(randomblob(16))),restaurant_id,id,'CLOSED',?,'SYSTEM',? FROM service_requests WHERE restaurant_id=? AND status='CLOSED' AND closed_at=? AND close_reason='RESTAURANT_SUSPENDED'").bind(at,'admin_'+admin.admin_id,id,at),
       db.prepare("UPDATE quick_requests SET status='CLOSED',closed_at=?,close_reason='RESTAURANT_SUSPENDED' WHERE restaurant_id=? AND status='PENDING' AND table_session_id IN (SELECT id FROM table_sessions WHERE restaurant_id=? AND closed_at=? AND close_reason='RESTAURANT_SUSPENDED')").bind(at,id,id,at),
       db.prepare("INSERT INTO quick_request_events(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref) SELECT 'qev_'||lower(hex(randomblob(16))),restaurant_id,id,'CLOSED',?,'SYSTEM',? FROM quick_requests WHERE restaurant_id=? AND status='CLOSED' AND closed_at=? AND close_reason='RESTAURANT_SUSPENDED'").bind(at,'admin_'+admin.admin_id,id,at),
       db.prepare("UPDATE client_sessions SET revoked_at=? WHERE restaurant_id=? AND revoked_at IS NULL").bind(at,id),
       db.prepare("UPDATE auth_sessions SET revoked_at=? WHERE restaurant_id=? AND revoked_at IS NULL").bind(at,id),
       ...newEvent(db,id,'sync.required',{reason:'RESTAURANT_SUSPENDED'},at)
      );
     }
     updates.push(db.prepare("INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at) VALUES(?,?,?,?,?,?,?,?)")
       .bind(randomId('aud_'),id,'ADMIN',admin.admin_id,suspending?'RESTAURANT_SUSPENDED':r.status==='SUSPENDED'&&status==='ACTIVE'?'RESTAURANT_REACTIVATED':'RESTAURANT_UPDATED','RESTAURANT',id,at));
     await db.batch(updates);
     if(suspending){notifyRevocation(id);ctx.waitUntil(drainEvents(env,id));}
     return json({saved:true,sessionsRevoked:suspending});
   }
   matched=p.match(/^\/api\/v1\/admin\/restaurants\/(rst_[a-f0-9-]+)\/credentials\/reset$/);
   if(m==='POST'&&matched){
     const target=await one(db,'SELECT id FROM restaurants WHERE id=? AND deleted_at IS NULL',matched[1]);if(!target)fail(404,'RESTAURANT_NOT_FOUND');
     const tempPassword=randomToken().slice(0,24);const passwordHash=await hashPassword(tempPassword),at=now();
     const old=await one(db,'SELECT id FROM restaurant_accounts WHERE restaurant_id=?',matched[1]);
     await db.batch([
       db.prepare(`INSERT INTO restaurant_accounts(id,restaurant_id,password_hash) VALUES(?,?,?)
       ON CONFLICT(restaurant_id) DO UPDATE SET password_hash=excluded.password_hash,credentials_version=credentials_version+1`).bind(old?.id||randomId('ra_'),matched[1],passwordHash),
       db.prepare('UPDATE auth_sessions SET revoked_at=? WHERE restaurant_id=? AND revoked_at IS NULL').bind(at,matched[1]),
       db.prepare('INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at) VALUES(?,?,?,?,?,?,?,?)').bind(randomId('aud_'),matched[1],'ADMIN',admin.admin_id,'CREDENTIALS_RESET','RESTAURANT',matched[1],at)
     ]);
     notifyRevocation(matched[1]);
     return json({temporaryPassword:tempPassword,displayOnce:true});
   }
   matched=p.match(/^\/api\/v1\/admin\/restaurants\/(rst_[a-f0-9-]+)\/tables$/);
   if(m==='GET'&&matched){
     const target=await one(db,'SELECT id FROM restaurants WHERE id=? AND deleted_at IS NULL',matched[1]);if(!target)fail(404,'RESTAURANT_NOT_FOUND');
     const account=await one(db,'SELECT id FROM restaurant_accounts WHERE restaurant_id=?',matched[1]);
     const tables=await all(db,"SELECT id,label,status,access_epoch,disabled_at FROM tables WHERE restaurant_id=? AND service_kind='TABLE' AND deleted_at IS NULL ORDER BY label",matched[1]);
     const tags=await all(db,'SELECT id,table_id,public_tag_id,status,retired_at,replaced_by_tag_id,disabled_at,access_epoch FROM nfc_tags WHERE restaurant_id=? AND table_id IN (SELECT id FROM tables WHERE restaurant_id=? AND deleted_at IS NULL) ORDER BY created_at',matched[1],matched[1]);
     return json({tables,hasOperationalAccount:!!account,tags:tags.map((t:Row)=>({...t,url:env.PUBLIC_TAG_ORIGIN?immutableTagUrl(env.PUBLIC_TAG_ORIGIN,t.public_tag_id):null}))});
   }
   matched=p.match(/^\/api\/v1\/admin\/restaurants\/(rst_[a-f0-9-]+)\/tables$/);
   if(m==='POST'&&matched){
     const body=await readBody(req),label=String(body.label||'').trim(),id=randomId('tbl_'),at=now();
     if(label.length<1||label.length>30)fail(422,'INVALID_TABLE_LABEL');
     const rest=await one(db,'SELECT id FROM restaurants WHERE id=? AND deleted_at IS NULL',matched[1]);if(!rest)fail(404,'RESTAURANT_NOT_FOUND');
     // UX 05/12/2026: identificação repetida (inclusive de mesa arquivada) responde 409 claro, não 503 genérico.
     let inserted=0;
     try{inserted=changes(await exec(db,'INSERT INTO tables(id,restaurant_id,label,created_at) SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM tables WHERE restaurant_id=? AND label=?)',id,matched[1],label,at,matched[1],label));}
     catch(err){if(err instanceof Error&&/UNIQUE/i.test(err.message))fail(409,'TABLE_LABEL_EXISTS');throw err;}
     if(!inserted)fail(409,'TABLE_LABEL_EXISTS');
     return json({id,label},201);
   }

   // "Excluir" a mesa significa arquivar: guarda identidade NFC e histórico.
   matched=p.match(/^\/api\/v1\/admin\/tables\/(tbl_[a-f0-9-]+)$/);
   if(m==='DELETE'&&matched){
     const id=matched[1],body=await readBody(req);
     const table=await one(db,"SELECT t.id,t.restaurant_id,t.label,t.deleted_at,r.deleted_at AS restaurant_deleted FROM tables t JOIN restaurants r ON r.id=t.restaurant_id WHERE t.id=?",id);
     if(!table||table.deleted_at||table.restaurant_deleted)fail(404,'TABLE_NOT_FOUND');
     if(body.intent!=='ARCHIVE_TABLE'||body.confirmLabel!==table.label)fail(422,'TABLE_DELETE_CONFIRMATION');
     const at=now(),results=await db.batch([
       db.prepare("UPDATE tables SET status='BLOCKED',disabled_at=COALESCE(disabled_at,?),deleted_at=?,access_epoch=access_epoch+1 WHERE id=? AND restaurant_id=? AND deleted_at IS NULL").bind(at,at,id,table.restaurant_id),
       ...closeTableStatements(db,table.restaurant_id,id,'TABLE_REMOVED','admin_'+admin.admin_id,at),
       db.prepare("UPDATE nfc_tags SET status='BLOCKED',disabled_at=COALESCE(disabled_at,?),retired_at=COALESCE(retired_at,?),access_epoch=access_epoch+1 WHERE table_id=? AND restaurant_id=? AND retired_at IS NULL").bind(at,at,id,table.restaurant_id),
       ...newEvent(db,table.restaurant_id,'sync.required',{tableId:id,reason:'TABLE_REMOVED'},at,
         'EXISTS(SELECT 1 FROM tables WHERE id=? AND restaurant_id=? AND deleted_at=?)',[id,table.restaurant_id,at]),
       db.prepare("INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at,metadata) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM tables WHERE id=? AND restaurant_id=? AND deleted_at=?)")
         .bind(randomId('aud_'),table.restaurant_id,'ADMIN',admin.admin_id,'TABLE_ARCHIVED','TABLE',id,at,JSON.stringify({label:table.label,method:'logical_archive'}),id,table.restaurant_id,at)
     ]);
     if(!changes(results[0]))fail(409,'TABLE_STATE_CONFLICT');
     ctx.waitUntil(drainEvents(env,table.restaurant_id));
     return json({archived:true,historyPreserved:true,nfcRetired:true});
   }
   // Pacote 1: identidade historica da mesa preservada; nenhuma remocao fisica.
   matched=p.match(/^\/api\/v1\/admin\/tables\/(tbl_[a-f0-9-]+)$/);
   if(m==='PATCH'&&matched){
     const body=await readBody(req),label=String(body.label??'').trim();
     if(label.length<1||label.length>30)fail(422,'INVALID_TABLE_LABEL');
     const table=await one(db,"SELECT id,restaurant_id,label FROM tables WHERE id=? AND deleted_at IS NULL AND restaurant_id IN (SELECT id FROM restaurants WHERE deleted_at IS NULL)",matched[1]);
     if(!table)fail(404,'TABLE_NOT_FOUND');
     if(table.label===label)return json({saved:true,unchanged:true});
     const at=now(),results=await db.batch([
       db.prepare("UPDATE tables SET label=? WHERE id=? AND restaurant_id=? AND deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM tables WHERE restaurant_id=? AND label=? AND id<>?)")
         .bind(label,table.id,table.restaurant_id,table.restaurant_id,label,table.id),
       db.prepare("INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at,metadata) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM tables WHERE id=? AND restaurant_id=? AND label=?)")
         .bind(randomId('aud_'),table.restaurant_id,'ADMIN',admin.admin_id,'TABLE_RENAMED','TABLE',table.id,at,JSON.stringify({previousLabel:table.label,newLabel:label}),table.id,table.restaurant_id,label),
       ...newEvent(db,table.restaurant_id,'sync.required',{tableId:table.id,reason:'TABLE_RENAMED'},at,
         'EXISTS(SELECT 1 FROM tables WHERE id=? AND restaurant_id=? AND label=?)',[table.id,table.restaurant_id,label])
     ]);
     if(!changes(results[0]))fail(409,'TABLE_LABEL_EXISTS');
     ctx.waitUntil(drainEvents(env,table.restaurant_id));
     return json({saved:true,label});
   }
   matched=p.match(/^\/api\/v1\/admin\/tables\/(tbl_[a-f0-9-]+)\/(block|unblock|disable|enable)$/);
   if(m==='POST'&&matched){
     const table=await one(db,"SELECT id,restaurant_id,status,disabled_at FROM tables WHERE id=? AND deleted_at IS NULL AND restaurant_id IN (SELECT id FROM restaurants WHERE deleted_at IS NULL)",matched[1]);
     if(!table)fail(404,'TABLE_NOT_FOUND');
     const action=matched[2],at=now();
     if(action==='block'&& (table.status!=='ACTIVE'||table.disabled_at))fail(409,'TABLE_NOT_ACTIVE');
     if(action==='unblock'&& (table.status!=='BLOCKED'||table.disabled_at))fail(409,'TABLE_NOT_BLOCKED');
     if(action==='disable'&&table.disabled_at)fail(409,'TABLE_ALREADY_DISABLED');
     if(action==='enable'&&!table.disabled_at)fail(409,'TABLE_NOT_DISABLED');
     const deactivating=action==='block'||action==='disable';
     const reason=action==='disable'?'TABLE_DISABLED':'TABLE_BLOCKED';
     const statements:Prepared[]=deactivating
       ?closeTableStatements(db,table.restaurant_id,table.id,reason,'admin_'+admin.admin_id,at)
       :[];
     if(action==='block')statements.push(db.prepare("UPDATE tables SET status='BLOCKED',access_epoch=access_epoch+1 WHERE id=? AND restaurant_id=? AND status='ACTIVE' AND disabled_at IS NULL").bind(table.id,table.restaurant_id));
     if(action==='unblock')statements.push(db.prepare("UPDATE tables SET status='ACTIVE' WHERE id=? AND restaurant_id=? AND status='BLOCKED' AND disabled_at IS NULL AND deleted_at IS NULL").bind(table.id,table.restaurant_id));
     if(action==='disable')statements.push(db.prepare("UPDATE tables SET status='BLOCKED',disabled_at=?,access_epoch=access_epoch+1 WHERE id=? AND restaurant_id=? AND disabled_at IS NULL").bind(at,table.id,table.restaurant_id));
     if(action==='enable')statements.push(db.prepare("UPDATE tables SET status='ACTIVE',disabled_at=NULL WHERE id=? AND restaurant_id=? AND disabled_at IS NOT NULL AND deleted_at IS NULL").bind(table.id,table.restaurant_id));
     // Preserva status de CADA tag. Ativacao da mesa nao reativa tags bloqueadas/retiradas.
     statements.push(
       ...newEvent(db,table.restaurant_id,'sync.required',{tableId:table.id,reason:'TABLE_'+action.toUpperCase()},at),
       db.prepare("INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at) VALUES(?,?,?,?,?,?,?,?)")
         .bind(randomId('aud_'),table.restaurant_id,'ADMIN',admin.admin_id,'TABLE_'+action.toUpperCase(),'TABLE',table.id,at)
     );
     const results=await db.batch(statements);
     if(!changes(results[deactivating?7:0]))fail(409,'TABLE_STATE_CONFLICT');
     ctx.waitUntil(drainEvents(env,table.restaurant_id));
     return json({saved:true,action,tableStatus:action==='block'||action==='disable'?'BLOCKED':'ACTIVE',urlChanged:false});
   }

   matched=p.match(/^\/api\/v1\/admin\/tables\/(tbl_[a-f0-9-]+)\/tags$/);
   if(m==='POST'&&matched){
     if(!env.PUBLIC_TAG_ORIGIN||!isValidUrl(env.PUBLIC_TAG_ORIGIN)||new URL(env.PUBLIC_TAG_ORIGIN).hostname.endsWith('.invalid'))fail(503,'CANONICAL_DOMAIN_NOT_CONFIGURED');
     const table=await one(db,'SELECT * FROM tables WHERE id=? AND deleted_at IS NULL AND restaurant_id IN (SELECT id FROM restaurants WHERE deleted_at IS NULL)',matched[1]);if(!table)fail(404,'TABLE_NOT_FOUND');
     const at=now(),id=randomId('nfc_'),publicTagId=randomToken();
     await db.batch([
       db.prepare('INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)').bind(id,table.restaurant_id,table.id,publicTagId,at),
       db.prepare('INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at) VALUES(?,?,?,?,?,?,?,?)').bind(randomId('aud_'),table.restaurant_id,'ADMIN',admin.admin_id,'TAG_CREATED','NFC_TAG',id,at)
     ]);
     return json({id,tableId:table.id,url:immutableTagUrl(env.PUBLIC_TAG_ORIGIN,publicTagId)},201);
   }
   matched=p.match(/^\/api\/v1\/admin\/tags\/(nfc_[a-f0-9-]+)\/(reset-access|block|unblock|replace)$/);
   if(m==='POST'&&matched){
     const tag=await one(db,"SELECT n.* FROM nfc_tags n JOIN tables t ON t.id=n.table_id AND t.restaurant_id=n.restaurant_id JOIN restaurants r ON r.id=n.restaurant_id WHERE n.id=? AND t.deleted_at IS NULL AND r.deleted_at IS NULL",matched[1]);
     if(!tag)fail(404,'TAG_NOT_FOUND');
     if(tag.retired_at)fail(409,'TAG_RETIRED');
     const action=matched[2],at=now();
     if(action==='block'&&tag.status!=='ACTIVE')fail(409,'TAG_ALREADY_BLOCKED');
     if(action==='unblock'&&tag.status!=='BLOCKED')fail(409,'TAG_NOT_BLOCKED');
     if(action==='replace'){
       // Uma tag substituida nunca e reativada. O ID publico antigo continua gravado,
       // mas nao autoriza abertura de sessao; a nova tag recebe OUTRA URL permanente.
       if(!env.PUBLIC_TAG_ORIGIN||!isValidUrl(env.PUBLIC_TAG_ORIGIN)||new URL(env.PUBLIC_TAG_ORIGIN).hostname.endsWith('.invalid'))fail(503,'CANONICAL_DOMAIN_NOT_CONFIGURED');
       const newTagId=randomId('nfc_'),publicTagId=randomToken();
       const results=await db.batch([
         db.prepare("UPDATE nfc_tags SET status='BLOCKED',disabled_at=?,retired_at=?,replaced_by_tag_id=?,access_epoch=access_epoch+1 WHERE id=? AND restaurant_id=? AND retired_at IS NULL")
          .bind(at,at,newTagId,tag.id,tag.restaurant_id),
         db.prepare("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) SELECT ?,restaurant_id,table_id,?,? FROM nfc_tags WHERE id=? AND restaurant_id=? AND retired_at=? AND replaced_by_tag_id=?")
          .bind(newTagId,publicTagId,at,tag.id,tag.restaurant_id,at,newTagId),
         ...newEvent(db,tag.restaurant_id,'sync.required',{tableId:tag.table_id,reason:'TAG_REPLACED'},at,
           'EXISTS(SELECT 1 FROM nfc_tags WHERE id=? AND restaurant_id=? AND retired_at=? AND replaced_by_tag_id=?)',[tag.id,tag.restaurant_id,at,newTagId]),
         db.prepare("INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at,metadata) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM nfc_tags WHERE id=? AND restaurant_id=? AND retired_at=? AND replaced_by_tag_id=?)")
          .bind(randomId('aud_'),tag.restaurant_id,'ADMIN',admin.admin_id,'TAG_REPLACED','NFC_TAG',tag.id,at,JSON.stringify({newTagId}),tag.id,tag.restaurant_id,at,newTagId)
       ]);
       if(!changes(results[0])||!changes(results[1]))fail(409,'TAG_STATE_CONFLICT');
       ctx.waitUntil(drainEvents(env,tag.restaurant_id));
       return json({oldTagId:tag.id,newTagId,url:immutableTagUrl(env.PUBLIC_TAG_ORIGIN,publicTagId),oldTagRetired:true,oldUrlChanged:false},201);
     }
     const sql=action==='block'
       ?"UPDATE nfc_tags SET status='BLOCKED',disabled_at=?,access_epoch=access_epoch+1 WHERE id=? AND restaurant_id=? AND status='ACTIVE' AND retired_at IS NULL"
       :action==='unblock'
       ?"UPDATE nfc_tags SET status='ACTIVE',disabled_at=NULL WHERE id=? AND restaurant_id=? AND status='BLOCKED' AND retired_at IS NULL"
       :"UPDATE nfc_tags SET access_epoch=access_epoch+1 WHERE id=? AND restaurant_id=? AND retired_at IS NULL";
     const statement=action==='block'
       ?db.prepare(sql).bind(at,tag.id,tag.restaurant_id)
       :db.prepare(sql).bind(tag.id,tag.restaurant_id);
     const results=await db.batch([
       statement,
       ...newEvent(db,tag.restaurant_id,'sync.required',{tableId:tag.table_id,reason:'TAG_'+action.toUpperCase()},at),
       db.prepare("INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at) VALUES(?,?,?,?,?,?,?,?)")
        .bind(randomId('aud_'),tag.restaurant_id,'ADMIN',admin.admin_id,'TAG_'+action.toUpperCase(),'NFC_TAG',tag.id,at)
     ]);
     if(!changes(results[0]))fail(409,'TAG_STATE_CONFLICT');
     ctx.waitUntil(drainEvents(env,tag.restaurant_id));
     return json({tagStatus:action==='block'?'BLOCKED':action==='unblock'?'ACTIVE':tag.status,urlChanged:false,otherTagsUnchanged:true});
   }
   if(m==='GET'&&p==='/api/v1/admin/audit-logs'){
     const restaurantId=url.searchParams.get('restaurantId')||'';
     const action=url.searchParams.get('action')||'',actorType=url.searchParams.get('actorType')||'';
     const from=url.searchParams.get('from')||'',to=url.searchParams.get('to')||'';
     const pageRaw=url.searchParams.get('page')||'0',page=Number(pageRaw),pageSize=50;
     if(!/^(0|[1-9]\d*)$/.test(pageRaw)||!Number.isSafeInteger(page)||page>100)fail(422,'INVALID_AUDIT_FILTER');
     if(restaurantId&&!/^rst_[a-f0-9-]+$/.test(restaurantId))fail(422,'INVALID_AUDIT_FILTER');
     if(action&&!/^[A-Z][A-Z0-9_-]{2,79}$/.test(action))fail(422,'INVALID_AUDIT_FILTER');
     if(actorType&&!['ADMIN','RESTAURANT','SYSTEM'].includes(actorType))fail(422,'INVALID_AUDIT_FILTER');
     if((from&&!/^\d{4}-\d{2}-\d{2}$/.test(from))||(to&&!/^\d{4}-\d{2}-\d{2}$/.test(to))||(from&&to&&from>to))fail(422,'INVALID_AUDIT_FILTER');
     const fromTime=from?Date.parse(from+'T00:00:00.000Z'):null,toTime=to?Date.parse(to+'T00:00:00.000Z'):null;
     if((from&&(!Number.isFinite(fromTime)||new Date(fromTime!).toISOString().slice(0,10)!==from))||
        (to&&(!Number.isFinite(toTime)||new Date(toTime!).toISOString().slice(0,10)!==to)))fail(422,'INVALID_AUDIT_FILTER');
     const conditions:string[]=[],params:unknown[]=[];
     if(restaurantId){conditions.push('l.restaurant_id=?');params.push(restaurantId);}
     if(action){conditions.push('l.action=?');params.push(action);}
     if(actorType){conditions.push('l.actor_type=?');params.push(actorType);}
     if(from){conditions.push('l.occurred_at>=?');params.push(from+'T00:00:00.000Z');}
     if(to){conditions.push('l.occurred_at<?');params.push(new Date(toTime!+86400000).toISOString());}
     const where=conditions.length?'WHERE '+conditions.join(' AND '):'';
     // Nao devolver metadata bruta ou segredos; rota protegida por MFA.
     const rows=await all(db,`SELECT l.id,l.restaurant_id,r.name AS restaurant_name,l.actor_type,l.actor_ref,l.action,
      l.target_type,l.target_id,l.occurred_at FROM audit_logs l
      LEFT JOIN restaurants r ON r.id=l.restaurant_id ${where}
      ORDER BY l.occurred_at DESC,l.id DESC LIMIT ? OFFSET ?`,...params,pageSize+1,page*pageSize);
     return json({logs:rows.slice(0,pageSize),page,hasMore:rows.length>pageSize});
   }
 }
 fail(404,'ROUTE_NOT_FOUND');
}

async function purge(env:Env){
 const db=env.DB;const restaurants=await all(db,'SELECT id,timezone FROM restaurants');
 for(const restaurant of restaurants){
   const cutoff=purgeCutoff(new Date(),restaurant.timezone);
   const candidates=await all(db,`SELECT id,retention_month,status FROM service_requests WHERE restaurant_id=? AND retention_month<? AND status<>'PENDING' LIMIT 100`,restaurant.id,cutoff);
   const ids=candidates.filter(r=>canPurge(r.retention_month,r.status,cutoff)).map(r=>r.id);
   if(ids.length)await db.batch(ids.map((id:string)=>db.prepare(`DELETE FROM service_requests WHERE id=? AND restaurant_id=? AND status<>'PENDING' AND retention_month<?`).bind(id,restaurant.id,cutoff)));
   const quickCandidates=await all(db,`SELECT id,retention_month,status FROM quick_requests WHERE restaurant_id=? AND retention_month<? AND status<>'PENDING' LIMIT 100`,restaurant.id,cutoff);
   const quickIds=quickCandidates.filter(r=>canPurge(r.retention_month,r.status,cutoff)).map(r=>r.id);
   if(quickIds.length)await db.batch(quickIds.map((id:string)=>db.prepare(`DELETE FROM quick_requests WHERE id=? AND restaurant_id=? AND status<>'PENDING' AND retention_month<?`).bind(id,restaurant.id,cutoff)));
 }
 const auditCutoff=new Date(today()-30*86400000).toISOString();
 await exec(db,'DELETE FROM audit_logs WHERE occurred_at<?',auditCutoff);
 await exec(db,'DELETE FROM security_rate_limits WHERE window_start<?',new Date(today()-2*86400000).toISOString());
 await exec(db,'DELETE FROM idempotency_records WHERE expires_at<?',now());
 // E7: fila de espera guarda nome e telefone por no máximo 2 dias.
 await exec(db,'DELETE FROM waitlist_entries WHERE rowid IN(SELECT rowid FROM waitlist_entries WHERE created_at<? LIMIT 500)',new Date(today()-WAITLIST_KEEP_DAYS*86400000).toISOString());
 await exec(db,'DELETE FROM event_outbox WHERE delivered_at IS NOT NULL AND delivered_at<?',new Date(today()-2*86400000).toISOString());
 // 3.9: vinculo da visita expira antes do expurgo das sessoes; cadastro segue separado.
 await exec(db,`DELETE FROM customer_identifications WHERE rowid IN(
   SELECT ci.rowid FROM customer_identifications ci
   JOIN client_sessions cs ON cs.id=ci.client_session_id AND cs.restaurant_id=ci.restaurant_id
   JOIN table_sessions ts ON ts.id=ci.table_session_id AND ts.restaurant_id=ci.restaurant_id
   WHERE cs.revoked_at IS NOT NULL OR ts.closed_at IS NOT NULL LIMIT 100)`);
 // 4.1-D: após apagar chamados e participantes em cascata, descartar apenas
 // sessões/ocupações inativas sem referências, em lotes pequenos.
 await cleanupInactiveSessions(db);
 await cleanupInactiveCustomers(db);
 // Clube: pontos vencidos saem por linha EXPIRE no livro (lotes pequenos, nunca apaga histórico).
 await expireClubPoints(db,now());
 await drainEvents(env);
 // Projeção histórica limitada, independente da disponibilidade de R2.
 await materializeDailySummary(db,now());
 // Arquivo opcional: mantém o heartbeat e a política de manutenção existentes.
 if(env.PDV_ARCHIVE_ENABLED==='1'&&env.PDV_ARCHIVE){await archiveOldSales(env.DB,env.PDV_ARCHIVE,now());await archiveOldShift(env.DB,env.PDV_ARCHIVE,now());}
}

export default {
 async fetch(req:Request,env:Env,ctx:ExecutionContextLike):Promise<Response>{
   try{return await route(req,env,ctx);}catch(err){
     if(err instanceof HttpError)return json({error:{code:err.code,message:err.message}},err.status);
     if(err instanceof Error&&err.message.includes('VERTICE_BILL_ADJUSTMENT_STALE'))return json({error:{code:'ADJUSTMENT_STALE',message:'O consumo mudou. Atualize a taxa e o desconto geral antes de receber ou encerrar.'}},409);
     if(err instanceof Error&&err.message.includes('VERTICE_COUNTER_OPEN'))return json({error:{code:'COUNTER_OPEN',message:'Encerre as vendas de balcão antes de alterar o módulo.'}},409);
     if(err instanceof Error&&err.message.includes('VERTICE_CASH_SHIFT_REQUIRED'))return json({error:{code:'CASH_SHIFT_REQUIRED',message:'Abra um caixa na aba Turno antes de registrar o recebimento.'}},409);
     if(err instanceof Error&&err.message.includes('VERTICE_CASH_SHIFT_OPEN'))return json({error:{code:'CASH_SHIFT_OPEN',message:'Encerre os turnos de caixa antes de alterar esta configuração.'}},409);
     if(err instanceof Error&&err.message.includes('VERTICE_CHECK_OPEN'))return json({error:{code:'VERTICE_CHECK_OPEN',message:'Feche a comanda antes de liberar a mesa.'}},409);
     if(err instanceof Error&&/VERTICE_FINANCIAL_(PENDING|RECONCILIATION)/.test(err.message))return json({error:{code:'VERTICE_FINANCIAL_CONFLICT',message:'Reconcilie os valores antes de concluir a operação.'}},409);
     console.error('API failure',err instanceof Error?err.name:'Unknown');
     return json({error:{code:'SERVICE_UNAVAILABLE',message:'Não foi possível concluir a operação.'}},503);
   }
 },
 async scheduled(_event:unknown,env:Env,ctx:ExecutionContextLike){
   ctx.waitUntil(runWithMaintenanceHeartbeat(env.DB,()=>purge(env),randomId('job_')));
 }
};
