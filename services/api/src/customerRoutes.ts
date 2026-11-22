import type {Database,Env} from './platform';
import {customerCollectionReady,customerKeyAvailable,normalizeCustomerIdentity,occupancyLookup,protectIdentity,unprotectIdentity} from './customerIdentity';

type Row=Record<string,any>;
type Deps={
 clientAuth:(request:Request,db:Database,tag?:string)=>Promise<Row>;
 restaurantAuth:(request:Request,db:Database)=>Promise<Row>;
 readBody:(request:Request)=>Promise<Record<string,unknown>>;
 one:(db:Database,query:string,...args:unknown[])=>Promise<Row|null>;
 all:(db:Database,query:string,...args:unknown[])=>Promise<Row[]>;
 exec:(db:Database,query:string,...args:unknown[])=>Promise<{meta?:{changes?:number}}>;
 throttlePublic:(env:Env,db:Database,scope:'tag-open'|'client-requests',identifier:string,limit:number,windowMs:number)=>Promise<void>;
 throttle:(db:Database,scope:string,identifier:string,limit:number,windowMs:number)=>Promise<void>;
 fail:(status:number,code:string,message?:string)=>never;
 json:(data:unknown,status?:number)=>Response;
 now:()=>string;
 changes:(result:{meta?:{changes?:number}})=>number;
 randomId:(prefix?:string)=>string;
 /** Avisa operadores para buscar nomes autenticados, sem dados pessoais em WS. */
 notifyDashboardRefresh?:(restaurantId:string)=>void;
};
const tagPath=/^\/api\/v1\/public\/tags\/([A-Za-z0-9_-]{20,100})\/identification$/;

/** Rotas 3.9: não usam outbox, não alteram sessões/NFC e não enviam PII à API pública. */
export async function handleCustomerRoute(req:Request,url:URL,env:Env,d:Deps):Promise<Response|null>{
 const db=env.DB,p=url.pathname,m=req.method;
 const matched=p.match(tagPath);
 if(matched&&(m==='GET'||m==='POST')){
  const client=await d.clientAuth(req,db,matched[1]);
  const config=await d.one(db,'SELECT enabled FROM restaurant_customer_settings WHERE restaurant_id=?',client.restaurant_id);
  const enabled=Number(config?.enabled)===1&&customerCollectionReady(env);
  const previous=await d.one(db,'SELECT status FROM customer_identifications WHERE restaurant_id=? AND client_session_id=?',client.restaurant_id,client.id);
  if(m==='GET')return d.json({enabled,completed:!!previous,identified:previous?.status==='IDENTIFIED'});
  if(!enabled)d.fail(409,'CUSTOMER_IDENTIFICATION_UNAVAILABLE');
  await d.throttlePublic(env,db,'client-requests',client.id,12,60_000);
  const body=await d.readBody(req);
  if(body.action!=='SKIP'&&body.action!=='IDENTIFY')d.fail(422,'CUSTOMER_IDENTIFICATION_INVALID');
  if(previous)return d.json({completed:true,identified:previous.status==='IDENTIFIED'});
  const at=d.now();

  // A condição de sessão ativa é reavaliada NO INSERT: conta concluída/bloqueio
  // não podem deixar uma identificação nova depois do clientAuth inicial.
  const active=String.raw`FROM client_sessions cs
    JOIN table_sessions ts ON ts.id=cs.table_session_id AND ts.restaurant_id=cs.restaurant_id
    JOIN tables t ON t.id=ts.table_id AND t.restaurant_id=cs.restaurant_id
    JOIN restaurants r ON r.id=cs.restaurant_id
    JOIN nfc_tags n ON n.id=cs.nfc_tag_id AND n.restaurant_id=cs.restaurant_id AND n.table_id=t.id
    JOIN restaurant_customer_settings cfg ON cfg.restaurant_id=cs.restaurant_id AND cfg.enabled=1
    WHERE cs.id=? AND cs.restaurant_id=? AND cs.revoked_at IS NULL AND ts.closed_at IS NULL
      AND t.status='ACTIVE' AND r.status='ACTIVE' AND cs.access_epoch=t.access_epoch
      AND n.status='ACTIVE' AND n.retired_at IS NULL AND n.access_epoch=cs.tag_access_epoch`;
  if(body.action==='SKIP'){
   const outcome=await d.exec(db,
    'INSERT OR IGNORE INTO customer_identifications(restaurant_id,client_session_id,table_session_id,status,created_at) '+
    'SELECT cs.restaurant_id,cs.id,cs.table_session_id,\'SKIPPED\',? '+active,
    at,client.id,client.restaurant_id);
   const status=await d.one(db,'SELECT status FROM customer_identifications WHERE restaurant_id=? AND client_session_id=?',client.restaurant_id,client.id);
   if(!status)d.fail(409,'CUSTOMER_VISIT_EXPIRED');
   return d.json({completed:true,identified:status.status==='IDENTIFIED'});
  }
  const normalized=normalizeCustomerIdentity(body);
  if(!normalized)d.fail(422,'INVALID_CUSTOMER_IDENTITY');
  const key=env.CUSTOMER_DATA_KEY!;
  const protectedIdentity=await protectIdentity(key,client.restaurant_id,normalized);
  const occupancyDigest=await occupancyLookup(key,client.restaurant_id,client.table_session_id);
  const customerId=d.randomId('cust_'),visitId=d.randomId('cvis_');
  const results=await db.batch([
   db.prepare('INSERT OR IGNORE INTO restaurant_customers(id,restaurant_id,name_cipher,phone_cipher,phone_lookup_digest,first_seen_at,last_seen_at) '+
    'SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 '+active+
    ' AND NOT EXISTS(SELECT 1 FROM customer_identifications ci WHERE ci.restaurant_id=cs.restaurant_id AND ci.client_session_id=cs.id))')
    .bind(customerId,client.restaurant_id,protectedIdentity.nameCipher,protectedIdentity.phoneCipher,protectedIdentity.phoneLookupDigest,at,at,client.id,client.restaurant_id),
   db.prepare('INSERT OR IGNORE INTO customer_identifications(restaurant_id,client_session_id,table_session_id,customer_id,status,created_at) '+
    'SELECT cs.restaurant_id,cs.id,cs.table_session_id,c.id,\'IDENTIFIED\',? FROM restaurant_customers c JOIN client_sessions cs ON cs.restaurant_id=c.restaurant_id '+
    'JOIN table_sessions ts ON ts.id=cs.table_session_id AND ts.restaurant_id=cs.restaurant_id '+
    'JOIN tables t ON t.id=ts.table_id AND t.restaurant_id=cs.restaurant_id '+
    'JOIN restaurants r ON r.id=cs.restaurant_id '+
    'JOIN nfc_tags n ON n.id=cs.nfc_tag_id AND n.restaurant_id=cs.restaurant_id AND n.table_id=t.id '+
    'JOIN restaurant_customer_settings cfg ON cfg.restaurant_id=cs.restaurant_id AND cfg.enabled=1 '+
    'WHERE c.phone_lookup_digest=? AND cs.id=? AND cs.restaurant_id=? AND cs.revoked_at IS NULL AND ts.closed_at IS NULL '+
    'AND t.status=\'ACTIVE\' AND r.status=\'ACTIVE\' AND cs.access_epoch=t.access_epoch '+
    'AND n.status=\'ACTIVE\' AND n.retired_at IS NULL AND n.access_epoch=cs.tag_access_epoch')
    .bind(at,protectedIdentity.phoneLookupDigest,client.id,client.restaurant_id),
   db.prepare('INSERT OR IGNORE INTO customer_visits(id,restaurant_id,customer_id,occupancy_digest,created_at) '+
    'SELECT ?,ci.restaurant_id,ci.customer_id,?,? FROM customer_identifications ci '+
    "WHERE ci.restaurant_id=? AND ci.client_session_id=? AND ci.status='IDENTIFIED'")
    .bind(visitId,occupancyDigest,at,client.restaurant_id,client.id),
   db.prepare('UPDATE restaurant_customers SET visit_count=visit_count+1,last_seen_at=? '+
    'WHERE restaurant_id=? AND id=(SELECT customer_id FROM customer_visits WHERE id=? AND restaurant_id=?)')
    .bind(at,client.restaurant_id,visitId,client.restaurant_id)
  ]);
  const status=await d.one(db,'SELECT status FROM customer_identifications WHERE restaurant_id=? AND client_session_id=?',client.restaurant_id,client.id);
  if(!status)d.fail(409,'CUSTOMER_VISIT_EXPIRED');
  // Um cliente pode se identificar após já haver chamado pendente.
  // Evento opaco faz o painel buscar o estado autenticado atualizado.
  if(d.changes(results[1])&&status.status==='IDENTIFIED')
   d.notifyDashboardRefresh?.(client.restaurant_id);
  return d.json({completed:true,identified:status.status==='IDENTIFIED'},d.changes(results[1])?201:200);
 }

 if(m==='GET'&&p==='/api/v1/restaurant/customer-identification'){
  const auth=await d.restaurantAuth(req,db);
  const current=await d.one(db,'SELECT enabled,version FROM restaurant_customer_settings WHERE restaurant_id=?',auth.restaurant_id);
  return d.json({enabled:!!current?.enabled,version:Number(current?.version??0),configured:customerCollectionReady(env),keyConfigured:customerKeyAvailable(env.CUSTOMER_DATA_KEY),privacyApproved:env.CUSTOMER_IDENTITY_LEGAL_APPROVED==='true'});
 }
 if(m==='PUT'&&p==='/api/v1/restaurant/customer-identification'){
  const auth=await d.restaurantAuth(req,db),body=await d.readBody(req);
  if(typeof body.enabled!=='boolean'||typeof body.version!=='number'||!Number.isSafeInteger(body.version)||body.version<0)
   d.fail(422,'INVALID_CUSTOMER_SETTING');
  if(body.enabled&&!customerKeyAvailable(env.CUSTOMER_DATA_KEY))d.fail(503,'CUSTOMER_DATA_KEY_UNAVAILABLE');
  if(body.enabled&&env.CUSTOMER_IDENTITY_LEGAL_APPROVED!=='true')d.fail(403,'CUSTOMER_PRIVACY_APPROVAL_REQUIRED');
  await d.throttle(db,'customer-settings',auth.id,15,60_000);
  const before=await d.one(db,'SELECT version FROM restaurant_customer_settings WHERE restaurant_id=?',auth.restaurant_id);
  if(Number(before?.version??0)!==body.version)d.fail(409,'CUSTOMER_SETTINGS_CONFLICT');
  const at=d.now();
  const result=await d.exec(db,
   'INSERT INTO restaurant_customer_settings(restaurant_id,enabled,version,updated_at) VALUES(?,?,1,?) '+
   'ON CONFLICT(restaurant_id) DO UPDATE SET enabled=excluded.enabled,version=restaurant_customer_settings.version+1,updated_at=excluded.updated_at '+
   'WHERE restaurant_customer_settings.version=?',
   auth.restaurant_id,body.enabled?1:0,at,body.version);
  if(d.changes(result)!==1)d.fail(409,'CUSTOMER_SETTINGS_CONFLICT');
  const updated=await d.one(db,'SELECT version FROM restaurant_customer_settings WHERE restaurant_id=?',auth.restaurant_id);
  await d.exec(db,'INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at,metadata) VALUES(?,?,?,?,?,?,?,?,?)',
   d.randomId('aud_'),auth.restaurant_id,'RESTAURANT',auth.id,'CUSTOMER_IDENTIFICATION_SETTINGS','RESTAURANT',auth.restaurant_id,at,
   JSON.stringify({enabled:body.enabled,version:updated?.version}));
  d.notifyDashboardRefresh?.(auth.restaurant_id);
  return d.json({saved:true,enabled:body.enabled,version:Number(updated?.version),configured:customerCollectionReady(env),keyConfigured:customerKeyAvailable(env.CUSTOMER_DATA_KEY),privacyApproved:env.CUSTOMER_IDENTITY_LEGAL_APPROVED==='true'});
 }
 if(m==='GET'&&p==='/api/v1/restaurant/customers'){
  const auth=await d.restaurantAuth(req,db);
  if(!customerKeyAvailable(env.CUSTOMER_DATA_KEY))d.fail(503,'CUSTOMER_DATA_KEY_UNAVAILABLE');
  const page=Number(url.searchParams.get('page')??'0');
  if(!Number.isSafeInteger(page)||page<0||page>200)d.fail(422,'CUSTOMER_PAGE_INVALID');
  const rows=await d.all(db,'SELECT id,name_cipher,phone_cipher,first_seen_at,last_seen_at,visit_count FROM restaurant_customers WHERE restaurant_id=? ORDER BY last_seen_at DESC,id DESC LIMIT 21 OFFSET ?',auth.restaurant_id,page*20);
  const customers=await Promise.all(rows.slice(0,20).map(async row=>({
   id:row.id,...await unprotectIdentity(env.CUSTOMER_DATA_KEY!,auth.restaurant_id,{name_cipher:row.name_cipher,phone_cipher:row.phone_cipher}),
   firstSeenAt:row.first_seen_at,lastSeenAt:row.last_seen_at,visitCount:row.visit_count
  })));
  return d.json({customers,page,hasMore:rows.length>20});
 }
 // Correção e eliminação: somente operador autenticado do PRÓPRIO restaurante.
 // Uma sessão do cliente NFC nunca pode usar essas rotas.
 const customerMatch=p.match(/^\/api\/v1\/restaurant\/customers\/(cust_[a-f0-9-]+)$/);
 if(customerMatch&&(m==='PATCH'||m==='DELETE')){
  const auth=await d.restaurantAuth(req,db);
  if(!customerKeyAvailable(env.CUSTOMER_DATA_KEY))d.fail(503,'CUSTOMER_DATA_KEY_UNAVAILABLE');
  await d.throttle(db,'customer-record-write',auth.id,12,60_000);
  const body=await d.readBody(req);
  const id=customerMatch[1];
  const row=await d.one(db,'SELECT id,name_cipher,phone_cipher,phone_lookup_digest FROM restaurant_customers WHERE restaurant_id=? AND id=?',auth.restaurant_id,id);
  if(!row)d.fail(404,'CUSTOMER_NOT_FOUND');
  const current=await unprotectIdentity(env.CUSTOMER_DATA_KEY!,auth.restaurant_id,{name_cipher:row.name_cipher,phone_cipher:row.phone_cipher});
  if(m==='DELETE'){
   if(body.intent!=='DELETE_CUSTOMER'||body.confirmName!==current.name)d.fail(422,'CUSTOMER_DELETE_CONFIRMATION');
   // A sessão operacional continua válida para WAITER/BILL/QUICK. Vínculo pessoal
   // vira SKIPPED antes de excluir o cliente; suas visitas agregadas caem por CASCADE.
   const at=d.now();
   const result=await db.batch([
    db.prepare("UPDATE customer_identifications SET status='SKIPPED',customer_id=NULL WHERE restaurant_id=? AND customer_id=?").bind(auth.restaurant_id,id),
    db.prepare('DELETE FROM restaurant_customers WHERE restaurant_id=? AND id=? AND name_cipher=? AND phone_cipher=?')
     .bind(auth.restaurant_id,id,row.name_cipher,row.phone_cipher),
    db.prepare(`INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at)
     SELECT ?,?,?,?,?,?,?,? WHERE changes()>0`)
     .bind(d.randomId('aud_'),auth.restaurant_id,'RESTAURANT',auth.id,'CUSTOMER_DELETED','CUSTOMER',id,at)
   ]);
   if(d.changes(result[1])!==1)d.fail(409,'CUSTOMER_UPDATE_CONFLICT');
   d.notifyDashboardRefresh?.(auth.restaurant_id);
   return d.json({deleted:true});
  }
  if(body.intent!=='CORRECT_CUSTOMER')d.fail(422,'CUSTOMER_CORRECTION_INVALID');
  const normalized=normalizeCustomerIdentity(body);
  if(!normalized)d.fail(422,'INVALID_CUSTOMER_IDENTITY');
  if(normalized.name===current.name&&normalized.phone===current.phone)return d.json({saved:true,unchanged:true});
  const encrypted=await protectIdentity(env.CUSTOMER_DATA_KEY!,auth.restaurant_id,normalized);
  const at=d.now();
  const result=await db.batch([
   db.prepare(`UPDATE OR IGNORE restaurant_customers SET name_cipher=?,phone_cipher=?,phone_lookup_digest=?
    WHERE restaurant_id=? AND id=? AND name_cipher=? AND phone_cipher=?`)
    .bind(encrypted.nameCipher,encrypted.phoneCipher,encrypted.phoneLookupDigest,
     auth.restaurant_id,id,row.name_cipher,row.phone_cipher),
   db.prepare(`INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at)
    SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM restaurant_customers
     WHERE restaurant_id=? AND id=? AND name_cipher=? AND phone_cipher=?)`)
    .bind(d.randomId('aud_'),auth.restaurant_id,'RESTAURANT',auth.id,'CUSTOMER_CORRECTED','CUSTOMER',id,at,
     auth.restaurant_id,id,encrypted.nameCipher,encrypted.phoneCipher)
  ]);
  if(d.changes(result[0])!==1)d.fail(409,'CUSTOMER_UPDATE_CONFLICT');
  d.notifyDashboardRefresh?.(auth.restaurant_id);
  return d.json({saved:true});
 }

 return null;
}
