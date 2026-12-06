import {useEffect,useState} from 'react';
import {Star} from 'lucide-react';
import {api,humanError} from '../shared/api';
import {SATISFACTION_TAG_LABEL} from '../cliente/SatisfactionSurvey';
import './satisfactionPanel.css';

/** Satisfação (E7, 06/12/2026): liga a pesquisa pós-conta e mostra o resumo dos últimos 30 dias, sem identificar ninguém. */
type Summary={count:number;average:number|null;distribution:number[];liked:Record<string,number>;improve:Record<string,number>};
type Response={enabled:boolean;summary:Summary};
const ranked=(map:Record<string,number>)=>Object.entries(map).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));

export function SatisfactionPanel(){
 const [data,setData]=useState<Response|null>(null),[error,setError]=useState(''),[saving,setSaving]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{let alive=true;void api<Response>('/restaurant/satisfaction').then(r=>{if(alive)setData(r);}).catch(e=>{if(alive)setError(humanError(e));});return()=>{alive=false;};},[]);
 async function toggle(enabled:boolean){
  if(saving||!data)return;
  setSaving(true);setError('');setMessage('');
  try{const r=await api<{enabled:boolean}>('/restaurant/satisfaction',{method:'PUT',body:JSON.stringify({enabled})});
   setData({...data,enabled:r.enabled});setMessage(r.enabled?'Pesquisa ligada. Ela aparece depois que o cliente pede a conta.':'Pesquisa desligada. As respostas já recebidas continuam no resumo.');}
  catch(e){setError(humanError(e));}finally{setSaving(false);}
 }
 if(!data)return <section className="restaurant-satisfaction" aria-busy={!error}>
  {error?<div className="notice error" role="alert">{error}</div>:<><div className="restaurant-shimmer heading"/><div className="restaurant-shimmer kpi"/></>}
 </section>;
 const {summary}=data,max=Math.max(1,...summary.distribution);
 return <section className="restaurant-satisfaction">
  <div className="restaurant-satisfaction-card">
   <label className="restaurant-satisfaction-switch">
    <input type="checkbox" checked={data.enabled} disabled={saving} onChange={e=>void toggle(e.target.checked)}/>
    <span><strong>Pesquisa de satisfação</strong><small>Depois de pedir a conta, o cliente dá uma nota de 1 a 5 e marca até 3 pontos. Não pede nome nem texto.</small></span>
   </label>
   <p className="restaurant-satisfaction-hint">O botão "Avaliar no Google" continua aparecendo para todos, qualquer que seja a nota.</p>
   {message&&<div className="notice success" role="status">{message}</div>}
   {error&&<div className="notice error" role="alert">{error}</div>}
  </div>
  <div className="restaurant-satisfaction-grid">
   <div className="restaurant-satisfaction-card restaurant-satisfaction-score">
    <span className="restaurant-satisfaction-label">Últimos 30 dias</span>
    <strong className="restaurant-satisfaction-average">{summary.average===null?'—':summary.average.toLocaleString('pt-BR',{minimumFractionDigits:1})}<Star size={22} fill="currentColor" aria-hidden="true"/></strong>
    <small>{summary.count===0?'Nenhuma resposta ainda':summary.count===1?'1 resposta':summary.count+' respostas'}</small>
    <ol className="restaurant-satisfaction-bars" aria-label="Respostas por nota">
     {[5,4,3,2,1].map(n=>{const value=summary.distribution[n-1]??0;return <li key={n}>
      <span>{n} ★</span><span className="restaurant-satisfaction-bar"><span ref={el=>{if(el)el.style.width=Math.round(value/max*100)+'%';}}/></span><span>{value}</span>
     </li>;})}
    </ol>
   </div>
   <TagList title="O que mais gostaram" hint="Notas 4 e 5" items={ranked(summary.liked)}/>
   <TagList title="O que pode melhorar" hint="Notas 1 a 3" items={ranked(summary.improve)}/>
  </div>
 </section>;
}
function TagList({title,hint,items}:{title:string;hint:string;items:[string,number][]}){
 return <div className="restaurant-satisfaction-card">
  <span className="restaurant-satisfaction-label">{hint}</span>
  <h2>{title}</h2>
  {items.length===0?<p className="restaurant-satisfaction-empty">Sem marcações ainda.</p>:
   <ul className="restaurant-satisfaction-tags">{items.map(([tag,count])=><li key={tag}><span>{SATISFACTION_TAG_LABEL[tag]??tag}</span><strong>{count}</strong></li>)}</ul>}
 </div>;
}
