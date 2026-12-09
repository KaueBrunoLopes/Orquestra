import type {Database,Prepared,PdvArchiveBucket} from '../platform';
import {archivedReceipt} from '../domain/verticePdvArchive';
import {closedShiftDetail} from '../domain/verticePdvShiftArchive';
import {verticeStaffAuth,staffMay,type StaffHelpers} from '../verticeStaffRoutes';
import {basicSettlementQueue,settleBasicOccupancy} from '../domain/verticeBasicSettlement';
import {readBillDocument} from '../domain/verticeBillDocument';
import {cashHistory,dailyCashSummary} from '../domain/verticeCashHistory';
import {cashShiftState,configureCashShifts,cashShiftCommand} from '../domain/verticeCashShift';
import {billAdjustmentState,setBillAdjustment} from '../domain/verticeBillAdjustment';
import {pdvPreferences,setPdvPreferences} from '../domain/verticePdvPreferences';
import {counterState,configureCounter,openCounter} from '../domain/verticeCounter';
import {orderContext,submitOrderRound} from '../domain/verticeOrderRepository';
import {equalCsrfToken,sessionCsrfToken} from '../auth/requestSecurity';
import {STAFF_SESSION_COOKIE} from '../verticeStaffRoutes';
import {financeQueue,cashIndicators,recentCashChecks,billSnapshot,financialEntry,closeFinancialCheck,FINANCIAL_KINDS,permissionFor} from '../domain/verticeFinance';
type Helpers=StaffHelpers&{archive?:PdvArchiveBucket;newEvent:(db:Database,rid:string,type:string,payload:unknown,at:string,predicate?:string,params?:unknown[])=>Prepared[];notify:(rid:string)=>void};
export async function handleVerticeFinanceRoute(req:Request,url:URL,db:Database,h:Helpers):Promise<Response|null>{
 const base='/api/v1/vertice/finance/';if(!url.pathname.startsWith(base))return null;
 const route=url.pathname.slice(base.length),p=await verticeStaffAuth(req,db,h),rid=p.restaurantId;
 const flags=await h.one(db,'SELECT billing_enabled,orders_enabled FROM vertice_restaurant_modules WHERE restaurant_id=?',rid);
 const counter=route.match(/^counter\/(tbl_counter_[a-f0-9-]{16,64})\/(context|rounds)$/);
 if(route==='counter'||route==='counter/open'||route==='counter/configure'||counter){
  if(!flags||flags.orders_enabled!==1||flags.billing_enabled!==1)h.fail(404,'FINANCE_UNAVAILABLE');
  if(!staffMay(p,'VIEW_BILL')||!staffMay(p,'REGISTER_PAYMENT'))h.fail(403,'FINANCE_FORBIDDEN');
  if(route==='counter'&&req.method==='GET')return h.json(await counterState(db,rid,h.now()));
  if(counter){
   const current=await orderContext(db,rid,counter[1],true);
   if(!current||current.check_closed_at)return h.fail(409,'OCCUPANCY_CLOSED');
   const token=h.cookies(req)[STAFF_SESSION_COOKIE];
   const occupancyRef=await h.digest('pdv-counter:v1:'+JSON.stringify([token,rid,counter[1],current.table_session_id]));
   if(counter[2]==='context'&&req.method==='GET')return h.json({expectedVersion:current.check_revision,occupancyRef,csrfToken:await sessionCsrfToken('staff-session',token,h.digest)});
   if(counter[2]!=='rounds'||req.method!=='POST')return h.fail(405,'METHOD_NOT_ALLOWED');
   await h.throttle(db,'pdv-counter-order',rid+':'+p.staffId,60,60000);
   const raw=await h.readBody(req);
   if(!raw||typeof raw!=='object'||!equalCsrfToken(typeof raw.occupancyRef==='string'?raw.occupancyRef:null,occupancyRef))return h.fail(409,'OCCUPANCY_CHANGED');
   const result=await submitOrderRound(db,{origin:'WAITER',restaurantId:rid,staffId:p.staffId,sessionId:p.sessionId,deviceId:p.deviceId,counterPrincipal:p},counter[1],current.table_session_id,raw,h.now(),h.newEvent);
   if(!result.ok)return h.fail(['ROUND_INVALID','SEAT_INVALID','OPTION_SELECTION_INVALID'].includes(result.error)?422:409,result.error);
   if(!result.reused)h.notify(rid);return h.json(result,result.reused?200:201);
  }
  if(req.method!=='POST'||route==='counter')return h.fail(405,'METHOD_NOT_ALLOWED');
  if(route==='counter/configure'&&!staffMay(p,'CONFIGURE_OPERATION'))return h.fail(403,'FINANCE_FORBIDDEN');
  const result=route==='counter/configure'?await configureCounter(db,p,await h.readBody(req),h.now()):await openCounter(db,p,await h.readBody(req),h.now(),h.newEvent);
  if(!result.ok)return h.fail(result.error==='CASH_INVALID'?422:409,result.error);
  if(!result.reused)h.notify(rid);return h.json(result);
 }
 const documentRoute=route.match(/^documents\/(prebill|receipt)\/(vck_[a-f0-9-]{16,64})$/);
 if(documentRoute){
  if(req.method!=='GET')h.fail(405,'METHOD_NOT_ALLOWED');
  if(!flags||flags.orders_enabled!==1)h.fail(404,'FINANCE_UNAVAILABLE');
  const basic=flags.billing_enabled!==1;
  if(!staffMay(p,'VIEW_BILL')||(basic&&!staffMay(p,'REGISTER_PAYMENT')))h.fail(403,'FINANCE_FORBIDDEN');
  const archived=documentRoute[1]==='receipt'&&h.archive?await archivedReceipt(db,h.archive,rid,documentRoute[2],h.now()):null;
  const result=archived??await readBillDocument(db,rid,documentRoute[2],documentRoute[1] as 'prebill'|'receipt',h.now(),basic);
  if(!result.ok)return h.fail(result.error==='NOT_FOUND'?404:409,result.error);
  return h.json(result.document);
 }
 if(route==='history'||route==='daily-summary'){
  if(req.method!=='GET')h.fail(405,'METHOD_NOT_ALLOWED');
  if(!flags||flags.orders_enabled!==1)h.fail(404,'FINANCE_UNAVAILABLE');
  if(!staffMay(p,'VIEW_BILL')||!staffMay(p,'REGISTER_PAYMENT'))h.fail(403,'FINANCE_FORBIDDEN');
  const result=route==='history'?await cashHistory(db,rid,url.searchParams,h.now()):await dailyCashSummary(db,rid,url.searchParams.get('day'),h.now());
  if(!result)return h.fail(422,'FINANCE_INVALID');
  return h.json(result);
 }
 const closedShift=route.match(/^shifts\/(vsh_[A-Za-z0-9_-]{1,100})\/detail$/);
 if(closedShift){
  if(req.method!=='GET')return h.fail(405,'METHOD_NOT_ALLOWED');
  if(!flags||flags.orders_enabled!==1)return h.fail(404,'FINANCE_UNAVAILABLE');
  if(!staffMay(p,'VIEW_BILL')||!staffMay(p,'REGISTER_PAYMENT'))return h.fail(403,'FINANCE_FORBIDDEN');
  const detail=await closedShiftDetail(db,h.archive,rid,closedShift[1],p.staffId,staffMay(p,'CONFIGURE_OPERATION'));
  if(!detail)return h.fail(404,'NOT_FOUND');return h.json(detail);
 }
 if(route==='shifts'||route==='shifts/configure'||route==='shifts/open'||route==='shifts/movement'||route==='shifts/close'){
  if(!flags||flags.orders_enabled!==1)h.fail(404,'FINANCE_UNAVAILABLE');
  if(!staffMay(p,'VIEW_BILL')||!staffMay(p,'REGISTER_PAYMENT'))h.fail(403,'FINANCE_FORBIDDEN');
  if(route==='shifts'&&req.method==='GET')return h.json(await cashShiftState(db,p));
  if(route==='shifts'||req.method!=='POST')return h.fail(405,'METHOD_NOT_ALLOWED');
  const raw=await h.readBody(req);
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return h.fail(422,'CASH_INVALID');
  if(route==='shifts/configure'&&!staffMay(p,'CONFIGURE_OPERATION'))return h.fail(403,'FINANCE_FORBIDDEN');
  const result=route==='shifts/configure'?await configureCashShifts(db,p,raw,h.now()):await cashShiftCommand(db,p,route.slice(7) as 'open'|'movement'|'close',raw,h.now());
  if(!result.ok)return h.fail(result.error==='CASH_INVALID'?422:409,result.error);
  return h.json(result);
 }
 if(route==='preferences'){
  if(!flags||flags.orders_enabled!==1)h.fail(404,'FINANCE_UNAVAILABLE');
  if(!staffMay(p,'VIEW_BILL')||!staffMay(p,'CONFIGURE_OPERATION'))h.fail(403,'FINANCE_FORBIDDEN');
  if(req.method==='GET')return h.json(await pdvPreferences(db,rid));
  if(req.method!=='POST')return h.fail(405,'METHOD_NOT_ALLOWED');
  const result=await setPdvPreferences(db,p,await h.readBody(req),h.now());
  if(!result.ok)return h.fail(result.error==='ADJUSTMENT_INVALID'?422:409,result.error);
  return h.json(await pdvPreferences(db,rid));
 }
 const adjustment=route.match(/^adjustments\/(vck_[a-f0-9-]{16,64})$/);
 if(adjustment){
  if(!flags||flags.orders_enabled!==1)h.fail(404,'FINANCE_UNAVAILABLE');
  if(!staffMay(p,'VIEW_BILL')||!staffMay(p,'APPLY_DISCOUNT')||flags.billing_enabled!==1&&!staffMay(p,'REGISTER_PAYMENT'))h.fail(403,'FINANCE_FORBIDDEN');
  if(req.method==='GET'){
   const result=await billAdjustmentState(db,rid,adjustment[1],staffMay(p,'APPLY_REFUND'));if(!result)return h.fail(404,'NOT_FOUND');if(result.tooLarge)return h.fail(409,'ADJUSTMENT_TOO_LARGE');return h.json(result);
  }
  if(req.method!=='POST')return h.fail(405,'METHOD_NOT_ALLOWED');
  const result=await setBillAdjustment(db,p,adjustment[1],await h.readBody(req),h.now(),h.newEvent);
  if(!result.ok)return h.fail(result.error==='ADJUSTMENT_INVALID'?422:409,result.error);
  if(!result.reused)h.notify(rid);return h.json(result);
 }
 if(route==='basic/adjust'){
  if(!flags||flags.orders_enabled!==1||flags.billing_enabled===1)h.fail(404,'FINANCE_UNAVAILABLE');
  if(req.method!=='POST')h.fail(405,'METHOD_NOT_ALLOWED');
  if(!staffMay(p,'VIEW_BILL')||!staffMay(p,permissionFor('CANCEL_ADJUSTMENT')))h.fail(403,'FINANCE_FORBIDDEN');
  const raw=await h.readBody(req);
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||typeof raw.checkId!=='string'||!/^vck_[A-Za-z0-9_-]{1,100}$/.test(raw.checkId)||!['CANCEL_ADJUSTMENT','PAYMENT_REVERSAL'].includes(raw.kind))h.fail(422,'FINANCE_INVALID');
  const {checkId,...entry}=raw;
  const result=await financialEntry(db,p,checkId,entry,h.now(),h.newEvent,true);
  if(!result.ok)h.fail(result.error==='FINANCE_INVALID'?422:result.error==='FINANCE_FORBIDDEN'?403:409,result.error);
  if(!result.reused)h.notify(rid);
  return h.json(result,result.reused?200:201);
 }
 if(route==='basic/queue'||route==='basic/settle'){
  if(!flags||flags.orders_enabled!==1)h.fail(404,'FINANCE_UNAVAILABLE');
  if(!staffMay(p,'VIEW_BILL')||!staffMay(p,'REGISTER_PAYMENT'))h.fail(403,'FINANCE_FORBIDDEN');
  if(route==='basic/queue'&&req.method==='GET')return h.json(await basicSettlementQueue(db,rid,flags.billing_enabled===1));
  if(route!=='basic/settle'||req.method!=='POST')h.fail(405,'METHOD_NOT_ALLOWED');
  const result=await settleBasicOccupancy(db,p,await h.readBody(req),h.now(),h.newEvent);
  if(!result.ok)h.fail(result.error==='FINANCE_INVALID'?422:409,result.error);
  if(!result.reused)h.notify(rid);
  return h.json(result,result.reused?200:201);
 }
 if(!flags||flags.billing_enabled!==1||flags.orders_enabled!==1)h.fail(404,'FINANCE_UNAVAILABLE');
 if(!staffMay(p,'VIEW_BILL'))h.fail(403,'FINANCE_FORBIDDEN');
 if(route==='indicators'&&req.method==='GET'){const days=Number(url.searchParams.get('days')??1);if(![1,7,30].includes(days))h.fail(422,'FINANCE_INVALID');return h.json(await cashIndicators(db,rid,days,h.now()));}
 if(route==='recent'&&req.method==='GET')return h.json(await recentCashChecks(db,rid,h.now()));
 if(route==='queue'&&req.method==='GET')return h.json({checks:await financeQueue(db,rid)});
 const match=route.match(/^checks\/(vck_[a-f0-9-]{16,64})(?:\/(entries|close))?$/);if(!match)h.fail(404,'NOT_FOUND');
 if(!match[2]&&req.method==='GET'){const result=await billSnapshot(db,rid,match[1]);if(!result)h.fail(404,'NOT_FOUND');return h.json(result);}
 if(req.method!=='POST'||!match[2])h.fail(405,'METHOD_NOT_ALLOWED');
 const raw=await h.readBody(req);
 if(match[2]==='entries'){
 if(!raw||!FINANCIAL_KINDS.includes(raw.kind))h.fail(422,'FINANCE_INVALID');
 if(!staffMay(p,permissionFor(raw.kind)))h.fail(403,'FINANCE_FORBIDDEN');
 }else if(!staffMay(p,'REGISTER_PAYMENT'))h.fail(403,'FINANCE_FORBIDDEN');
 const result=match[2]==='close'?await closeFinancialCheck(db,p,match[1],raw,h.now(),h.newEvent):await financialEntry(db,p,match[1],raw,h.now(),h.newEvent);
 if(!result.ok)h.fail(result.error==='FINANCE_INVALID'?422:result.error==='FINANCE_FORBIDDEN'?403:409,result.error);
 h.notify(rid);return h.json(result,result.reused?200:201);
}
