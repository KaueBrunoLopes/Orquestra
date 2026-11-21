/** Verificações estritamente limitadas ao que D1 pode medir nesta consulta.
 * NÃO comprova ausência de falhas na API, autorização entre tenants ou conformidade LGPD.
 * Read-only, sem expor dados de restaurantes, tags, clientes ou segredos.
 */
export const ADMIN_TENANT_LINKS_SQL=String.raw`SELECT
 EXISTS(SELECT 1 FROM tables t LEFT JOIN restaurants r ON r.id=t.restaurant_id
  WHERE r.id IS NULL LIMIT 1) AS orphan_tables,
 EXISTS(SELECT 1 FROM nfc_tags n LEFT JOIN tables t
  ON t.id=n.table_id AND t.restaurant_id=n.restaurant_id
  WHERE t.id IS NULL LIMIT 1) AS mismatched_tags,
 EXISTS(SELECT 1 FROM table_sessions s LEFT JOIN tables t
  ON t.id=s.table_id AND t.restaurant_id=s.restaurant_id
  WHERE t.id IS NULL LIMIT 1) AS mismatched_sessions,
 EXISTS(SELECT 1 FROM service_requests q LEFT JOIN table_sessions s
  ON s.id=q.table_session_id AND s.restaurant_id=q.restaurant_id
  WHERE s.id IS NULL LIMIT 1) AS mismatched_requests,
 EXISTS(SELECT 1 FROM quick_requests q LEFT JOIN table_sessions s
  ON s.id=q.table_session_id AND s.restaurant_id=q.restaurant_id
  WHERE s.id IS NULL LIMIT 1) AS mismatched_quick_requests,
 EXISTS(SELECT 1 FROM quick_request_participants p
  LEFT JOIN quick_requests q ON q.id=p.request_id AND q.restaurant_id=p.restaurant_id
  LEFT JOIN client_sessions c ON c.id=p.client_session_id AND c.restaurant_id=p.restaurant_id
  WHERE q.id IS NULL OR c.id IS NULL OR q.table_session_id<>c.table_session_id LIMIT 1) AS mismatched_quick_participants,
 EXISTS(SELECT 1 FROM restaurant_quick_catalog q LEFT JOIN restaurants r
  ON r.id=q.restaurant_id WHERE r.id IS NULL LIMIT 1) AS orphan_quick_catalog`;

const keys=['orphan_tables','mismatched_tags','mismatched_sessions','mismatched_requests','mismatched_quick_requests','mismatched_quick_participants','orphan_quick_catalog'] as const;
export type TenantLinkStatus='ok'|'mismatch'|'unknown';
export function tenantLinkStatus(row:Record<string,unknown>|null):TenantLinkStatus{
 if(!row || keys.some(key=>row[key]!==0&&row[key]!==1))return 'unknown';
 return keys.some(key=>row[key]===1)?'mismatch':'ok';
}
