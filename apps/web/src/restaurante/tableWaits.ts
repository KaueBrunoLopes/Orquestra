import type {Pending} from './live';

/** Utiliza apenas o snapshot ja carregado, sem consultar D1 para cada card. */
export function pendingForTable(tableId:string,pending:readonly Pending[]):Pending[]{
 return pending.filter(r=>r.table_id===tableId).sort((a,b)=>
  (a.type==='BILL'?0:a.type==='WAITER'?1:2)-(b.type==='BILL'?0:b.type==='WAITER'?1:2)||a.created_at.localeCompare(b.created_at)
 );
}
