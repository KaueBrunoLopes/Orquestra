import {useEffect,useRef,useState} from 'react';
import {BarChart3,RefreshCw} from 'lucide-react';
import {api} from '../shared/api';

/** Apenas métricas agregadas da conta; a leitura requer Admin com MFA. */
type Metric={value:number|null;limit:number;percentage:number|null;
 level:'ok'|'review'|'decision'|'unknown'};
type Snapshot={
 source:'cloudflare-graphql'|'not-configured'|'unavailable';
 checkedAt:string;windowStartUtc:string;
 workerRequests:Metric;d1RowsRead:Metric;d1RowsWritten:Metric;note:string;
};
const REFRESH_MS=5*60*1000;
const number=(n:number)=>new Intl.NumberFormat('pt-BR').format(n);
function UsageBar({metric,label}:{metric:Metric;label:string}){
 const known=metric.value!==null&&metric.percentage!==null;
 const color=metric.level==='decision'?'critical':metric.level==='review'?'warning':
  metric.level==='ok'?'healthy':'unknown';
 return <div className={'admin-capacity-metric level-'+color}>
  <div className="admin-capacity-title"><strong>{label}</strong>
   <span className="admin-capacity-value">
    {known?number(metric.value!)+' / '+number(metric.limit):'Sem leitura'}
   </span>
  </div>
  <progress aria-label={'Proporção da cota Free: '+label} max={100}
   value={known?Math.min(100,metric.percentage!):0}/>
  <p>{known?metric.percentage!.toLocaleString('pt-BR')+'% da referência Free · '+
   (metric.level==='decision'?'Preparar decisão de upgrade (85%)':
    metric.level==='review'?'Revisar capacidade (70%)':'Abaixo de 70%')
   :'Não é possível calcular a proporção sem métrica válida.'}</p>
 </div>;
}
export function AdminCapacityUsage(){
 const [data,setData]=useState<Snapshot|null>(null);
 const [loading,setLoading]=useState(false),[error,setError]=useState('');
 const [tick,setTick]=useState(0),request=useRef(0);
 useEffect(()=>{
  let active=true;
  async function check(){
   if(document.visibilityState==='hidden')return;
   const id=++request.current;setLoading(true);setError('');
   try{
    const result=await api<Snapshot>('/admin/capacity-usage');
    if(active&&id===request.current)setData(result);
   }catch{
    if(active&&id===request.current){
     setData(null);setError('Consumo indisponível nesta sessão; consulte a Cloudflare.');
    }
   }finally{if(active&&id===request.current)setLoading(false);}
  }
  void check();
  const timer=window.setInterval(()=>void check(),REFRESH_MS);
  const visibility=()=>{if(document.visibilityState==='visible')void check();};
  document.addEventListener('visibilitychange',visibility);
  return ()=>{active=false;request.current++;window.clearInterval(timer);document.removeEventListener('visibilitychange',visibility);};
 },[tick]);
 const confirmed=data?.source==='cloudflare-graphql';
 const stamp=data?.checkedAt?new Date(data.checkedAt):null;
 return <section className="admin-capacity-panel" aria-label="Consumo e capacidade do plano gratuito" aria-busy={loading}>
  <div className="admin-capacity-head">
   <div><p className="eyebrow">CAPACIDADE E CUSTOS</p>
    <h3><BarChart3 size={18} aria-hidden="true"/> Consumo Cloudflare</h3>
   </div>
   <button type="button" disabled={loading} onClick={()=>setTick(x=>x+1)}
    aria-label="Atualizar indicadores de consumo"><RefreshCw size={16}/></button>
  </div>
  <p className="admin-capacity-explanation">
   Referências diárias do <strong>plano Free</strong>, considerando a <strong>conta inteira</strong>.
   Não representam saldo disponível, cobrança real ou confirmação do plano contratado.
  </p>
  {data?.source==='not-configured'&&
   <p className="admin-capacity-notice">Leitura ainda não configurada. Ative um token Cloudflare com permissão exclusiva Analytics:Read nos secrets do Worker de homologação.</p>}
  {data?.source==='unavailable'&&
   <p className="admin-capacity-notice" role="status">Cloudflare não confirmou os dados. Nenhum consumo é presumido como zero.</p>}
  {error&&<p className="admin-capacity-notice" role="alert">{error}</p>}
  <div className="admin-capacity-grid">
   <UsageBar metric={data?.workerRequests??{value:null,limit:100000,percentage:null,level:'unknown'}} label="Workers · requisições/dia"/>
   <UsageBar metric={data?.d1RowsRead??{value:null,limit:5000000,percentage:null,level:'unknown'}} label="D1 · linhas lidas/dia"/>
   <UsageBar metric={data?.d1RowsWritten??{value:null,limit:100000,percentage:null,level:'unknown'}} label="D1 · linhas gravadas/dia"/>
  </div>
  <p className="admin-capacity-footnote">
   {confirmed?'Fonte: Cloudflare Analytics GraphQL. ':'Fonte externa ainda não confirmada. '}
   Dia UTC. {data?.note??'Aguardando dados do provedor.'}
   {' '}Durable Objects, CPU, armazenamento e faturamento exigem verificação no dashboard Cloudflare.
   {stamp&&Number.isFinite(stamp.getTime())?' Atualizado: '+stamp.toLocaleString('pt-BR')+'.':''}
  </p>
 </section>;
}
