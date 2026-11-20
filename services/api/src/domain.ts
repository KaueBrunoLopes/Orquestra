/** Regras determinísticas compartilhadas pela API e testes. */
export type RequestType = 'WAITER' | 'BILL';
export type RequestStatus = 'PENDING' | 'ATTENDED' | 'CLOSED';

export function calendarParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', hourCycle:'h23'
  }).formatToParts(date);
  const value = (key: string) => Number(parts.find(p => p.type===key)?.value);
  return { year:value('year'), month:value('month'), day:value('day'), hour:value('hour') };
}
export function monthKey(date: Date, timeZone: string) {
  const {year,month}=calendarParts(date,timeZone);
  return `${year}-${String(month).padStart(2,'0')}`;
}
/** Retorna limite exclusivo: apagar apenas retention_month < cutoff. */
export function purgeCutoff(date: Date, timeZone: string) {
  const p=calendarParts(date,timeZone);
  const first = new Date(Date.UTC(p.year,p.month-1,1));
  const previous = new Date(Date.UTC(p.year,p.month-2,1));
  return (p.day>5 || p.day===5 && p.hour>=3) ? monthKey(first,'UTC') : monthKey(previous,'UTC');
}
export function canPurge(retentionMonth:string,status:RequestStatus,cutoff:string) {
  return status!=='PENDING' && /^\d{4}-(0[1-9]|1[0-2])$/.test(retentionMonth) && retentionMonth<cutoff;
}
export function sortPending<T extends {type:RequestType;created_at:string}>(items:T[]):T[] {
  return [...items].sort((a,b)=> (a.type==='BILL'?0:1)-(b.type==='BILL'?0:1) || a.created_at.localeCompare(b.created_at));
}
export function csvCell(value:unknown):string {
  let text=String(value??'').replace(/\0/g,'');
  // Evita fórmula ao abrir CSV em planilhas (inclusive espaços de controle iniciais).
  if (/^[\s\u0000-\u001f]*[=+@\-]/.test(text)) text="'"+text;
  return '"'+text.replace(/"/g,'""')+'"';
}
export function csvRows(rows:Record<string,unknown>[],columns:string[]):string {
  return '\ufeff'+columns.map(csvCell).join(';')+'\r\n'+rows.map(r=>columns.map(c=>csvCell(r[c])).join(';')).join('\r\n')+(rows.length?'\r\n':'');
}
export function safeMonth(month:string):boolean {return /^\d{4}-(0[1-9]|1[0-2])$/.test(month);}
export function immutableTagUrl(origin:string, publicTagId:string) {
  return `${origin.replace(/\/$/,'')}/t/${encodeURIComponent(publicTagId)}`;
}

/** Distingue a revogação por bloqueio temporário da sessão encerrada normalmente.
 * O bloqueio da tag permite nova sessão após a reativação; liberação da mesa não.
 */
export function clientSessionRevocationCode(closeReason:string|null|undefined){
 return ['TABLE_BLOCKED','TABLE_DISABLED','RESTAURANT_SUSPENDED'].includes(closeReason||'')
  ?'CLIENT_SESSION_TAG_BLOCKED':'CLIENT_SESSION_REVOKED';
}
