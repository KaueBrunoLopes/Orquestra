/** Clube de Benefícios simplificado (decisões do proprietário, 06/12/2026).
 * - Cliente (NFC): digita o WhatsApp e vê o saldo daquele número; pode entrar no Clube com nome e WhatsApp.
 * - Equipe (/equipe, PIN individual): lança pontos, gera o código de resgate (enviado pelo WhatsApp do
 *   restaurante por link wa.me, sem serviço pago) e confirma o resgate com o código informado pelo cliente.
 *   Desfazer um lançamento é só da gerência, com motivo.
 * - Restaurante (/restaurante): regras, recompensas e clientes do Clube.
 * Tenant sempre do principal autenticado; nenhuma rota recebe restaurant_id do cliente.
 */
import type {Database,Env,Prepared} from '../platform';
import {csrfAllowed,sessionCsrfToken} from '../auth/requestSecurity';
import {customerCollectionReady,customerKeyAvailable,normalizeCustomerIdentity,normalizeCustomerPhone,phoneLookup,protectIdentity,unprotectCustomerName,unprotectIdentity} from '../customerIdentity';
import {verticeStaffAuth,staffMay,type StaffHelpers,type StaffPrincipal} from '../verticeStaffRoutes';
import {verifyStaffPin,validStaffPin} from '../verticeStaffSeats';
import {PIN_LOCK_MS,PIN_MAX_FAILURES,isPinLocked,isStaffId,staffPepperReady} from '../verticeStaffAuth';
import {
 CLUB_CODE_MAX_ATTEMPTS,CLUB_CODE_TTL_MS,CLUB_MAX_AMOUNT_CENTS,DEFAULT_CLUB_SETTINGS,addMonths,availableNow,createRedeemCode,
 expiringSoon,localDay,maskPhone,nextExpiry,normalizeClubSettings,normalizeOperationId,normalizeReason,normalizeRedeemCode,
 normalizeReference,normalizeReward,planOperation,pointsForAmount,replayLedger,rulesChanged,whatsappRedeemUrl,
 clubMessageText,clubSearchMatcher,isClubMessageKind,whatsappMessageUrl,
 type ClubSettings,type ClubState,type LedgerEntry
} from '../domain/verticeClub';

type Row=Record<string,any>;
export type ClubHelpers=StaffHelpers&{
 clientAuth:(req:Request,db:Database,tag?:string)=>Promise<Row>;
 fail:(status:number,code:string,message?:string)=>never;
 randomId:(prefix?:string)=>string;
};
const OPERATOR_ROLES=['WAITER','CASHIER','MANAGER'] as const;
const changed=(r:{meta?:{changes?:number}}|undefined)=>Number(r?.meta?.changes??0)>0;

type ClubContext={restaurantId:string;timezone:string;moduleOn:boolean;settings:ClubSettings;rulesVersion:number;revision:number;configured:boolean};
async function loadContext(db:Database,h:ClubHelpers,rid:string,retried=false):Promise<ClubContext>{
 const row=await h.one(db,`SELECT r.timezone,COALESCE(v.staff_enabled,0) AS staff_enabled,COALESCE(v.loyalty_enabled,0) AS loyalty_enabled,
  s.active,s.program_name,s.earn_mode,s.points_per_real,s.visit_points,s.validity_months,s.rules_note,s.rules_version,s.revision
  FROM restaurants r LEFT JOIN vertice_restaurant_modules v ON v.restaurant_id=r.id
  LEFT JOIN vertice_club_settings s ON s.restaurant_id=r.id WHERE r.id=?`,rid) as Row;
 if(!row)return h.fail(404,'RESTAURANT_NOT_FOUND');
 // Ligar o módulo já liga o Clube com as regras padrão (teste do proprietário, 06/12/2026: o módulo ligado
 // não aparecia no NFC porque o programa nascia pausado). O restaurante continua podendo pausar.
 if(row.program_name==null&&row.loyalty_enabled===1&&row.staff_enabled===1&&!retried){
  await db.prepare(`INSERT OR IGNORE INTO vertice_club_settings(restaurant_id,active,program_name,updated_at) VALUES(?,1,?,?)`)
   .bind(rid,DEFAULT_CLUB_SETTINGS.programName,h.now()).run();
  return loadContext(db,h,rid,true);
 }
 const configured=row.program_name!=null;
 const settings:ClubSettings=configured?{active:row.active===1,programName:row.program_name,earnMode:row.earn_mode,
  pointsPerReal:Number(row.points_per_real),visitPoints:Number(row.visit_points),validityMonths:Number(row.validity_months),rulesNote:row.rules_note??''}:{...DEFAULT_CLUB_SETTINGS};
 return {restaurantId:rid,timezone:row.timezone||'America/Sao_Paulo',moduleOn:row.loyalty_enabled===1&&row.staff_enabled===1,
  settings,rulesVersion:Number(row.rules_version??1),revision:Number(row.revision??0),configured};
}
const unavailable=(h:ClubHelpers)=>h.fail(404,'VERTICE_CLUB_NOT_AVAILABLE','O Clube de Benefícios não está disponível neste restaurante.');

async function activeRewards(db:Database,h:ClubHelpers,rid:string){
 return (await h.all(db,`SELECT id,name,description,points_cost FROM vertice_club_rewards WHERE restaurant_id=? AND active=1 ORDER BY points_cost,name LIMIT 100`,rid))
  .map(r=>({id:r.id,name:r.name,description:r.description,pointsCost:Number(r.points_cost)}));
}
async function memberEntries(db:Database,h:ClubHelpers,rid:string,memberId:string):Promise<(LedgerEntry&Row)[]>{
 const rows=await h.all(db,`SELECT id,seq,kind,points,delta,balance_after,occurred_at,expires_at,reversal_of,earn_basis,local_day,
  amount_cents,reference,reward_id,reward_name,reason,actor_name,actor_type FROM vertice_club_ledger WHERE restaurant_id=? AND member_id=? ORDER BY seq LIMIT 20000`,rid,memberId);
 return rows.map(r=>({...r,id:r.id,seq:Number(r.seq),kind:r.kind,points:Number(r.points),delta:Number(r.delta),occurredAt:r.occurred_at,
  expiresAt:r.expires_at,reversalOf:r.reversal_of,earnBasis:r.earn_basis,visitDay:r.local_day,redeemDay:r.local_day}));
}
async function loadMember(db:Database,h:ClubHelpers,rid:string,memberId:unknown){
 if(typeof memberId!=='string'||!/^vcm_[A-Za-z0-9_-]{8,80}$/.test(memberId))return h.fail(422,'CLUB_MEMBER_INVALID','Cliente inválido.');
 const member=await h.one(db,'SELECT * FROM vertice_club_members WHERE restaurant_id=? AND id=?',rid,memberId) as Row;
 if(!member||member.status!=='ACTIVE')return h.fail(404,'CLUB_MEMBER_NOT_FOUND','Cliente não encontrado no Clube.');
 const entries=await memberEntries(db,h,rid,member.id);
 let state:ClubState={balance:-1,seq:-1,lots:[]};
 try{state=replayLedger(entries);}catch{h.fail(503,'CLUB_LEDGER_INCONSISTENT','Não foi possível conferir o saldo. Fale com o suporte TOORU.');}
 if(state.balance!==Number(member.balance)||state.seq!==Number(member.seq))return h.fail(503,'CLUB_LEDGER_INCONSISTENT','Não foi possível conferir o saldo. Fale com o suporte TOORU.');
 return {member,entries,state};
}
const reversedIds=(entries:readonly Row[])=>new Set(entries.filter(e=>e.kind==='REVERSAL').map(e=>e.reversal_of));
function todayFlags(entries:readonly Row[],day:string){
 const reversed=reversedIds(entries);
 return {
  visitedToday:entries.some(e=>e.kind==='EARN'&&e.earn_basis==='VISIT'&&e.local_day===day&&!reversed.has(e.id)),
  redeemedToday:entries.some(e=>e.kind==='REDEEM'&&e.local_day===day&&!reversed.has(e.id))
 };
}
const KIND_LABEL:Record<string,string>={EARN:'Pontos ganhos',REDEEM:'Resgate',REVERSAL:'Lançamento desfeito',EXPIRE:'Pontos vencidos',REMOVE:'Cadastro encerrado'};
function customerHistory(entries:readonly Row[]){
 return [...entries].reverse().slice(0,15).map(e=>({kind:e.kind,label:KIND_LABEL[e.kind],delta:e.delta,occurredAt:e.occurred_at,rewardName:e.reward_name??null,expiresAt:e.kind==='EARN'?e.expires_at:null}));
}
function operatorHistory(entries:readonly Row[],canReverse:boolean){
 const reversed=reversedIds(entries);
 return [...entries].reverse().slice(0,40).map(e=>({id:e.id,kind:e.kind,label:KIND_LABEL[e.kind],points:e.points,delta:e.delta,
  occurredAt:e.occurred_at,expiresAt:e.expires_at,rewardName:e.reward_name??null,amountCents:e.amount_cents??null,reference:e.reference??null,
  basis:e.earn_basis??null,actorName:e.actor_name??(e.actor_type==='SYSTEM'?'Sistema':'Restaurante'),reason:e.reason??null,
  reversed:reversed.has(e.id),canReverse:canReverse&&(e.kind==='EARN'||e.kind==='REDEEM')&&!reversed.has(e.id)}));
}
function memberSummary(member:Row,state:ClubState,entries:readonly Row[],nowIso:string,timezone:string){
 const soon=expiringSoon(state,nowIso);
 return {balance:availableNow(state,nowIso),expiringSoon:soon,...todayFlags(entries,localDay(nowIso,timezone)),joinedAt:member.joined_at};
}

/** Escreve as linhas planejadas + o novo saldo numa única transação, travada pela sequência do membro.
 * `guard` revalida no próprio lote quem está gravando (sessão, módulo, programa ativo). */
async function commit(db:Database,h:ClubHelpers,a:{rid:string;member:Row;state:ClubState;nowIso:string;operationId:string;
 op:Parameters<typeof planOperation>[2];fields:Record<string,unknown>;actor:{type:'STAFF'|'RESTAURANT'|'SYSTEM';ref:string|null;name:string|null};
 guard:{sql:string;args:unknown[]};memberSet?:{sql:string;args:unknown[]};memberWhere?:{sql:string;args:unknown[]}}){
 let plan:ReturnType<typeof planOperation>;
 try{plan=planOperation(a.state,a.nowIso,a.op);}
 catch(e){
  const code=e instanceof Error?e.message:'';
  if(code==='CLUB_INSUFFICIENT_POINTS')return h.fail(409,code,'Saldo de pontos insuficiente.');
  if(code==='CLUB_POINTS_ALREADY_USED')return h.fail(409,code,'Esses pontos já foram usados ou venceram. Desfaça antes o resgate.');
  return h.fail(422,'CLUB_INVALID_POINTS','Quantidade de pontos inválida.');
 }
 if(!plan.entries.length)return {entries:[] as Row[],balance:a.state.balance};
 const base=Number(a.member.seq),ids:string[]=[];
 const statements:Prepared[]=plan.entries.map((p,i)=>{
  const last=i===plan.entries.length-1,id=h.randomId('vcl_');ids.push(id);
  const f:Record<string,unknown>=last?a.fields:{};
  const cols=['id','restaurant_id','member_id','seq','kind','points','delta','balance_after','expires_at','actor_type','actor_ref','actor_name','operation_id','occurred_at',...Object.keys(f)];
  const vals=[id,a.rid,a.member.id,p.seq,p.kind,p.points,p.delta,p.balanceAfter,p.expiresAt,
   p.kind==='EXPIRE'?'SYSTEM':a.actor.type,p.kind==='EXPIRE'?null:a.actor.ref,p.kind==='EXPIRE'?null:a.actor.name,
   last?a.operationId:a.operationId+':exp',a.nowIso,...Object.values(f)];
  return db.prepare(`INSERT INTO vertice_club_ledger(${cols.join(',')}) SELECT ${cols.map(()=>'?').join(',')}
   WHERE EXISTS(SELECT 1 FROM vertice_club_members WHERE restaurant_id=? AND id=? AND seq=? AND status='ACTIVE'${a.memberWhere?' AND ('+a.memberWhere.sql+')':''})
   AND (${a.guard.sql})`).bind(...vals,a.rid,a.member.id,base,...(a.memberWhere?.args??[]),...a.guard.args);
 });
 statements.push(db.prepare(`UPDATE vertice_club_members SET balance=?,seq=?,next_expiry_at=?,last_activity_at=?${a.memberSet?','+a.memberSet.sql:''}
  WHERE restaurant_id=? AND id=? AND seq=? AND EXISTS(SELECT 1 FROM vertice_club_ledger WHERE restaurant_id=? AND member_id=? AND seq=? AND id=?)`)
  .bind(plan.final.balance,plan.final.seq,nextExpiry(plan.final),a.nowIso,...(a.memberSet?.args??[]),a.rid,a.member.id,base,a.rid,a.member.id,plan.final.seq,ids[ids.length-1]));
 let results;
 try{results=await db.batch(statements);}
 catch(e){
  const msg=e instanceof Error?e.message:String(e);
  if(/reference/.test(msg))return h.fail(409,'CLUB_REFERENCE_USED','Esta comanda já recebeu pontos.');
  if(/operation_id/.test(msg))return {entries:[] as Row[],balance:a.state.balance,replayed:true};
  if(/reversal_of/.test(msg))return h.fail(409,'CLUB_ALREADY_REVERSED','Este lançamento já foi desfeito.');
  if(/UNIQUE|BALANCE_MISMATCH|CHECK/.test(msg))return h.fail(409,'CLUB_CONFLICT','O saldo mudou agora há pouco. Consulte o cliente de novo e repita.');
  throw e;
 }
 if(!changed(results[0])||!changed(results[results.length-1]))return h.fail(409,'CLUB_CONFLICT','O saldo mudou ou o Clube foi pausado. Consulte o cliente de novo e repita.');
 return {entries:plan.entries,balance:plan.final.balance,ids};
}
async function existingOperation(db:Database,h:ClubHelpers,rid:string,operationId:string){
 return h.one(db,'SELECT id,member_id,kind,points,balance_after FROM vertice_club_ledger WHERE restaurant_id=? AND operation_id=?',rid,operationId);
}

/** Revalidação transacional do operador (mesma ideia do staffWriteGuard), com regra fixa por perfil. */
function staffGuard(p:StaffPrincipal,nowIso:string,roles:readonly string[]){
 return {sql:`EXISTS(SELECT 1 FROM vertice_staff_sessions s
  JOIN vertice_staff_members m ON m.restaurant_id=s.restaurant_id AND m.id=s.staff_id
  JOIN vertice_staff_devices d ON d.restaurant_id=s.restaurant_id AND d.id=s.device_id
  JOIN restaurants r ON r.id=s.restaurant_id JOIN vertice_restaurant_modules v ON v.restaurant_id=r.id
  JOIN vertice_club_settings c ON c.restaurant_id=r.id
  WHERE s.restaurant_id=? AND s.id=? AND s.staff_id=? AND s.device_id=? AND s.revoked_at IS NULL AND s.expires_at>?
  AND m.status='ACTIVE' AND d.status='AUTHORIZED' AND r.status='ACTIVE' AND v.staff_enabled=1 AND v.loyalty_enabled=1 AND c.active=1
  AND m.role IN (${roles.map(r=>"'"+r+"'").join(',')}))`,args:[p.restaurantId,p.sessionId,p.staffId,p.deviceId,nowIso]};
}
function restaurantGuard(auth:Row,nowIso:string){
 return {sql:`EXISTS(SELECT 1 FROM auth_sessions a JOIN restaurants r ON r.id=a.restaurant_id JOIN vertice_restaurant_modules v ON v.restaurant_id=r.id
  WHERE a.id=? AND a.restaurant_id=? AND a.revoked_at IS NULL AND a.expires_at>? AND r.status='ACTIVE' AND v.loyalty_enabled=1)`,args:[auth.id,auth.restaurant_id,nowIso]};
}
function requireKey(env:Env,h:ClubHelpers){
 if(!customerKeyAvailable(env.CUSTOMER_DATA_KEY))return h.fail(503,'CUSTOMER_DATA_KEY_UNAVAILABLE','A chave de proteção de dados dos clientes não está configurada no servidor.');
 return env.CUSTOMER_DATA_KEY!;
}
function requireCollection(env:Env,h:ClubHelpers){
 if(!customerCollectionReady(env))return h.fail(409,'CLUB_JOIN_UNAVAILABLE','O cadastro de novos clientes ainda não foi liberado neste ambiente.');
 return env.CUSTOMER_DATA_KEY!;
}
async function findByPhone(db:Database,h:ClubHelpers,env:Env,rid:string,raw:unknown){
 const phone=normalizeCustomerPhone(raw);
 if(!phone)return h.fail(422,'CLUB_PHONE_INVALID','Confira o número de WhatsApp com DDD.');
 const key=requireKey(env,h);
 const lookup=await phoneLookup(key,rid,phone);
 const member=await h.one(db,"SELECT id FROM vertice_club_members WHERE restaurant_id=? AND phone_lookup_digest=? AND status='ACTIVE'",rid,lookup);
 return {phone,lookup,key,memberId:member?.id as string|undefined};
}
async function createMember(db:Database,h:ClubHelpers,key:string,ctx:ClubContext,name:string,phone:string,via:'CUSTOMER'|'STAFF',nowIso:string,guard:{sql:string;args:unknown[]}){
 const prot=await protectIdentity(key,ctx.restaurantId,{name,phone});
 const id=h.randomId('vcm_');
 const result=await db.prepare(`INSERT OR IGNORE INTO vertice_club_members(id,restaurant_id,name_cipher,phone_cipher,phone_lookup_digest,terms_version,joined_via,joined_at,last_activity_at)
  SELECT ?,?,?,?,?,?,?,?,? WHERE (${guard.sql})`).bind(id,ctx.restaurantId,prot.nameCipher,prot.phoneCipher,prot.phoneLookupDigest,ctx.rulesVersion,via,nowIso,nowIso,...guard.args).run();
 const row=await h.one(db,"SELECT id FROM vertice_club_members WHERE restaurant_id=? AND phone_lookup_digest=? AND status='ACTIVE'",ctx.restaurantId,prot.phoneLookupDigest);
 if(!row)return h.fail(409,'CLUB_CONFLICT','O Clube foi pausado. Tente novamente mais tarde.');
 return {id:row.id as string,created:changed(result)};
}
async function identifiedPrefill(db:Database,h:ClubHelpers,env:Env,rid:string,clientId:string):Promise<{name:string;phone:string}|null>{
 if(!customerCollectionReady(env))return null;
 const row=await h.one(db,`SELECT c.name_cipher,c.phone_cipher FROM customer_identifications ci
  JOIN restaurant_customers c ON c.restaurant_id=ci.restaurant_id AND c.id=ci.customer_id
  WHERE ci.restaurant_id=? AND ci.client_session_id=? AND ci.status='IDENTIFIED'`,rid,clientId);
 if(!row)return null;
 try{return await unprotectIdentity(env.CUSTOMER_DATA_KEY!,rid,{name_cipher:String(row.name_cipher),phone_cipher:String(row.phone_cipher)});}
 catch{return null;}
}
function publicInfo(ctx:ClubContext,rewards:Row[]){
 const s=ctx.settings;
 return {programName:s.programName,earnMode:s.earnMode,pointsPerReal:s.pointsPerReal,visitPoints:s.visitPoints,
  validityMonths:s.validityMonths,rulesNote:s.rulesNote,rulesVersion:ctx.rulesVersion,rewards};
}

export async function handleVerticeClubRoute(req:Request,url:URL,db:Database,env:Env,h:ClubHelpers):Promise<Response|null>{
 const path=url.pathname,m=req.method;
 const pub=path.match(/^\/api\/v1\/public\/tags\/([A-Za-z0-9_-]{20,100})\/club(\/balance|\/join)?$/);
 if(pub)return publicRoute(req,db,env,h,pub[1],pub[2]??'');
 if(path==='/api/v1/vertice/staff/club'||path.startsWith('/api/v1/vertice/staff/club/'))return staffRoute(req,path.slice('/api/v1/vertice/staff/club'.length),m,db,env,h);
 if(path==='/api/v1/restaurant/club'||path.startsWith('/api/v1/restaurant/club/'))return restaurantRoute(req,url,path.slice('/api/v1/restaurant/club'.length),m,db,env,h);
 return null;
}

// ---------- Cliente (página NFC) ----------
async function publicRoute(req:Request,db:Database,env:Env,h:ClubHelpers,tag:string,sub:string):Promise<Response>{
 const client=await h.clientAuth(req,db,tag);
 const ctx=await loadContext(db,h,client.restaurant_id);
 if(!ctx.moduleOn||!ctx.settings.active)return unavailable(h);
 if(sub===''){
  if(req.method!=='GET')return h.fail(405,'METHOD_NOT_ALLOWED');
  // Pedido do Kaue (06/12): quem já se identificou ao abrir o NFC neste celular vê o Clube com nome e WhatsApp preenchidos.
  // Só para a mesma sessão que digitou os dados; entrar continua exigindo o aceite do regulamento e o toque em Entrar.
  return h.json({...publicInfo(ctx,await activeRewards(db,h,ctx.restaurantId)),joinAvailable:customerCollectionReady(env),
   prefill:await identifiedPrefill(db,h,env,ctx.restaurantId,client.id)});
 }
 if(req.method!=='POST')return h.fail(405,'METHOD_NOT_ALLOWED');
 // Consulta por número sem senha (decisão do proprietário): limite curto por sessão e por rede contra varredura.
 const ip=req.headers.get('cf-connecting-ip')||'unknown';
 await h.throttle(db,'club-public',client.id,8,60_000);
 await h.throttle(db,'club-public-ip',ctx.restaurantId+':'+ip,40,10*60_000);
 const body=await h.readBody(req),nowIso=h.now();
 let memberId:string|undefined;
 if(sub==='/join'){
  if(body.acceptTerms!==true)return h.fail(422,'CLUB_TERMS_REQUIRED','Para entrar no Clube, aceite o regulamento.');
  const identity=normalizeCustomerIdentity({name:body.name,phone:body.phone});
  if(!identity)return h.fail(422,'CLUB_IDENTITY_INVALID','Confira o nome e o WhatsApp com DDD.');
  const key=requireCollection(env,h);
  const guard={sql:`EXISTS(SELECT 1 FROM vertice_club_settings c JOIN vertice_restaurant_modules v ON v.restaurant_id=c.restaurant_id
   WHERE c.restaurant_id=? AND c.active=1 AND v.loyalty_enabled=1 AND v.staff_enabled=1)`,args:[ctx.restaurantId]};
  memberId=(await createMember(db,h,key,ctx,identity.name,identity.phone,'CUSTOMER',nowIso,guard)).id;
 }else{
  memberId=(await findByPhone(db,h,env,ctx.restaurantId,body.phone)).memberId;
  if(!memberId)return h.json({member:false,joinAvailable:customerCollectionReady(env)});
 }
 const {member,entries,state}=await loadMember(db,h,ctx.restaurantId,memberId);
 // Sem nome nem valores em reais: quem sabe o número vê só pontos.
 const summary=memberSummary(member,state,entries,nowIso,ctx.timezone);
 return h.json({member:true,balance:summary.balance,expiringSoon:summary.expiringSoon,redeemedToday:summary.redeemedToday,history:customerHistory(entries)});
}

// ---------- Equipe (/equipe) ----------
async function staffRoute(req:Request,sub:string,m:string,db:Database,env:Env,h:ClubHelpers):Promise<Response>{
 const p=await verticeStaffAuth(req,db,h);
 const ctx=await loadContext(db,h,p.restaurantId);
 if(!ctx.moduleOn)return unavailable(h);
 if(!ctx.settings.active)return h.fail(404,'VERTICE_CLUB_PAUSED','O Clube está pausado. O restaurante pode reativá-lo em Clube de Benefícios.');
 if(!(OPERATOR_ROLES as readonly string[]).includes(p.role))return h.fail(403,'STAFF_PERMISSION_DENIED','Seu perfil não opera o Clube.');
 const nowIso=h.now();
 const checkout=sub.match(/^\/checkout\/(vck_[a-f0-9-]{36})$/);
 if(checkout){
  if(m!=='GET')return h.fail(405,'METHOD_NOT_ALLOWED');if(!['CASHIER','MANAGER'].includes(p.role)||!staffMay(p,'VIEW_BILL'))return h.fail(403,'STAFF_PERMISSION_DENIED');
  const check=await h.one(db,'SELECT table_session_id FROM vertice_checks WHERE restaurant_id=? AND id=?',ctx.restaurantId,checkout[1]);if(!check)return h.fail(404,'NOT_FOUND');
  const linked=await h.all(db,`SELECT DISTINCT m.id FROM customer_identifications ci JOIN restaurant_customers c ON c.restaurant_id=ci.restaurant_id AND c.id=ci.customer_id JOIN vertice_club_members m ON m.restaurant_id=c.restaurant_id AND m.phone_lookup_digest=c.phone_lookup_digest AND m.status='ACTIVE' WHERE ci.restaurant_id=? AND ci.table_session_id=? AND ci.status='IDENTIFIED' ORDER BY m.id LIMIT 30`,ctx.restaurantId,check.table_session_id);
  const credited=!!await h.one(db,"SELECT 1 FROM vertice_club_ledger WHERE restaurant_id=? AND kind='EARN' AND reference=?",ctx.restaurantId,checkout[1]);
  const members=await Promise.all(linked.map(row=>staffMemberView(db,h,env,ctx,row.id,nowIso)));return h.json({members,credited});
 }
 return clubOperations(req,sub,m,db,env,h,ctx,nowIso,{staffId:p.staffId,name:p.displayName,role:p.role,throttleKey:p.sessionId,guard:roles=>staffGuard(p,nowIso,roles)});
}
/** Quem opera o Clube: funcionário com PIN individual, seja pela sessão do /equipe, seja pelo PIN digitado no painel do restaurante.
 * `guard` revalida no próprio lote de gravação que essa pessoa continua ativa e autorizada. */
type ClubOperator={staffId:string;name:string;role:string;throttleKey:string;guard:(roles:readonly string[])=>{sql:string;args:unknown[]}};
async function clubOperations(req:Request,sub:string,m:string,db:Database,env:Env,h:ClubHelpers,ctx:ClubContext,nowIso:string,who:ClubOperator):Promise<Response>{
 const canReverse=who.role==='MANAGER';
 const today=localDay(nowIso,ctx.timezone);
 const actor={type:'STAFF' as const,ref:who.staffId,name:who.name};
 if(sub===''){
  if(m!=='GET')return h.fail(405,'METHOD_NOT_ALLOWED');
  return h.json({...publicInfo(ctx,await activeRewards(db,h,ctx.restaurantId)),canReverse,joinAvailable:customerCollectionReady(env)});
 }
 const history=sub.match(/^\/members\/(vcm_[A-Za-z0-9_-]{8,80})\/history$/);
 if(history){
  if(m!=='GET')return h.fail(405,'METHOD_NOT_ALLOWED');
  const {entries}=await loadMember(db,h,ctx.restaurantId,history[1]);
  return h.json({history:operatorHistory(entries,canReverse)});
 }
 if(m!=='POST')return h.fail(405,'METHOD_NOT_ALLOWED');
 const body=await h.readBody(req);
 const staffMessage=sub.match(/^\/members\/(vcm_[A-Za-z0-9_-]{8,80})\/message$/);
 if(staffMessage){
  await h.throttle(db,'club-message',who.throttleKey,30,60_000);
  return h.json(await memberMessage(db,h,env,ctx,staffMessage[1],body.kind,nowIso,{type:'STAFF',ref:who.staffId}));
 }
 if(sub==='/lookup'){
  await h.throttle(db,'club-staff-lookup',who.throttleKey,60,60_000);
  const found=await findByPhone(db,h,env,ctx.restaurantId,body.phone);
  if(!found.memberId)return h.json({member:null,phoneMasked:maskPhone(found.phone)});
  return h.json({member:await staffMemberView(db,h,env,ctx,found.memberId,nowIso)});
 }
 if(sub==='/members'){
  if(body.consent!==true)return h.fail(422,'CLUB_TERMS_REQUIRED','Confirme que o cliente aceitou o regulamento.');
  const identity=normalizeCustomerIdentity({name:body.name,phone:body.phone});
  if(!identity)return h.fail(422,'CLUB_IDENTITY_INVALID','Confira o nome e o WhatsApp com DDD.');
  await h.throttle(db,'club-staff-join',who.throttleKey,30,60_000);
  const key=requireCollection(env,h);
  const created=await createMember(db,h,key,ctx,identity.name,identity.phone,'STAFF',nowIso,who.guard(OPERATOR_ROLES));
  return h.json({created:created.created,member:await staffMemberView(db,h,env,ctx,created.id,nowIso)},created.created?201:200);
 }
 if(sub==='/earn'){
  const operationId=normalizeOperationId(body.operationId);
  if(!operationId)return h.fail(422,'CLUB_OPERATION_INVALID','Operação inválida. Atualize a tela.');
  const replay=await existingOperation(db,h,ctx.restaurantId,operationId);
  if(replay){if(replay.member_id!==body.memberId||replay.kind!=='EARN')return h.fail(409,'CLUB_CONFLICT');return h.json({replayed:true,points:Number(replay.points),member:await staffMemberView(db,h,env,ctx,replay.member_id,nowIso)});}
  const {member,entries,state}=await loadMember(db,h,ctx.restaurantId,body.memberId);
  let reference=normalizeReference(body.reference);
  if(body.checkId!==undefined||typeof reference==='string'&&/^vck_[a-f0-9-]{36}$/.test(reference)){
   if(!['CASHIER','MANAGER'].includes(who.role)||typeof body.checkId!=='string'||!/^vck_[a-f0-9-]{36}$/.test(body.checkId)||reference!==body.checkId)return h.fail(422,'CLUB_REFERENCE_INVALID');
   const paid=await h.one(db,`SELECT COALESCE(SUM(CASE WHEN e.kind='PAYMENT' THEN e.amount_cents WHEN e.kind='PAYMENT_REVERSAL' THEN -e.amount_cents ELSE 0 END),0) AS paidCents FROM vertice_financial_closures f JOIN vertice_checks c ON c.restaurant_id=f.restaurant_id AND c.id=f.check_id AND c.closed_at IS NOT NULL JOIN table_sessions ts ON ts.restaurant_id=c.restaurant_id AND ts.id=c.table_session_id AND ts.closed_at IS NOT NULL LEFT JOIN vertice_financial_entries e ON e.restaurant_id=f.restaurant_id AND e.check_id=f.check_id WHERE f.restaurant_id=? AND f.check_id=? GROUP BY f.id`,ctx.restaurantId,body.checkId);
   if(!paid||Number(paid.paidCents)<=0)return h.fail(409,'CLUB_REFERENCE_INVALID','Comanda sem recebimento confirmado.');
   if(body.basis==='AMOUNT')body.amountCents=Number(paid.paidCents);
   reference=body.checkId;
  }
  if(reference===undefined)return h.fail(422,'CLUB_REFERENCE_INVALID','A comanda pode ter até 40 caracteres.');
  const s=ctx.settings;let points=0,fields:Record<string,unknown>;
  if(body.basis==='AMOUNT'){
   if(s.earnMode==='VISIT')return h.fail(409,'CLUB_BASIS_DISABLED','Este Clube pontua só por visita.');
   if(!Number.isSafeInteger(body.amountCents)||body.amountCents<1||body.amountCents>CLUB_MAX_AMOUNT_CENTS)return h.fail(422,'CLUB_AMOUNT_INVALID','Informe o valor da compra (até R$ 100.000,00).');
   points=pointsForAmount(body.amountCents,s.pointsPerReal);
   if(points<1)return h.fail(422,'CLUB_AMOUNT_TOO_LOW','Valor baixo demais para gerar pontos.');
   fields={earn_basis:'AMOUNT',amount_cents:body.amountCents,reference,local_day:today,rules_version:ctx.rulesVersion,points_per_real:s.pointsPerReal};
  }else if(body.basis==='VISIT'){
   if(s.earnMode==='AMOUNT')return h.fail(409,'CLUB_BASIS_DISABLED','Este Clube pontua só por valor gasto.');
   if(todayFlags(entries,today).visitedToday)return h.fail(409,'CLUB_VISIT_ALREADY_TODAY','A visita de hoje já foi pontuada.');
   points=s.visitPoints;
   fields={earn_basis:'VISIT',reference,local_day:today,rules_version:ctx.rulesVersion};
  }else return h.fail(422,'CLUB_BASIS_INVALID','Escolha valor gasto ou visita.');
  if(reference&&await h.one(db,"SELECT 1 FROM vertice_club_ledger WHERE restaurant_id=? AND kind='EARN' AND reference=?",ctx.restaurantId,reference))
   h.fail(409,'CLUB_REFERENCE_USED','Esta comanda já recebeu pontos.');
  const result=await commit(db,h,{rid:ctx.restaurantId,member,state,nowIso,operationId,
   op:{kind:'EARN',points,expiresAt:addMonths(nowIso,s.validityMonths)},fields,actor,guard:who.guard(OPERATOR_ROLES)});
  return h.json({replayed:!!result.replayed,points,member:await staffMemberView(db,h,env,ctx,member.id,nowIso)},result.replayed?200:201);
 }
 if(sub==='/redeem-code'){
  const {member,entries,state}=await loadMember(db,h,ctx.restaurantId,body.memberId);
  const reward=await rewardFor(db,h,ctx.restaurantId,body.rewardId);
  if(todayFlags(entries,today).redeemedToday)return h.fail(409,'CLUB_DAILY_LIMIT','Este cliente já resgatou uma recompensa hoje.');
  if(availableNow(state,nowIso)<reward.points_cost)return h.fail(409,'CLUB_INSUFFICIENT_POINTS','Saldo de pontos insuficiente.');
  await h.throttle(db,'club-redeem-code',ctx.restaurantId+':'+member.id,5,10*60_000);
  const key=requireKey(env,h);
  const code=createRedeemCode(),expiresAt=new Date(Date.parse(nowIso)+CLUB_CODE_TTL_MS).toISOString();
  const updated=await db.prepare(`UPDATE vertice_club_members SET redeem_code_digest=?,redeem_code_reward_id=?,redeem_code_expires_at=?,redeem_code_attempts=0
   WHERE restaurant_id=? AND id=? AND status='ACTIVE' AND (${who.guard(OPERATOR_ROLES).sql})`)
   .bind(await h.digest('club-code:v1:'+member.id+':'+code),reward.id,expiresAt,ctx.restaurantId,member.id,...who.guard(OPERATOR_ROLES).args).run();
  if(!changed(updated))return h.fail(409,'CLUB_CONFLICT','O Clube foi pausado ou sua sessão mudou.');
  const {phone}=await unprotectIdentity(key,ctx.restaurantId,member as any);
  // O código não volta em campo próprio: só dentro do link do WhatsApp do restaurante para o número do cliente.
  return h.json({whatsappUrl:whatsappRedeemUrl(phone,ctx.settings.programName,reward.name,code),expiresAt,phoneMasked:maskPhone(phone)});
 }
 if(sub==='/redeem'){
  const operationId=normalizeOperationId(body.operationId);
  if(!operationId)return h.fail(422,'CLUB_OPERATION_INVALID','Operação inválida. Atualize a tela.');
  const replay=await existingOperation(db,h,ctx.restaurantId,operationId);
  if(replay)return h.json({replayed:true,member:await staffMemberView(db,h,env,ctx,replay.member_id,nowIso)});
  const {member,entries,state}=await loadMember(db,h,ctx.restaurantId,body.memberId);
  const reward=await rewardFor(db,h,ctx.restaurantId,body.rewardId);
  const code=normalizeRedeemCode(body.code);
  if(!code)return h.fail(422,'CLUB_CODE_INVALID','Digite o código de 6 números que o cliente recebeu.');
  if(!member.redeem_code_digest||member.redeem_code_reward_id!==reward.id||!member.redeem_code_expires_at||member.redeem_code_expires_at<=nowIso)
   h.fail(409,'CLUB_CODE_EXPIRED','Código vencido ou de outra recompensa. Envie um novo código.');
  if(Number(member.redeem_code_attempts)>=CLUB_CODE_MAX_ATTEMPTS)return h.fail(429,'CLUB_CODE_LOCKED','Muitas tentativas. Envie um novo código.');
  const expected=await h.digest('club-code:v1:'+member.id+':'+code);
  if(expected!==member.redeem_code_digest){
   await db.prepare('UPDATE vertice_club_members SET redeem_code_attempts=redeem_code_attempts+1 WHERE restaurant_id=? AND id=? AND redeem_code_digest=?')
    .bind(ctx.restaurantId,member.id,member.redeem_code_digest).run();
   h.fail(422,'CLUB_CODE_INVALID','Código incorreto. Confira com o cliente.');
  }
  if(todayFlags(entries,today).redeemedToday)return h.fail(409,'CLUB_DAILY_LIMIT','Este cliente já resgatou uma recompensa hoje.');
  const result=await commit(db,h,{rid:ctx.restaurantId,member,state,nowIso,operationId,
   op:{kind:'REDEEM',points:Number(reward.points_cost)},
   fields:{reward_id:reward.id,reward_name:reward.name,local_day:today,rules_version:ctx.rulesVersion},actor,guard:who.guard(OPERATOR_ROLES),
   // O código só vale uma vez: confere no lote e é apagado junto do débito.
   memberWhere:{sql:'redeem_code_digest=? AND redeem_code_reward_id=? AND redeem_code_expires_at>?',args:[expected,reward.id,nowIso]},
   memberSet:{sql:'redeem_code_digest=NULL,redeem_code_reward_id=NULL,redeem_code_expires_at=NULL,redeem_code_attempts=0',args:[]}});
  return h.json({replayed:!!result.replayed,rewardName:reward.name,pointsUsed:Number(reward.points_cost),member:await staffMemberView(db,h,env,ctx,member.id,nowIso)},result.replayed?200:201);
 }
 if(sub==='/reverse'){
  if(!canReverse)return h.fail(403,'STAFF_PERMISSION_DENIED','Só a gerência desfaz lançamentos.');
  const operationId=normalizeOperationId(body.operationId);
  if(!operationId)return h.fail(422,'CLUB_OPERATION_INVALID','Operação inválida. Atualize a tela.');
  const reason=normalizeReason(body.reason);
  if(!reason)return h.fail(422,'CLUB_REASON_REQUIRED','Escreva o motivo (3 a 200 caracteres).');
  const replay=await existingOperation(db,h,ctx.restaurantId,operationId);
  if(replay)return h.json({replayed:true,member:await staffMemberView(db,h,env,ctx,replay.member_id,nowIso)});
  if(typeof body.entryId!=='string'||!/^vcl_[A-Za-z0-9_-]{8,80}$/.test(body.entryId))return h.fail(422,'CLUB_ENTRY_INVALID','Lançamento inválido.');
  const original=await h.one(db,'SELECT id,member_id,kind,points FROM vertice_club_ledger WHERE restaurant_id=? AND id=?',ctx.restaurantId,body.entryId);
  if(!original||(original.kind!=='EARN'&&original.kind!=='REDEEM'))return h.fail(404,'CLUB_ENTRY_NOT_FOUND','Lançamento não encontrado.');
  const {member,entries,state}=await loadMember(db,h,ctx.restaurantId,original.member_id);
  if(reversedIds(entries).has(original.id))return h.fail(409,'CLUB_ALREADY_REVERSED','Este lançamento já foi desfeito.');
  const op=original.kind==='EARN'?{kind:'REVERSAL' as const,points:Number(original.points),reversesEarn:{id:original.id}}
   :{kind:'REVERSAL' as const,points:Number(original.points),expiresAt:addMonths(nowIso,ctx.settings.validityMonths)};
  const result=await commit(db,h,{rid:ctx.restaurantId,member,state,nowIso,operationId,op,
   fields:{reversal_of:original.id,reason,local_day:today},actor,guard:who.guard(['MANAGER'])});
  return h.json({replayed:!!result.replayed,member:await staffMemberView(db,h,env,ctx,member.id,nowIso)},result.replayed?200:201);
 }
 return h.fail(404,'ROUTE_NOT_FOUND');
}
async function rewardFor(db:Database,h:ClubHelpers,rid:string,rewardId:unknown){
 if(typeof rewardId!=='string'||!/^vcr_[A-Za-z0-9_-]{8,80}$/.test(rewardId))return h.fail(422,'CLUB_REWARD_INVALID','Escolha uma recompensa.');
 const reward=await h.one(db,'SELECT id,name,points_cost FROM vertice_club_rewards WHERE restaurant_id=? AND id=? AND active=1',rid,rewardId);
 if(!reward)return h.fail(409,'CLUB_REWARD_UNAVAILABLE','Esta recompensa não está mais disponível.');
 return reward as Row;
}
/** Link wa.me com a mensagem do Clube para o número do cliente (o WhatsApp do aparelho do restaurante envia).
 * O servidor só monta o texto; nada é enviado sozinho e nada fica guardado além de um registro sem dados pessoais. */
async function memberMessage(db:Database,h:ClubHelpers,env:Env,ctx:ClubContext,memberId:string,kind:unknown,nowIso:string,
 actor:{type:'STAFF'|'RESTAURANT';ref:string}){
 if(!isClubMessageKind(kind))return h.fail(422,'CLUB_MESSAGE_INVALID','Escolha uma das mensagens do Clube.');
 const {member,state}=await loadMember(db,h,ctx.restaurantId,memberId);
 const key=requireKey(env,h);
 const {name,phone}=await unprotectIdentity(key,ctx.restaurantId,member as any);
 const text=clubMessageText(kind,{programName:ctx.settings.programName,name,balance:availableNow(state,nowIso),expiring:expiringSoon(state,nowIso),
  rewards:await activeRewards(db,h,ctx.restaurantId),timeZone:ctx.timezone});
 if(!text)return kind==='EXPIRING'?h.fail(409,'CLUB_NOTHING_EXPIRING','Este cliente não tem pontos vencendo nos próximos 30 dias.')
  :h.fail(409,'CLUB_NO_REWARD_READY','O saldo deste cliente ainda não alcança nenhuma recompensa ativa.');
 await db.prepare(`INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at) VALUES(?,?,?,?,'VERTICE_CLUB_MESSAGE_LINK','CLUB_MEMBER',?,?)`)
  .bind(h.randomId('aud_'),ctx.restaurantId,actor.type,actor.ref,member.id,nowIso).run();
 return {whatsappUrl:whatsappMessageUrl(phone,text),phoneMasked:maskPhone(phone),text};
}
async function staffMemberView(db:Database,h:ClubHelpers,env:Env,ctx:ClubContext,memberId:string,nowIso:string){
 const {member,entries,state}=await loadMember(db,h,ctx.restaurantId,memberId);
 const key=requireKey(env,h);
 let name='Cliente';
 try{name=await unprotectCustomerName(key,ctx.restaurantId,member.name_cipher);}catch{/* nome ilegível não bloqueia a operação */}
 let phoneMasked='••••';
 try{phoneMasked=maskPhone((await unprotectIdentity(key,ctx.restaurantId,member as any)).phone);}catch{/* idem */}
 return {id:member.id,name,phoneMasked,...memberSummary(member,state,entries,nowIso,ctx.timezone)};
}

// ---------- Balcão do Clube no painel do restaurante (cartão do Kaue, 06/12/2026) ----------
// O painel do restaurante é um login compartilhado: lançar, trocar e desfazer continuam exigindo o PIN individual
// do funcionário (regra D3). O PIN vira um passe curto, assinado e guardado só na memória da tela; cada operação
// revalida no banco que a pessoa segue ativa, com o mesmo PIN e o mesmo papel, e que a sessão do restaurante vale.
const DESK_TTL_MS=15*60_000;
const DESK_HEADER='x-club-operator';
const b64u=(v:Uint8Array)=>btoa(String.fromCharCode(...v)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const fromB64u=(v:string)=>Uint8Array.from(atob(v.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-v.length%4)%4)),c=>c.charCodeAt(0));
/** Hash bem formado que nunca confere (mesmo custo do caminho válido para IDs inexistentes). */
const DESK_DUMMY_PIN_HASH='pbkdf2-sha256:100000:'+b64u(new Uint8Array(16))+':'+b64u(new Uint8Array(32));
async function deskKey(pepper:string){
 return crypto.subtle.importKey('raw',new TextEncoder().encode('club-desk:v1:'+pepper),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}
type DeskPass={r:string;a:string;s:string;e:number;p:string};
async function signDeskPass(pepper:string,pass:DeskPass){
 const body=b64u(new TextEncoder().encode(JSON.stringify(pass)));
 const sig=new Uint8Array(await crypto.subtle.sign('HMAC',await deskKey(pepper),new TextEncoder().encode('v1.'+body)));
 return 'v1.'+body+'.'+b64u(sig);
}
async function readDeskPass(pepper:string,raw:string|null):Promise<DeskPass|null>{
 if(!raw||raw.length>600)return null;
 const parts=raw.split('.');
 if(parts.length!==3||parts[0]!=='v1'||!/^[A-Za-z0-9_-]+$/.test(parts[1])||!/^[A-Za-z0-9_-]{40,50}$/.test(parts[2]))return null;
 try{
  const ok=await crypto.subtle.verify('HMAC',await deskKey(pepper),fromB64u(parts[2]),new TextEncoder().encode('v1.'+parts[1]));
  if(!ok)return null;
  const pass=JSON.parse(new TextDecoder().decode(fromB64u(parts[1])));
  return pass&&typeof pass.r==='string'&&typeof pass.a==='string'&&isStaffId(pass.s)&&Number.isSafeInteger(pass.e)&&typeof pass.p==='string'?pass:null;
 }catch{return null;}
}
function deskGuard(auth:Row,staff:Row,nowIso:string,roles:readonly string[]){
 return {sql:`EXISTS(SELECT 1 FROM auth_sessions a JOIN restaurants r ON r.id=a.restaurant_id
  JOIN vertice_restaurant_modules v ON v.restaurant_id=r.id JOIN vertice_club_settings c ON c.restaurant_id=r.id
  JOIN vertice_staff_members m ON m.restaurant_id=r.id
  WHERE a.id=? AND a.restaurant_id=? AND a.revoked_at IS NULL AND a.expires_at>? AND r.status='ACTIVE'
  AND v.staff_enabled=1 AND v.loyalty_enabled=1 AND c.active=1
  AND m.id=? AND m.status='ACTIVE' AND m.pin_hash=? AND m.role IN (${roles.map(r=>"'"+r+"'").join(',')}))`,
  args:[auth.id,auth.restaurant_id,nowIso,staff.id,staff.pin_hash]};
}
function deskAudit(db:Database,rid:string,authId:string,action:string,staffId:string,at:string,predicate='1=1',params:unknown[]=[]){
 return db.prepare(`INSERT INTO vertice_staff_audit(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at)
  SELECT ?,?,'RESTAURANT',?,?,'STAFF',?,? WHERE (${predicate})`).bind('vsa_'+crypto.randomUUID(),rid,authId,action,staffId,at,...params);
}
async function deskRoute(req:Request,sub:string,m:string,db:Database,env:Env,h:ClubHelpers,auth:Row,ctx:ClubContext,nowIso:string):Promise<Response>{
 const rid=auth.restaurant_id as string;
 if(!ctx.moduleOn)return h.fail(404,'VERTICE_CLUB_DESK_UNAVAILABLE','Para lançar pontos no painel, ligue a Equipe e cadastre funcionários com PIN.');
 if(!ctx.settings.active)return h.fail(404,'VERTICE_CLUB_PAUSED','O Clube está pausado. Reative em Regras do Clube.');
 if(!staffPepperReady(env.STAFF_PIN_PEPPER))return h.fail(503,'STAFF_AUTH_NOT_CONFIGURED','O acesso da equipe ainda não está configurado no servidor.');
 const pepper=env.STAFF_PIN_PEPPER;
 if(sub==='/desk'){
  if(m!=='GET')return h.fail(405,'METHOD_NOT_ALLOWED');
  const staff=await h.all(db,`SELECT id,display_name AS name,role FROM vertice_staff_members WHERE restaurant_id=? AND status='ACTIVE'
   AND role IN ('WAITER','CASHIER','MANAGER') ORDER BY display_name,id LIMIT 200`,rid);
  return h.json({staff,ttlMinutes:DESK_TTL_MS/60_000});
 }
 if(sub==='/desk/login'){
  if(m!=='POST')return h.fail(405,'METHOD_NOT_ALLOWED');
  const ip=req.headers.get('cf-connecting-ip')||'unknown';
  await h.throttle(db,'club-desk-login',auth.id+':'+ip,20,15*60_000);
  const body=await h.readBody(req);
  const pin=typeof body.pin==='string'?body.pin:'';
  const staffId=isStaffId(body.staffId)?body.staffId:null;
  const staff=staffId?await h.one(db,`SELECT id,display_name,role,pin_hash,locked_until FROM vertice_staff_members
   WHERE id=? AND restaurant_id=? AND status='ACTIVE' AND role IN ('WAITER','CASHIER','MANAGER')`,staffId,rid):null;
  if(!staff){
   await verifyStaffPin(validStaffPin(pin)?pin:'135790',pepper,DESK_DUMMY_PIN_HASH);
   return h.fail(401,'INVALID_CREDENTIALS','Funcionário ou PIN incorreto.');
  }
  if(isPinLocked(staff.locked_until,nowIso))return h.fail(423,'STAFF_PIN_LOCKED','PIN bloqueado por 15 minutos depois de muitas tentativas.');
  if(!(await verifyStaffPin(pin,pepper,staff.pin_hash))){
   const lockUntil=new Date(Date.parse(nowIso)+PIN_LOCK_MS).toISOString();
   // Mesmo contador do login do /equipe: errar aqui também bloqueia o PIN da pessoa.
   await db.batch([
    db.prepare(`UPDATE vertice_staff_members SET
      locked_until=CASE WHEN failed_pin_attempts+1>=? THEN ? ELSE locked_until END,
      failed_pin_attempts=CASE WHEN failed_pin_attempts+1>=? THEN 0 ELSE failed_pin_attempts+1 END
     WHERE id=? AND restaurant_id=? AND (locked_until IS NULL OR locked_until<=?)`)
     .bind(PIN_MAX_FAILURES,lockUntil,PIN_MAX_FAILURES,staff.id,rid,nowIso),
    deskAudit(db,rid,auth.id,'CLUB_DESK_PIN_FAILED',staff.id,nowIso),
    deskAudit(db,rid,auth.id,'STAFF_PIN_LOCKED',staff.id,nowIso,
     'EXISTS(SELECT 1 FROM vertice_staff_members WHERE id=? AND restaurant_id=? AND locked_until=?)',[staff.id,rid,lockUntil])
   ]);
   return h.fail(401,'INVALID_CREDENTIALS','Funcionário ou PIN incorreto.');
  }
  const expiresAt=Date.parse(nowIso)+DESK_TTL_MS;
  await db.batch([
   db.prepare(`UPDATE vertice_staff_members SET failed_pin_attempts=0 WHERE id=? AND restaurant_id=? AND pin_hash=?`).bind(staff.id,rid,staff.pin_hash),
   deskAudit(db,rid,auth.id,'CLUB_DESK_LOGIN',staff.id,nowIso)
  ]);
  const pass=await signDeskPass(pepper,{r:rid,a:auth.id,s:staff.id,e:expiresAt,p:await h.digest('club-desk-pin:'+staff.pin_hash)});
  return h.json({operator:{pass,staffId:staff.id,name:staff.display_name,role:staff.role,canReverse:staff.role==='MANAGER',
   expiresAt:new Date(expiresAt).toISOString()}},201);
 }
 // Demais rotas: o passe precisa ser deste restaurante, desta sessão do painel e do PIN atual da pessoa.
 const pass=await readDeskPass(pepper,req.headers.get(DESK_HEADER));
 if(!pass||pass.r!==rid||pass.a!==auth.id||pass.e<=Date.parse(nowIso))return h.fail(401,'CLUB_DESK_PIN_REQUIRED','Digite o PIN do funcionário para continuar.');
 const staff=await h.one(db,`SELECT id,display_name,role,pin_hash FROM vertice_staff_members WHERE id=? AND restaurant_id=? AND status='ACTIVE'
  AND role IN ('WAITER','CASHIER','MANAGER')`,pass.s,rid);
 if(!staff||await h.digest('club-desk-pin:'+staff.pin_hash)!==pass.p)return h.fail(401,'CLUB_DESK_PIN_REQUIRED','Digite o PIN do funcionário para continuar.');
 // /desk/info = regras e recompensas para quem está atendendo (equivale ao GET do /equipe).
 return clubOperations(req,sub==='/desk/info'?'':sub.slice('/desk'.length),m,db,env,h,ctx,nowIso,{staffId:staff.id,name:staff.display_name,role:staff.role,
  throttleKey:auth.id+':'+staff.id,guard:roles=>deskGuard(auth,staff,nowIso,roles)});
}

// ---------- Restaurante (/restaurante) ----------
async function restaurantRoute(req:Request,url:URL,sub:string,m:string,db:Database,env:Env,h:ClubHelpers):Promise<Response>{
 const auth=await h.restaurantAuth(req,db),rid=auth.restaurant_id as string;
 const ctx=await loadContext(db,h,rid);
 const row=await h.one(db,'SELECT COALESCE(loyalty_enabled,0) AS loyalty FROM vertice_restaurant_modules WHERE restaurant_id=?',rid);
 if(Number(row?.loyalty)!==1)return unavailable(h);
 const token=h.cookies(req).tooru_rest;
 if(!await csrfAllowed(req,'restaurant-club',token,h.digest))return h.fail(403,'CSRF_FAILED');
 const nowIso=h.now();
 if(sub==='/desk'||sub.startsWith('/desk/'))return deskRoute(req,sub,m,db,env,h,auth,ctx,nowIso);
 if(sub===''){
  if(m!=='GET')return h.fail(405,'METHOD_NOT_ALLOWED');
  const [rewards,stats]=await Promise.all([
   h.all(db,'SELECT id,name,description,points_cost,active,revision FROM vertice_club_rewards WHERE restaurant_id=? ORDER BY active DESC,points_cost,name LIMIT 100',rid),
   h.one(db,`SELECT (SELECT count(*) FROM vertice_club_members WHERE restaurant_id=? AND status='ACTIVE') AS members,
    (SELECT COALESCE(sum(balance),0) FROM vertice_club_members WHERE restaurant_id=? AND status='ACTIVE') AS circulating,
    (SELECT COALESCE(sum(points),0) FROM vertice_club_ledger WHERE restaurant_id=? AND kind='EARN' AND occurred_at>=?) AS earned30,
    (SELECT count(*) FROM vertice_club_ledger WHERE restaurant_id=? AND kind='REDEEM' AND occurred_at>=?) AS redeemed30`,
    rid,rid,rid,new Date(Date.parse(nowIso)-30*86_400_000).toISOString(),rid,new Date(Date.parse(nowIso)-30*86_400_000).toISOString())
  ]);
  return h.json({settings:ctx.settings,configured:ctx.configured,revision:ctx.revision,rulesVersion:ctx.rulesVersion,staffEnabled:ctx.moduleOn,
   joinAvailable:customerCollectionReady(env),keyConfigured:customerKeyAvailable(env.CUSTOMER_DATA_KEY),
   rewards:rewards.map(r=>({id:r.id,name:r.name,description:r.description,pointsCost:Number(r.points_cost),active:r.active===1,revision:Number(r.revision)})),
   stats:{members:Number(stats?.members??0),pointsInCirculation:Number(stats?.circulating??0),pointsEarned30d:Number(stats?.earned30??0),redemptions30d:Number(stats?.redeemed30??0)},
   csrfToken:await sessionCsrfToken('restaurant-club',token,h.digest)});
 }
 if(sub==='/settings'){
  if(m!=='PUT')return h.fail(405,'METHOD_NOT_ALLOWED');
  const body=await h.readBody(req);
  const next=normalizeClubSettings(body);
  if(!next||!Number.isSafeInteger(body.revision)||body.revision<0)return h.fail(422,'CLUB_SETTINGS_INVALID','Revise o nome do Clube (3 a 60 letras), pontos por real (1 a 100), pontos por visita (1 a 10.000) e validade (1 a 60 meses).');
  if(body.revision!==ctx.revision)return h.fail(409,'CLUB_SETTINGS_CONFLICT','As regras mudaram em outra tela. Atualize antes de salvar.');
  await h.throttle(db,'club-settings',auth.id,20,60_000);
  const bump=ctx.configured&&rulesChanged(ctx.settings,next)?1:0;
  const result=await db.prepare(`INSERT INTO vertice_club_settings(restaurant_id,active,program_name,earn_mode,points_per_real,visit_points,validity_months,rules_note,rules_version,revision,updated_at)
   SELECT ?,?,?,?,?,?,?,?,1,1,? WHERE (${restaurantGuard(auth,nowIso).sql})
   ON CONFLICT(restaurant_id) DO UPDATE SET active=excluded.active,program_name=excluded.program_name,earn_mode=excluded.earn_mode,
    points_per_real=excluded.points_per_real,visit_points=excluded.visit_points,validity_months=excluded.validity_months,rules_note=excluded.rules_note,
    rules_version=vertice_club_settings.rules_version+?,revision=vertice_club_settings.revision+1,updated_at=excluded.updated_at
   WHERE vertice_club_settings.revision=?`)
   .bind(rid,next.active?1:0,next.programName,next.earnMode,next.pointsPerReal,next.visitPoints,next.validityMonths,next.rulesNote,nowIso,...restaurantGuard(auth,nowIso).args,bump,body.revision).run();
  if(!changed(result))return h.fail(409,'CLUB_SETTINGS_CONFLICT','As regras mudaram em outra tela. Atualize antes de salvar.');
  await db.prepare(`INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at,metadata) VALUES(?,?,'RESTAURANT',?,'VERTICE_CLUB_SETTINGS','RESTAURANT',?,?,?)`)
   .bind(h.randomId('aud_'),rid,auth.account_id,rid,nowIso,JSON.stringify({active:next.active,rulesChanged:!!bump})).run();
  const fresh=await loadContext(db,h,rid);
  return h.json({settings:fresh.settings,revision:fresh.revision,rulesVersion:fresh.rulesVersion,configured:true});
 }
 if(sub==='/rewards'||/^\/rewards\/vcr_[A-Za-z0-9_-]{8,80}$/.test(sub)){
  const body=await h.readBody(req);
  const reward=normalizeReward(body);
  if(!reward)return h.fail(422,'CLUB_REWARD_INVALID','Revise a recompensa: nome (2 a 60 letras), descrição (até 200) e pontos (1 a 1.000.000).');
  await h.throttle(db,'club-rewards',auth.id,30,60_000);
  const guard=restaurantGuard(auth,nowIso);
  if(sub==='/rewards'){
   if(m!=='POST')return h.fail(405,'METHOD_NOT_ALLOWED');
   const count=await h.one(db,'SELECT count(*) AS n FROM vertice_club_rewards WHERE restaurant_id=?',rid);
   if(Number(count?.n)>=100)return h.fail(409,'CLUB_REWARD_LIMIT','Limite de 100 recompensas. Desative ou edite uma existente.');
   const id=h.randomId('vcr_');
   const r=await db.prepare(`INSERT INTO vertice_club_rewards(id,restaurant_id,name,description,points_cost,active,created_at,updated_at) SELECT ?,?,?,?,?,?,?,? WHERE (${guard.sql})`)
    .bind(id,rid,reward.name,reward.description,reward.pointsCost,reward.active?1:0,nowIso,nowIso,...guard.args).run();
   if(!changed(r))return h.fail(409,'CLUB_CONFLICT','Sessão alterada. Atualize a página.');
   return h.json({id},201);
  }
  if(m!=='PUT')return h.fail(405,'METHOD_NOT_ALLOWED');
  if(!Number.isSafeInteger(body.revision)||body.revision<1)return h.fail(422,'CLUB_REWARD_INVALID','Atualize a página e tente de novo.');
  // Editar a recompensa não muda resgates feitos: cada resgate guardou nome e pontos usados.
  const r=await db.prepare(`UPDATE vertice_club_rewards SET name=?,description=?,points_cost=?,active=?,revision=revision+1,updated_at=?
   WHERE restaurant_id=? AND id=? AND revision=? AND (${guard.sql})`)
   .bind(reward.name,reward.description,reward.pointsCost,reward.active?1:0,nowIso,rid,sub.slice('/rewards/'.length),body.revision,...guard.args).run();
  if(!changed(r))return h.fail(409,'CLUB_REWARD_CONFLICT','A recompensa mudou em outra tela. Atualize a página.');
  return h.json({ok:true});
 }
 if(sub==='/members'){
  if(m!=='GET')return h.fail(405,'METHOD_NOT_ALLOWED');
  const page=Math.max(0,Math.min(500,Number.parseInt(url.searchParams.get('page')||'0',10)||0)),size=50;
  const key=requireKey(env,h);
  const q=url.searchParams.get('q');
  if(q!==null&&q.trim()){
   // Nome e WhatsApp são cifrados: a busca abre os cadastros mais recentes (até 2.000) no servidor e devolve só os 50 primeiros que batem.
   const match=clubSearchMatcher(q);
   if(!match)return h.fail(422,'CLUB_SEARCH_INVALID','Digite pelo menos 2 letras do nome ou 3 números do WhatsApp.');
   await h.throttle(db,'club-search',auth.id,30,60_000);
   const all=await h.all(db,`SELECT id,name_cipher,phone_cipher,balance,joined_at,last_activity_at,joined_via FROM vertice_club_members
    WHERE restaurant_id=? AND status='ACTIVE' ORDER BY last_activity_at DESC,id LIMIT 2000`,rid);
   const found:Row[]=[];
   for(const r of all){
    try{const v=await unprotectIdentity(key,rid,r as any);if(match(v.name,v.phone))found.push({id:r.id,name:v.name,phoneMasked:maskPhone(v.phone),balance:Number(r.balance),
     joinedAt:r.joined_at,lastActivityAt:r.last_activity_at,joinedVia:r.joined_via});}catch{/* registro ilegível fica fora da busca */}
    if(found.length>size)break;
   }
   return h.json({members:found.slice(0,size),page:0,hasMore:false,query:q.trim(),truncated:found.length>size||all.length>=2000});
  }
  const rows=await h.all(db,`SELECT id,name_cipher,phone_cipher,balance,joined_at,last_activity_at,joined_via FROM vertice_club_members
   WHERE restaurant_id=? AND status='ACTIVE' ORDER BY last_activity_at DESC,id LIMIT ? OFFSET ?`,rid,size+1,page*size);
  const members=await Promise.all(rows.slice(0,size).map(async r=>{
   let name='Cliente',phoneMasked='••••';
   try{const v=await unprotectIdentity(key,rid,r as any);name=v.name;phoneMasked=maskPhone(v.phone);}catch{/* registro ilegível continua listado */}
   return {id:r.id,name,phoneMasked,balance:Number(r.balance),joinedAt:r.joined_at,lastActivityAt:r.last_activity_at,joinedVia:r.joined_via};
  }));
  return h.json({members,page,hasMore:rows.length>size});
 }
 const restaurantMessage=sub.match(/^\/members\/(vcm_[A-Za-z0-9_-]{8,80})\/message$/);
 if(restaurantMessage){
  if(m!=='POST')return h.fail(405,'METHOD_NOT_ALLOWED');
  const body=await h.readBody(req);
  await h.throttle(db,'club-message',auth.id,30,60_000);
  return h.json(await memberMessage(db,h,env,ctx,restaurantMessage[1],body.kind,nowIso,{type:'RESTAURANT',ref:auth.account_id}));
 }
 const memberPath=sub.match(/^\/members\/(vcm_[A-Za-z0-9_-]{8,80})(\/delete)?$/);
 if(memberPath){
  if(!memberPath[2]){
   if(m!=='GET')return h.fail(405,'METHOD_NOT_ALLOWED');
   const {member,entries,state}=await loadMember(db,h,rid,memberPath[1]);
   return h.json({history:operatorHistory(entries,false),summary:memberSummary(member,state,entries,nowIso,ctx.timezone)});
  }
  if(m!=='POST')return h.fail(405,'METHOD_NOT_ALLOWED');
  const body=await h.readBody(req);
  const reason=normalizeReason(body.reason);
  if(!reason||body.confirm!==true)return h.fail(422,'CLUB_REASON_REQUIRED','Confirme a exclusão e escreva o motivo.');
  const operationId=normalizeOperationId(body.operationId)??h.randomId('del_').replace(/[^A-Za-z0-9_-]/g,'');
  const {member,state}=await loadMember(db,h,rid,memberPath[1]);
  // LGPD: apaga nome e WhatsApp; o livro fica só com o identificador interno, sem dados pessoais.
  const anonymize={sql:"status='DELETED',name_cipher='',phone_cipher='',phone_lookup_digest='deleted:'||id,redeem_code_digest=NULL,redeem_code_reward_id=NULL,redeem_code_expires_at=NULL",args:[]};
  if(state.balance>0){
   await commit(db,h,{rid,member,state,nowIso,operationId,op:{kind:'REMOVE',points:state.balance},fields:{reason},
    actor:{type:'RESTAURANT',ref:auth.account_id,name:null},guard:restaurantGuard(auth,nowIso),memberSet:anonymize});
  }else{
   const guard=restaurantGuard(auth,nowIso);
   const r=await db.prepare(`UPDATE vertice_club_members SET ${anonymize.sql} WHERE restaurant_id=? AND id=? AND seq=? AND balance=0 AND status='ACTIVE' AND (${guard.sql})`)
    .bind(rid,member.id,member.seq,...guard.args).run();
   if(!changed(r))return h.fail(409,'CLUB_CONFLICT','O cadastro mudou agora há pouco. Atualize a lista.');
  }
  await db.prepare(`INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at) VALUES(?,?,'RESTAURANT',?,'VERTICE_CLUB_MEMBER_DELETED','CLUB_MEMBER',?,?)`)
   .bind(h.randomId('aud_'),rid,auth.account_id,member.id,nowIso).run();
  return h.json({deleted:true});
 }
 return h.fail(404,'ROUTE_NOT_FOUND');
}

/** Cron de hora em hora: baixa pontos vencidos (continua mesmo com o Clube pausado, como decidido). */
export async function expireClubPoints(db:Database,nowIso=new Date().toISOString(),limit=100):Promise<number>{
 const due=(await db.prepare(`SELECT restaurant_id,id FROM vertice_club_members WHERE status='ACTIVE' AND next_expiry_at IS NOT NULL AND next_expiry_at<=? ORDER BY next_expiry_at LIMIT ?`)
  .bind(nowIso,limit).all<Row>()).results;
 let done=0;
 for(const row of due){
  try{
   const member=await db.prepare('SELECT * FROM vertice_club_members WHERE restaurant_id=? AND id=?').bind(row.restaurant_id,row.id).first<Row>();
   if(!member||member.status!=='ACTIVE')continue;
   const rows=(await db.prepare(`SELECT id,seq,kind,points,delta,occurred_at,expires_at,reversal_of FROM vertice_club_ledger WHERE restaurant_id=? AND member_id=? ORDER BY seq`)
    .bind(row.restaurant_id,row.id).all<Row>()).results;
   const state=replayLedger(rows.map(r=>({id:r.id,seq:Number(r.seq),kind:r.kind,points:Number(r.points),delta:Number(r.delta),occurredAt:r.occurred_at,expiresAt:r.expires_at,reversalOf:r.reversal_of})));
   if(state.seq!==Number(member.seq))continue;
   const plan=planOperation(state,nowIso,{kind:'EARN',points:1,expiresAt:'9999-12-31T00:00:00.000Z'});
   const expire=plan.entries.find(e=>e.kind==='EXPIRE');
   if(!expire){
    await db.prepare('UPDATE vertice_club_members SET next_expiry_at=? WHERE restaurant_id=? AND id=? AND seq=?').bind(nextExpiry(state,nowIso),row.restaurant_id,row.id,member.seq).run();
    continue;
   }
   const id='vcl_'+crypto.randomUUID();
   const after={...state,balance:expire.balanceAfter,seq:expire.seq,lots:state.lots.filter(l=>l.expiresAt>nowIso)};
   await db.batch([
    db.prepare(`INSERT INTO vertice_club_ledger(id,restaurant_id,member_id,seq,kind,points,delta,balance_after,actor_type,operation_id,occurred_at)
     SELECT ?,?,?,?,'EXPIRE',?,?,?,'SYSTEM',?,? WHERE EXISTS(SELECT 1 FROM vertice_club_members WHERE restaurant_id=? AND id=? AND seq=? AND status='ACTIVE')`)
     .bind(id,row.restaurant_id,row.id,expire.seq,expire.points,expire.delta,expire.balanceAfter,'cron-exp-'+row.id+'-'+expire.seq,nowIso,row.restaurant_id,row.id,member.seq),
    db.prepare(`UPDATE vertice_club_members SET balance=?,seq=?,next_expiry_at=? WHERE restaurant_id=? AND id=? AND seq=?
     AND EXISTS(SELECT 1 FROM vertice_club_ledger WHERE id=?)`).bind(after.balance,after.seq,nextExpiry(after),row.restaurant_id,row.id,member.seq,id)
   ]);
   done++;
  }catch{/* conflito com uma operação ao vivo: a próxima execução tenta de novo */}
 }
 return done;
}
