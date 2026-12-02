import type {Database} from './platform';

/**
 * ORQUESTRA 4.1-D: expurgo incremental das credenciais e sessões inativas.
 * Jamais exclui ocupações abertas, solicitações pendentes, configurações ou
 * tags NFC permanentes. Prazos sujeitos a aprovação contratual/LGPD.
 * A limpeza mensal dos chamados é executada pelo cron antes destes passos.
 */
export const PRIVACY_RETENTION={
  inactiveSessionDays:30,
  usedRecoveryCodeDays:30,
  closedOccupancyDays:90,
  maxRowsPerTask:100
} as const;

export type RetentionTask={name:string;sql:string;args:readonly string[]};

export function retentionTasks(now:Date):RetentionTask[]{
  if(!Number.isFinite(now.getTime()))throw Error('INVALID_RETENTION_DATE');
  const before=(days:number)=>new Date(now.getTime()-days*86400000).toISOString();
  const inactive=before(PRIVACY_RETENTION.inactiveSessionDays);
  const used=before(PRIVACY_RETENTION.usedRecoveryCodeDays);
  const closed=before(PRIVACY_RETENTION.closedOccupancyDays);
  const limit=PRIVACY_RETENTION.maxRowsPerTask;
  return [
    {
      name:'expired_operator_sessions',
      sql:'DELETE FROM auth_sessions WHERE id IN ('+
        'SELECT id FROM auth_sessions '+
        'WHERE expires_at<? OR (revoked_at IS NOT NULL AND revoked_at<?) '+
        'ORDER BY expires_at,id LIMIT '+limit+')',
      args:[inactive,inactive]
    },
    {
      name:'expired_admin_sessions',
      sql:'DELETE FROM admin_sessions WHERE id IN ('+
        'SELECT id FROM admin_sessions '+
        'WHERE expires_at<? OR (revoked_at IS NOT NULL AND revoked_at<?) '+
        'ORDER BY expires_at,id LIMIT '+limit+')',
      args:[inactive,inactive]
    },
    {
      name:'consumed_recovery_codes',
      sql:'DELETE FROM admin_recovery_codes WHERE (admin_id,code_digest) IN ('+
        'SELECT admin_id,code_digest FROM admin_recovery_codes '+
        'WHERE used_at IS NOT NULL AND used_at<? '+
        'ORDER BY used_at,admin_id,code_digest LIMIT '+limit+')',
      args:[used]
    },
    {
      name:'inactive_guest_sessions',
      sql:'DELETE FROM client_sessions WHERE id IN ('+
        'SELECT cs.id FROM client_sessions cs '+
        'JOIN table_sessions ts ON ts.id=cs.table_session_id AND ts.restaurant_id=cs.restaurant_id '+
        'WHERE ((cs.revoked_at IS NOT NULL AND cs.revoked_at<?) '+
        'OR (ts.closed_at IS NOT NULL AND ts.closed_at<?)) '+
        'AND NOT EXISTS (SELECT 1 FROM request_participants rp '+
        'WHERE rp.restaurant_id=cs.restaurant_id AND rp.client_session_id=cs.id) '+
        'AND NOT EXISTS (SELECT 1 FROM quick_request_participants qp '+
        'WHERE qp.restaurant_id=cs.restaurant_id AND qp.client_session_id=cs.id) '+
        'ORDER BY cs.created_at,cs.id LIMIT '+limit+')',
      args:[inactive,inactive]
    },
    {
      name:'closed_table_occupancies',
      sql:'DELETE FROM table_sessions WHERE id IN ('+
        'SELECT ts.id FROM table_sessions ts '+
        'WHERE ts.closed_at IS NOT NULL AND ts.closed_at<? '+
        'AND NOT EXISTS (SELECT 1 FROM client_sessions cs '+
        'WHERE cs.restaurant_id=ts.restaurant_id AND cs.table_session_id=ts.id) '+
        'AND NOT EXISTS (SELECT 1 FROM service_requests r '+
        'WHERE r.restaurant_id=ts.restaurant_id AND r.table_session_id=ts.id) '+
        'AND NOT EXISTS (SELECT 1 FROM quick_requests q '+
        'WHERE q.restaurant_id=ts.restaurant_id AND q.table_session_id=ts.id) '+
        'AND NOT EXISTS (SELECT 1 FROM vertice_checks vc '+
        'WHERE vc.restaurant_id=ts.restaurant_id AND vc.table_session_id=ts.id) '+
        'ORDER BY ts.closed_at,ts.id LIMIT '+limit+')',
      args:[closed]
    }
  ];
}

/** O cron executa após apagar chamados e seus participantes/eventos em cascata.
 * Cada DELETE é idempotente, limitado e parametrizado. */
export async function cleanupInactiveSessions(db:Database,at=new Date()):Promise<void>{
  for(const task of retentionTasks(at)){
    await db.prepare(task.sql).bind(...task.args).run();
  }
}
