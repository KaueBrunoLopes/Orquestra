/**
 * ORQUESTRA 4.2-D — verificação REMOTA, SOMENTE LEITURA, de homologação.
 *
 * Não tenta login, não cria dados, não abre WebSocket, não usa cookies, tokens,
 * D1, Wrangler nem restaura banco. É executado apenas com opt-in explícito.
 * URLs fixadas para nunca consultar produção nem outros Workers.
 */
export const HOMOLOG_ORIGIN='https://orquestra-homolog.kauenegeko.workers.dev';
export const READONLY_ENDPOINTS=Object.freeze([
 {path:'/',kind:'page'},
 {path:'/api/v1/restaurant/dashboard',kind:'protected'},
 {path:'/api/v1/restaurant/stream',kind:'protected'},
 {path:'/api/v1/admin/restaurants/catalog',kind:'protected'},
 {path:'/api/v1/admin/capacity-usage',kind:'protected'}
]);
export function classifyReadonlyStatus(kind,status){
 if(!Number.isInteger(status)||status<100||status>599)return 'failed';
 if([301,302,303,307,308].includes(status))return 'edge-protected';
 if(kind==='page'&&status===200)return 'page-reachable';
 if(kind==='protected'&&[401,403].includes(status))return 'access-blocked';
 return 'failed';
}
export function allowedReadonlyUrl(url){
 const parsed=new URL(url);
 return parsed.origin===HOMOLOG_ORIGIN&&
  READONLY_ENDPOINTS.some(endpoint=>parsed.pathname===endpoint.path)&&
  !parsed.search&&!parsed.hash&&parsed.protocol==='https:';
}
const pause=delay=>new Promise(resolve=>setTimeout(resolve,delay));
export async function runReadonlySmoke({
 transport=globalThis.fetch,
 origin=HOMOLOG_ORIGIN,
 maxAttempts=2,
 timeoutMs=6500,
 retryDelayMs=1400
}={}){
 if(origin!==HOMOLOG_ORIGIN)throw Error('BLOCKED: target is not homologation');
 if(maxAttempts<1||maxAttempts>2)throw Error('BLOCKED: request budget exceeded');
 const checks=[];
 for(const endpoint of READONLY_ENDPOINTS){
  const target=new URL(endpoint.path,origin).toString();
  if(!allowedReadonlyUrl(target))throw Error('BLOCKED: endpoint not allowed');
  let result='failed',status=null,attempts=0;
  for(let i=0;i<maxAttempts;i++){
   attempts=i+1;
   try{
    // redirect manual: Cloudflare Access may intercept with 302.
    // Credentials remain OMIT, never forward cookies or Authorization.
    const response=await transport(target,{
     method:'GET',redirect:'manual',credentials:'omit',
     cache:'no-store',
     headers:{Accept:endpoint.kind==='page'?'text/html':'application/json'},
     signal:AbortSignal.timeout(timeoutMs)
    });
    status=response.status;
    result=classifyReadonlyStatus(endpoint.kind,status);
    try{await response.body?.cancel();}catch{}
   }catch{
    result='failed';status=null;
   }
   if(result!=='failed'||i===maxAttempts-1)break;
   if(retryDelayMs>0)await pause(retryDelayMs);
  }
  checks.push({path:endpoint.path,kind:endpoint.kind,status,result,attempts});
 }
 return {
  target:'orquestra-homolog',
  checkedAt:new Date().toISOString(),
  checks,
  ok:checks.every(x=>x.result!=='failed'),
  // Edge-protected checks do not prove that the Worker itself enforced auth.
  verifiedAppAuth:checks.filter(x=>x.kind==='protected').every(x=>x.result==='access-blocked'),
  anyEdgeInterception:checks.some(x=>x.result==='edge-protected')
 };
}
export function safeSummary(result){
 const lines=[
  'ORQUESTRA 4.2-D | homologação | GET-only | sem credenciais',
  ...result.checks.map(x=>x.path+': '+(x.status===null?'NETWORK_ERROR':x.status)+
   ' | '+x.result+' | '+x.attempts+' tentativa(s)'),
  'Reachability/access gate: '+(result.ok?'PASS':'FAIL'),
  'Autorização da aplicação comprovada: '+(result.verifiedAppAuth?'SIM':'NÃO (edge/inconclusiva)'),
  'Isto NÃO valida WebSocket autenticado, carga real, D1 remoto, rollback ou LGPD.'
 ];
 return lines.join('\n');
}
if(process.argv[1]&&import.meta.url===new URL('file://'+process.argv[1]).href){
 if(process.env.ORQUESTRA_HOMOLOG_PROBE_ENABLED!=='true'){
  console.log('SKIP: probe requires ORQUESTRA_HOMOLOG_PROBE_ENABLED=true');
 }else{
  try{
   const result=await runReadonlySmoke();
   console.log(safeSummary(result));
   if(!result.ok)process.exitCode=1;
  }catch{
   console.error('FAIL: verificação não executada por alvo, orçamento ou ambiente inválido.');
   process.exitCode=1;
  }
 }
}
