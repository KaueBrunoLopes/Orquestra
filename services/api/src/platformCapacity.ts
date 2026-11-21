import type {Env} from './platform';

/** Indicadores de CONTA Cloudflare. Nenhum evento individual, nome de
 * restaurante, cookie, tag NFC ou segredo é devolvido ao navegador. */
export const FREE_CAPACITY_LIMITS={
 workersRequestsDaily:100000,
 d1RowsReadDaily:5000000,
 d1RowsWrittenDaily:100000
} as const;
export type CapacityLevel='ok'|'review'|'decision'|'unknown';
export type CapacityMetric={
 value:number|null;limit:number;percentage:number|null;level:CapacityLevel;
};
export type CapacitySnapshot={
 source:'cloudflare-graphql'|'not-configured'|'unavailable';
 checkedAt:string;
 windowStartUtc:string;
 workerRequests:CapacityMetric;
 d1RowsRead:CapacityMetric;
 d1RowsWritten:CapacityMetric;
 note:string;
};

function validCount(value:unknown):number|null{
 return typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:null;
}
export function capacityMetric(value:unknown,limit:number):CapacityMetric{
 const count=validCount(value);
 if(count===null)return {value:null,limit,percentage:null,level:'unknown'};
 const rawPercentage=count/limit*100;
 const percentage=Math.round(rawPercentage*10)/10;
 return {value:count,limit,percentage,
  level:rawPercentage>=85?'decision':rawPercentage>=70?'review':'ok'};
}
function empty(source:CapacitySnapshot['source'],at:Date):CapacitySnapshot{
 const date=at.toISOString();
 return {source,checkedAt:date,windowStartUtc:date.slice(0,10)+'T00:00:00.000Z',
  workerRequests:capacityMetric(null,FREE_CAPACITY_LIMITS.workersRequestsDaily),
  d1RowsRead:capacityMetric(null,FREE_CAPACITY_LIMITS.d1RowsReadDaily),
  d1RowsWritten:capacityMetric(null,FREE_CAPACITY_LIMITS.d1RowsWrittenDaily),
  note:source==='not-configured'
    ?'Configure credenciais Cloudflare Analytics somente leitura para consultar consumos da conta.'
    :'Não foi possível confirmar os consumos na Cloudflare; valores ausentes não são zero.'};
}
export const CAPACITY_GQL=`query AccountFreeCapacity($accountTag: string, $start: string, $end: string, $date: Date) {
 viewer {
  accounts(filter: {accountTag: $accountTag}) {
   workersInvocationsAdaptive(limit: 10000, filter: {datetime_geq: $start, datetime_lt: $end}) {
    sum { requests }
   }
   d1AnalyticsAdaptiveGroups(limit: 10000, filter: {date_geq: $date, date_leq: $date}) {
    sum { rowsRead rowsWritten }
   }
  }
 }
}`;
type ResponseShape={
 data?:{viewer?:{accounts?:Array<{
  workersInvocationsAdaptive?:Array<{sum?:{requests?:unknown}}>;
  d1AnalyticsAdaptiveGroups?:Array<{sum?:{rowsRead?:unknown;rowsWritten?:unknown}}>;
 }>}};
 errors?:unknown[];
};
function sumMetric(rows:unknown,key:'requests'|'rowsRead'|'rowsWritten'):number|null{
 if(!Array.isArray(rows)||rows.length>=10000)return null; // resultado truncado ou não disponível
 let total=0;
 for(const row of rows){
  if(!row||typeof row!=='object'||!('sum' in row))return null;
  const sum=(row as {sum?:Record<string,unknown>}).sum;
  const value=validCount(sum?.[key]);if(value===null)return null;
  total+=value;if(!Number.isSafeInteger(total))return null;
 }
 return total;
}
/** Nunca presume sucesso com erros GraphQL, 401, timeout ou dados parciais.
 * Limites Free referem-se à conta inteira, nunca só a um restaurante. */
export async function getCapacitySnapshot(
 env:Pick<Env,'CF_ANALYTICS_ACCOUNT_ID'|'CF_ANALYTICS_READ_TOKEN'>,
 clock:()=>Date=()=>new Date(),
 transport:typeof fetch=fetch
):Promise<CapacitySnapshot>{
 const at=clock(),unknown=empty('unavailable',at);
 const account=env.CF_ANALYTICS_ACCOUNT_ID,token=env.CF_ANALYTICS_READ_TOKEN;
 if(!account||!token)return empty('not-configured',at);
 if(!/^[a-f0-9]{32}$/i.test(account))return unknown;
 const start=at.toISOString().slice(0,10)+'T00:00:00.000Z';
 try{
  const response=await transport('https://api.cloudflare.com/client/v4/graphql',{
   method:'POST',
   headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},
   body:JSON.stringify({query:CAPACITY_GQL,variables:{
    accountTag:account,start,end:at.toISOString(),date:start.slice(0,10)
   }}),
   signal:AbortSignal.timeout(3500)
  });
  if(!response.ok)return unknown;
  const raw=await response.json() as ResponseShape;
  if(!raw||!Array.isArray(raw.data?.viewer?.accounts)||raw.data.viewer.accounts.length!==1||
     (Array.isArray(raw.errors)&&raw.errors.length))return unknown;
  const data=raw.data.viewer.accounts[0];
  const workers=sumMetric(data.workersInvocationsAdaptive,'requests');
  const read=sumMetric(data.d1AnalyticsAdaptiveGroups,'rowsRead');
  const written=sumMetric(data.d1AnalyticsAdaptiveGroups,'rowsWritten');
  const result:CapacitySnapshot={
   source:'cloudflare-graphql',checkedAt:at.toISOString(),windowStartUtc:start,
   workerRequests:capacityMetric(workers,FREE_CAPACITY_LIMITS.workersRequestsDaily),
   d1RowsRead:capacityMetric(read,FREE_CAPACITY_LIMITS.d1RowsReadDaily),
   d1RowsWritten:capacityMetric(written,FREE_CAPACITY_LIMITS.d1RowsWrittenDaily),
   note:'Métricas agregadas de toda a conta, dia UTC, sujeitas a atraso/amostragem. Não representam cobrança nem plano contratado. CPU, DO e armazenamento devem ser conferidos na Cloudflare.'
  };
  // Todos ausentes = consulta inconclusiva, não um painel saudável.
  if([result.workerRequests,result.d1RowsRead,result.d1RowsWritten].every(m=>m.value===null))
   return unknown;
  return result;
 }catch{return unknown;} // Nunca registrar resposta ou token de terceiros.
}
