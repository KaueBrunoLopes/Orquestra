import {useEffect,useRef,useState} from 'react';
import {api,humanError} from '../shared/api';
import {StaffBillDocument} from './StaffBillDocument';
import {ManagerReleaseHistory} from './ManagerReleaseHistory';
type Sale={id:string;tableLabel:string;serviceKind?:'TABLE'|'COUNTER';closedAt:string;operator:string;consumptionCents:number;paidCents:number};
type History={from:string;to:string;today:string;timezone:string;checks:Sale[];nextCursor:string|null};
type Summary={from:string;closedCount:number;grossCents:number;discountsCents:number;cancellationsCents:number;writeOffCents:number;serviceFeeCents?:number;netSalesCents:number;netReceivedCents:number;methods:{method:string;receivedCents:number;reversedCents:number}[]};
const money=(n:number)=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const names:Record<string,string>={PIX:'Pix',CARD:'Cartão',CASH:'Dinheiro',OTHER:'Outros'};
const base='/vertice/finance/';
export function StaffSalesHistory(){
 const [from,setFrom]=useState(''),[to,setTo]=useState(''),[table,setTable]=useState(''),[operator,setOperator]=useState(''),[method,setMethod]=useState('');
 const [data,setData]=useState<History|null>(null),[summary,setSummary]=useState<Summary|null>(null),[day,setDay]=useState(''),[error,setError]=useState(''),[summaryError,setSummaryError]=useState(''),[busy,setBusy]=useState(false),[summaryBusy,setSummaryBusy]=useState(false);
 const mounted=useRef(true),historyLock=useRef(false),summaryLock=useRef(false),applied=useRef('');
 async function load(next=false){
  if(historyLock.current)return;historyLock.current=true;setBusy(true);setError('');
  const q=new URLSearchParams();
  if(from)q.set('from',from);if(to)q.set('to',to);if(table.trim())q.set('table',table.trim());if(operator.trim())q.set('operator',operator.trim());if(method)q.set('method',method);
  const key=q.toString();
  if(next&&(!data?.nextCursor||applied.current!==key)){historyLock.current=false;setBusy(false);setError('Aplique os filtros antes de carregar mais.');return;}
  if(next&&data?.nextCursor)q.set('cursor',data.nextCursor);
  try{
   const result=await api<History>(base+'history?'+q);
   if(!mounted.current)return;
   if(next)setData(old=>old?{...result,checks:[...old.checks,...result.checks]}:result);
   else{setData(result);setFrom(result.from);setTo(result.to);q.set('from',result.from);q.set('to',result.to);applied.current=q.toString();}
  }catch(e){if(mounted.current){setError(humanError(e));if(!next)setData(null);}}
  finally{historyLock.current=false;if(mounted.current)setBusy(false);}
 }
 async function loadSummary(){
  if(summaryLock.current)return;summaryLock.current=true;setSummaryBusy(true);setSummaryError('');setSummary(null);
  try{const result=await api<Summary>(base+'daily-summary'+(day?'?day='+encodeURIComponent(day):''));if(mounted.current){setSummary(result);setDay(result.from);}}
  catch(e){if(mounted.current)setSummaryError(humanError(e));}finally{summaryLock.current=false;if(mounted.current)setSummaryBusy(false);}
 }
 useEffect(()=>{mounted.current=true;void load();void loadSummary();return()=>{mounted.current=false;};},[]);
 return <section aria-label="Histórico e resumo de vendas" className="staff-cashier"><h2>Histórico de vendas</h2><p>Contas encerradas. Até 31 dias por consulta, 50 vendas por página.</p>
 <form onSubmit={e=>{e.preventDefault();void load();}}><fieldset disabled={busy}><div className="inline-controls"><label>De<input type="date" value={from} onChange={e=>setFrom(e.target.value)} required/></label><label>Até<input type="date" value={to} onChange={e=>setTo(e.target.value)} required/></label><label>Mesa<input value={table} maxLength={80} onChange={e=>setTable(e.target.value)}/></label><label>Operador do fechamento<input value={operator} maxLength={100} onChange={e=>setOperator(e.target.value)}/></label><label>Meio recebido<select value={method} onChange={e=>setMethod(e.target.value)}><option value="">Todos</option>{Object.entries(names).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></div><button type="submit" className="btn">Buscar vendas</button></fieldset></form>
 {error&&<p role="alert">{error}</p>}{busy&&<p role="status">Buscando vendas…</p>}{data&&!data.checks.length&&<p>Nenhuma venda no período.</p>}
 {data?.checks.map(s=><article key={s.id} className="panel"><strong>{s.serviceKind==='COUNTER'?s.tableLabel:'Mesa '+s.tableLabel} · {money(s.paidCents)} recebido</strong><p>{new Date(s.closedAt).toLocaleString('pt-BR',{timeZone:data.timezone})} · {s.operator}</p><p>Consumo da comanda: {money(s.consumptionCents)}</p><StaffBillDocument checkId={s.id} kind="receipt" secondCopy disabled={busy}/></article>)}
 {data?.nextCursor&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>void load(true)}>Carregar mais vendas</button>}
 <ManagerReleaseHistory/>
 <h2>Resumo diário</h2><form onSubmit={e=>{e.preventDefault();void loadSummary();}}><label>Dia de operação<input type="date" required value={day} disabled={summaryBusy} onChange={e=>setDay(e.target.value)}/></label><button type="submit" className="btn secondary" disabled={summaryBusy}>Atualizar resumo diário</button></form>
 {summaryError&&<p role="alert">{summaryError}</p>}{summaryBusy&&<p role="status">Carregando resumo…</p>}{summary&&<><div className="staff-cash-kpis">{[[summary.closedCount,'Contas encerradas'],[money(summary.grossCents),'Consumo bruto'],[money(summary.discountsCents),'Descontos'],[money(summary.cancellationsCents),'Ajustes de cancelamento'],[money(summary.writeOffCents),'Baixas'],[money(summary.serviceFeeCents??0),'Taxa de serviço'],[money(summary.netSalesCents),'Consumo líquido encerrado'],[money(summary.netReceivedCents),'Recebimentos líquidos no dia']].map(([v,k])=><div key={String(k)}><strong>{v}</strong><span>{k}</span></div>)}</div><h3>Recebimentos por meio (data do lançamento)</h3>{summary.methods.map(m=><p key={m.method}>{names[m.method]??m.method}: {money(m.receivedCents-m.reversedCents)} · reversões {money(m.reversedCents)}</p>)}</>}
 </section>;
}
