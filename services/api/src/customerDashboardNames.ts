/** 3.9-F: nomes no painel operacional, nunca no NFC, WebSocket ou outbox.
 * Usa vínculos da ocupação ATIVA. A identidade de cada participante é individual:
 * chamados de mesa são deduplicados, portanto podem ter mais de um solicitante.
 */
import type {Database} from './platform';
import {unprotectCustomerName} from './customerIdentity';

type IdentifiedRow={
 table_session_id:string;
 client_session_id:string;
 customer_id:string;
 name_cipher:string;
};
type ParticipantRow={request_id:string;client_session_id:string};
export type DashboardCustomerNames={
 byVisit:Map<string,string[]>;
 byRequest:Map<string,string[]>;
};
export const emptyDashboardCustomerNames=():DashboardCustomerNames=>({
 byVisit:new Map(),byRequest:new Map()
});

/** Não contém número de telefone nem expõe vínculo em endpoint público. */
export async function loadDashboardCustomerNames(
 db:Database,restaurantId:string,secret:string|undefined,featureEnabled:boolean
):Promise<DashboardCustomerNames>{
 const result=emptyDashboardCustomerNames();
 if(!featureEnabled||!secret)return result;
 // Dados cifrados apenas da visita aberta, tenant autenticado, tag e sessão válidas.
 const identities=(await db.prepare(`SELECT ci.table_session_id,ci.client_session_id,ci.customer_id,c.name_cipher
   FROM customer_identifications ci
   JOIN restaurant_customer_settings cfg ON cfg.restaurant_id=ci.restaurant_id AND cfg.enabled=1
   JOIN client_sessions cs ON cs.restaurant_id=ci.restaurant_id AND cs.id=ci.client_session_id
    AND cs.table_session_id=ci.table_session_id AND cs.revoked_at IS NULL
   JOIN table_sessions ts ON ts.restaurant_id=ci.restaurant_id AND ts.id=ci.table_session_id AND ts.closed_at IS NULL
   JOIN restaurant_customers c ON c.restaurant_id=ci.restaurant_id AND c.id=ci.customer_id
   WHERE ci.restaurant_id=? AND ci.status='IDENTIFIED'
   ORDER BY ci.created_at,ci.client_session_id LIMIT 500`).bind(restaurantId).all<IdentifiedRow>()).results;
 const bySession=new Map<string,{id:string;name:string}>();
 const byVisitIds=new Map<string,Set<string>>();
 for(const identity of identities){
  try{
   const name=await unprotectCustomerName(secret,restaurantId,identity.name_cipher);
   if(name.length<2||name.length>70)continue;
   bySession.set(identity.client_session_id,{id:identity.customer_id,name});
   const seen=byVisitIds.get(identity.table_session_id)??new Set<string>();
   if(!seen.has(identity.customer_id)){
    seen.add(identity.customer_id);
    const names=result.byVisit.get(identity.table_session_id)??[];
    names.push(name);
    result.byVisit.set(identity.table_session_id,names);
    byVisitIds.set(identity.table_session_id,seen);
   }
  }catch{
   // Uma chave inválida ou dado danificado NÃO derruba o painel nem revela PII.
   // O restante dos chamados segue disponível anonimamente.
  }
 }
 if(!bySession.size)return result;

 // Participantes são a fonte de atribuição; não atribuir a chamada à primeira
 // pessoa da mesa quando outro celular enviou o pedido.
 const participants=(await db.prepare(`SELECT rp.request_id,rp.client_session_id
   FROM request_participants rp
   JOIN service_requests r ON r.restaurant_id=rp.restaurant_id AND r.id=rp.request_id AND r.status='PENDING'
   JOIN client_sessions cs ON cs.restaurant_id=rp.restaurant_id AND cs.id=rp.client_session_id
    AND cs.table_session_id=r.table_session_id
   JOIN table_sessions ts ON ts.restaurant_id=r.restaurant_id AND ts.id=r.table_session_id AND ts.closed_at IS NULL
   WHERE rp.restaurant_id=?
   UNION ALL
   SELECT qp.request_id,qp.client_session_id
   FROM quick_request_participants qp
   JOIN quick_requests q ON q.restaurant_id=qp.restaurant_id AND q.id=qp.request_id AND q.status='PENDING'
   JOIN client_sessions cs ON cs.restaurant_id=qp.restaurant_id AND cs.id=qp.client_session_id
    AND cs.table_session_id=q.table_session_id
   JOIN table_sessions ts ON ts.restaurant_id=q.restaurant_id AND ts.id=q.table_session_id AND ts.closed_at IS NULL
   WHERE qp.restaurant_id=?
   ORDER BY request_id,client_session_id LIMIT 1500`).bind(restaurantId,restaurantId).all<ParticipantRow>()).results;
 const seenByRequest=new Map<string,Set<string>>();
 for(const participant of participants){
  const identity=bySession.get(participant.client_session_id);
  if(!identity)continue;
  const seen=seenByRequest.get(participant.request_id)??new Set<string>();
  if(seen.has(identity.id))continue;
  seen.add(identity.id);seenByRequest.set(participant.request_id,seen);
  const names=result.byRequest.get(participant.request_id)??[];
  names.push(identity.name);
  result.byRequest.set(participant.request_id,names);
 }
 return result;
}

/** Rotulagem curta: preserva 2 nomes, sem confundir com todos os ocupantes. */
export function operationalNameLabel(names:readonly string[]):string{
 if(!names.length)return '';
 if(names.length===1)return names[0];
 if(names.length===2)return names.join(' e ');
 return names.slice(0,2).join(', ')+` e +${names.length-2}`;
}
