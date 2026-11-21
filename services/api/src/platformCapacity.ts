import type {Env} from './platform';

/** Métricas agregadas da conta Cloudflare. Não retorna tags, contas de clientes,
 * IPs, cookies, mensagens brutas da API nem segredos ao navegador. */
export const FREE_CAPACITY_LIMITS={
 workersRequestsDaily:100000,
 d1RowsReadDaily:5000000,
 d1RowsWrittenDaily:100000
} as const;

export type CapacityLevel='ok'|'review'|'decision'|'unknown';
export type CapacityMetric={
 value:number|null;limit:number;percentage:number|null;level:CapacityLevel;
};
export type CapacityDiagnosticCode='ok'|'not-configured'|'invalid-account-id'|
 'authentication'|'permission'|'rate-limit'|'invalid-query'|'account-unavailable'|
 'provider-error'|'provider-unavailable'|'graphql-error'|'dataset-limit'|
 'timeout'|'network-error'|'invalid-response'|'truncated';
export type CapacitySnapshot={
 source:'cloudflare-graphql'|'not-configured'|'unavailable';
 checkedAt:string;windowStartUtc:string;
 workerRequests:CapacityMetric;
 d1RowsRead:CapacityMetric;
 d1RowsWritten:CapacityMetric;
 diagnostics:{workers:CapacityDiagnosticCode;d1:CapacityDiagnosticCode};
 note:string;
};

function validCount(value:unknown):number|null{
 return typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:null;
}
export function capacityMetric(value:unknown,limit:number):CapacityMetric{
 const count=validCount(value);
 if(count===null)return {value:null,limit,percentage:null,level:'unknown'};
 const rawPercentage=count/limit*100;
 return {value:count,limit,percentage:Math.floor(rawPercentage*10)/10,
  level:rawPercentage>=85?'decision':rawPercentage>=70?'review':'ok'};
}
function unavailable(reason:CapacityDiagnosticCode,at:Date):CapacitySnapshot{
 const iso=at.toISOString();
 return {
  source:reason==='not-configured'?'not-configured':'unavailable',
  checkedAt:iso,windowStartUtc:iso.slice(0,10)+'T00:00:00.000Z',
  workerRequests:capacityMetric(null,FREE_CAPACITY_LIMITS.workersRequestsDaily),
  d1RowsRead:capacityMetric(null,FREE_CAPACITY_LIMITS.d1RowsReadDaily),
  d1RowsWritten:capacityMetric(null,FREE_CAPACITY_LIMITS.d1RowsWrittenDaily),
  diagnostics:{workers:reason,d1:reason},
  note:'Sem medição confirmada; valores ausentes não representam consumo zero.'
 };
}

/* Consultas separadas: falha de Workers não impede a leitura do D1 (e vice-versa).
 * Variáveis e tipos seguem exemplos oficiais da Cloudflare Analytics GraphQL. */
export const WORKERS_CAPACITY_GQL=[
 'query WorkersCapacity($accountTag: string!, $start: Time, $end: Time) {',
 'viewer { accounts(filter: {accountTag: $accountTag}) {',
 'workersInvocationsAdaptive(limit: 1000,',
 'filter: {datetime_geq: $start, datetime_lt: $end}) { sum { requests } }',
 '} } }'
].join(' ');
export const D1_CAPACITY_GQL=[
 'query D1Capacity($accountTag: string!, $date: Date) {',
 'viewer { accounts(filter: {accountTag: $accountTag}) {',
 'd1AnalyticsAdaptiveGroups(limit: 10000,',
 'filter: {date_geq: $date, date_leq: $date}) { sum { rowsRead rowsWritten } }',
 '} } }'
].join(' ');

type RawResponse={
 data?:{viewer?:{accounts?:Array<Record<string,unknown>>}};
 errors?:Array<{message?:string;extensions?:{code?:string}}> | null;
};
type DatasetOutcome={rows:unknown;code:CapacityDiagnosticCode};

function reasonFromStatus(status:number):CapacityDiagnosticCode{
 if(status===401)return 'authentication';
 if(status===403)return 'permission';
 if(status===429)return 'rate-limit';
 if(status===400)return 'invalid-query';
 if([500,502,503,504].includes(status))return 'provider-unavailable';
 return 'provider-error';
}
/** Only classify error messages; never return them to browsers or console.
 * An account-scoped token may show errors as HTTP 200 in GraphQL. */
export function safeGraphqlErrorCode(errors:unknown):CapacityDiagnosticCode{
 if(!Array.isArray(errors)||!errors.length)return 'provider-error';
 const data=errors.map(error=>{
  if(!error||typeof error!=='object')return '';
  const item=error as {message?:unknown;extensions?:{code?:unknown}};
  return [
   typeof item.message==='string'?item.message:'',
   typeof item.extensions?.code==='string'?item.extensions.code:''
  ].join(' ');
 }).join(' ').toLowerCase();
 if(/permission|not authorized|unauthorized|access denied|forbidden|scope/.test(data))return 'permission';
 if(/token.*invalid|invalid.*token|authentication/.test(data))return 'authentication';
 if(/rate limiter|budget depleted|query consumed excessive resources|query budget|too many queries|rate limit|too many requests|quota/.test(data))return 'rate-limit';
 if(/cannot request data older|number of fields can't be more|limit must be positive|not greater than|query time range is too large|dataset limit/.test(data))return 'dataset-limit';
 if(/unable to execute query|please try again later|internal server error|service unavailable/.test(data))return 'provider-unavailable';
 if(/cannot query field|unknown field|unknown argument|unknown type|variable .*not|syntax error|validation|invalid query|query contains error|error parsing args/.test(data))
  return 'invalid-query';
 return 'graphql-error';
}

async function queryDataset(
 token:string,accountTag:string,query:string,variables:Record<string,string>,
 dataset:'workersInvocationsAdaptive'|'d1AnalyticsAdaptiveGroups',transport:typeof fetch
):Promise<DatasetOutcome>{
 try{
  const response=await transport('https://api.cloudflare.com/client/v4/graphql',{
   method:'POST',
   headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Accept':'application/json'},
   body:JSON.stringify({query,variables:{accountTag,...variables}}),
   signal:AbortSignal.timeout(8000)
  });
  if(!response.ok){
   // Distinguir erros documentados em HTTP 400 sem retornar texto bruto ou token.
   // 401/403/429/5xx continuam tendo classificação pelo status.
   const byStatus=reasonFromStatus(response.status);
   if(response.status!==400)return {rows:null,code:byStatus};
   try{
    const errorBody=await response.json() as RawResponse;
    const parsed=safeGraphqlErrorCode(errorBody?.errors);
    return {rows:null,code:parsed==='graphql-error'?byStatus:parsed};
   }catch{return {rows:null,code:byStatus};}
  }
  const raw=await response.json() as RawResponse;
  if(Array.isArray(raw?.errors)&&raw.errors.length)
   return {rows:null,code:safeGraphqlErrorCode(raw.errors)};
  const accounts=raw?.data?.viewer?.accounts;
  if(!Array.isArray(accounts)||accounts.length!==1)return {rows:null,code:'account-unavailable'};
  const rows=accounts[0]?.[dataset];
  if(!Array.isArray(rows))return {rows:null,code:'invalid-response'};
  // Protege contra contagens parciais: menos linhas na consulta Workers
  // reduz orçamento, mas somente respostas completas podem ser somadas.
  const maxRows=dataset==='workersInvocationsAdaptive'?1000:10000;
  if(rows.length>=maxRows)return {rows:null,code:'truncated'};
  return {rows,code:'ok'};
 }catch(error){
  return {rows:null,code:error instanceof Error&&error.name==='TimeoutError'?'timeout':'network-error'};
 }
}
function sumMetric(rows:unknown,key:'requests'|'rowsRead'|'rowsWritten'):number|null{
 if(!Array.isArray(rows)||rows.length>=10000)return null;
 let total=0;
 for(const row of rows){
  if(!row||typeof row!=='object'||!('sum' in row))return null;
  const sum=(row as {sum?:Record<string,unknown>}).sum;
  const value=validCount(sum?.[key]);
  if(value===null)return null;
  total+=value;if(!Number.isSafeInteger(total))return null;
 }
 return total;
}
export async function getCapacitySnapshot(
 env:Pick<Env,'CF_ANALYTICS_ACCOUNT_ID'|'CF_ANALYTICS_READ_TOKEN'>,
 clock:()=>Date=()=>new Date(),
 transport:typeof fetch=fetch
):Promise<CapacitySnapshot>{
 const at=clock();
 const accountTag=env.CF_ANALYTICS_ACCOUNT_ID?.trim(),token=env.CF_ANALYTICS_READ_TOKEN;
 if(!accountTag||!token)return unavailable('not-configured',at);
 if(!/^[a-f0-9]{32}$/i.test(accountTag))return unavailable('invalid-account-id',at);
 const start=at.toISOString().slice(0,10)+'T00:00:00.000Z';
 const [workers,d1]=await Promise.all([
  queryDataset(token,accountTag,WORKERS_CAPACITY_GQL,{start,end:at.toISOString()},
   'workersInvocationsAdaptive',transport),
  queryDataset(token,accountTag,D1_CAPACITY_GQL,{date:start.slice(0,10)},
   'd1AnalyticsAdaptiveGroups',transport)
 ]);
 const workerRequests=sumMetric(workers.rows,'requests');
 const d1RowsRead=sumMetric(d1.rows,'rowsRead');
 const d1RowsWritten=sumMetric(d1.rows,'rowsWritten');
 const diagnostics={
  workers:workers.code==='ok'&&workerRequests===null?'invalid-response':workers.code,
  d1:d1.code==='ok'&&(d1RowsRead===null||d1RowsWritten===null)?'invalid-response':d1.code
 };
 const anyValid=workerRequests!==null||d1RowsRead!==null||d1RowsWritten!==null;
 return {
  source:anyValid?'cloudflare-graphql':'unavailable',checkedAt:at.toISOString(),
  windowStartUtc:start,
  workerRequests:capacityMetric(workerRequests,FREE_CAPACITY_LIMITS.workersRequestsDaily),
  d1RowsRead:capacityMetric(d1RowsRead,FREE_CAPACITY_LIMITS.d1RowsReadDaily),
  d1RowsWritten:capacityMetric(d1RowsWritten,FREE_CAPACITY_LIMITS.d1RowsWrittenDaily),
  diagnostics,
  note:anyValid
   ?'Dados agregados da conta, dia UTC, sujeitos a atraso e amostragem. Cotas são referências Free, não cobrança real.'
   :'Nenhuma métrica confirmada. Consulte o motivo de cada indicador; não presumir consumo zero.'
 };
}
