/** Limites de "hoje" no fuso oficial do painel executivo TOORU.
 * A contagem é consolidada por plataforma; não se trata da data local de cada restaurante.
 * Intl calcula as transições de horário, sem fixar deslocamento UTC-3.
 */
export const ADMIN_OVERVIEW_TIMEZONE='America/Sao_Paulo';
const formatter=new Intl.DateTimeFormat('en-US',{
 timeZone:ADMIN_OVERVIEW_TIMEZONE,hourCycle:'h23',
 year:'numeric',month:'2-digit',day:'2-digit',
 hour:'2-digit',minute:'2-digit',second:'2-digit'
});
type ClockParts={year:number;month:number;day:number;hour:number;minute:number;second:number};
function localParts(time:Date):ClockParts{
 const map=Object.fromEntries(formatter.formatToParts(time).map(p=>[p.type,p.value]));
 return {year:Number(map.year),month:Number(map.month),day:Number(map.day),
  hour:Number(map.hour),minute:Number(map.minute),second:Number(map.second)};
}
function utcOfLocalMidnight(year:number,month:number,day:number):string{
 const target=Date.UTC(year,month-1,day);
 let estimate=target;
 for(let i=0;i<5;i++){
  const local=localParts(new Date(estimate));
  const localAsUtc=Date.UTC(local.year,local.month-1,local.day,local.hour,local.minute,local.second);
  const delta=target-localAsUtc;
  if(!delta)break;
  estimate+=delta;
 }
 const final=localParts(new Date(estimate));
 const requested=new Date(target);
 if(final.year!==requested.getUTCFullYear()||final.month!==requested.getUTCMonth()+1||
   final.day!==requested.getUTCDate()||final.hour!==0||final.minute!==0){
  throw new Error('ADMIN_OVERVIEW_DAY_BOUNDARY_UNAVAILABLE');
 }
 return new Date(estimate).toISOString();
}
export function adminOverviewDayWindow(at:Date=new Date()){
 if(!Number.isFinite(at.getTime()))throw new Error('INVALID_OVERVIEW_TIME');
 const current=localParts(at);
 const next=new Date(Date.UTC(current.year,current.month-1,current.day+1));
 return {
  day:[current.year,String(current.month).padStart(2,'0'),String(current.day).padStart(2,'0')].join('-'),
  start:utcOfLocalMidnight(current.year,current.month,current.day),
  end:utcOfLocalMidnight(next.getUTCFullYear(),next.getUTCMonth()+1,next.getUTCDate()),
  timezone:ADMIN_OVERVIEW_TIMEZONE
 };
}

/** Query escalar, sem varrer registros de cada restaurante no cliente.
 * Mesas ativas = não bloqueadas/desativadas de restaurantes ativos.
 * Taxa = ATTENDED / chamados CRIADOS no dia (PENDING e CLOSED entram no denominador).
 */
export const ADMIN_OVERVIEW_SQL=String.raw`SELECT
 (SELECT COUNT(*) FROM restaurants WHERE deleted_at IS NULL) AS restaurants,
 (SELECT COUNT(*) FROM tables t
  JOIN restaurants r ON r.id=t.restaurant_id
  WHERE r.deleted_at IS NULL AND t.service_kind='TABLE' AND t.deleted_at IS NULL AND r.status='ACTIVE' AND t.status='ACTIVE' AND t.disabled_at IS NULL) AS active_tables,
 ((SELECT COUNT(*) FROM service_requests WHERE created_at>=? AND created_at<?)
  +(SELECT COUNT(*) FROM quick_requests WHERE created_at>=? AND created_at<?)) AS requests_today,
 ((SELECT COUNT(*) FROM service_requests WHERE created_at>=? AND created_at<? AND status='ATTENDED')
  +(SELECT COUNT(*) FROM quick_requests WHERE created_at>=? AND created_at<? AND status='ATTENDED')) AS attended_today`;

export function overviewCounts(row:Record<string,unknown>|null){
 const restaurants=Number(row?.restaurants??0);
 const activeTables=Number(row?.active_tables??0);
 const requestsToday=Number(row?.requests_today??0);
 const attendedToday=Number(row?.attended_today??0);
 if(![restaurants,activeTables,requestsToday,attendedToday].every(n=>Number.isSafeInteger(n)&&n>=0)
    ||attendedToday>requestsToday)throw new Error('INVALID_ADMIN_OVERVIEW_COUNTS');
 return {restaurants,activeTables,requestsToday,attendedToday,
  attendanceRate:requestsToday?Math.round(attendedToday/requestsToday*1000)/10:null};
}
