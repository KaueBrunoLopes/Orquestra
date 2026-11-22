import type {Database} from './platform';

/**
 * Limite técnico conservador para cadastros inativos, ainda sujeito a aceite
 * jurídico da finalidade/retencao antes de qualquer coleta real.
 * Não afeta histórico de chamados, NFC nem sessões operacionais.
 */
export const CUSTOMER_RETENTION_DAYS=365;
export const CUSTOMER_RETENTION_BATCH=100;

export function customerRetentionCutoff(at=new Date()):string{
 if(!Number.isFinite(at.getTime()))throw new Error('INVALID_CUSTOMER_RETENTION_DATE');
 return new Date(at.getTime()-CUSTOMER_RETENTION_DAYS*86_400_000).toISOString();
}

/** D1: lote transacional, primeiro solta vínculos, depois apaga cadastro e visitas em CASCADE.
 * A seleção é idêntica e ordenada para ambas as operações, sem outra escrita no meio.
 */
export async function cleanupInactiveCustomers(db:Database,at=new Date()):Promise<void>{
 const cutoff=customerRetentionCutoff(at);
 const pick=`SELECT restaurant_id,id FROM restaurant_customers
   WHERE last_seen_at<? ORDER BY last_seen_at,id LIMIT ${CUSTOMER_RETENTION_BATCH}`;
 await db.batch([
  db.prepare(`UPDATE customer_identifications SET status='SKIPPED',customer_id=NULL
    WHERE (restaurant_id,customer_id) IN (${pick})`).bind(cutoff),
  db.prepare(`DELETE FROM restaurant_customers
    WHERE (restaurant_id,id) IN (${pick})`).bind(cutoff)
 ]);
}
