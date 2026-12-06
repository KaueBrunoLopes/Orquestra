import {useEffect,useState,type ReactNode} from 'react';
import {BellRing,Clock3,Gift,ListOrdered,Megaphone,BookOpen,Star,Timer,UsersRound} from 'lucide-react';
import {api,humanError} from '../shared/api';
import './indicatorsPanel.css';

/** Indicadores (E8, 06/12/2026): resumo do período, só com contagens. Cada bloco aparece só com o módulo de origem ligado. */
type Ranked={label:string;count:number}[];
export type IndicatorsResponse={
 period:1|7|30;onTimeMinutes:number;
 calls:{total:number;waiter:number;bill:number;quick:number;attended:number;averageMinutes:number|null;onTimePercent:number|null;byHour:number[];topQuick:Ranked};
 tables:{occupancies:number;averageMinutes:number|null};
 menuInterest:Ranked|null;campaigns:Ranked|null;
 satisfaction:{count:number;average:number|null;distribution:number[]}|null;
 waitlist:{hours:number;joined:number;seated:number;gaveUp:number;averageWaitMinutes:number|null}|null;
 club:{members:number;newMembers:number;pointsEarned:number;redemptions:number}|null;
};
const PERIODS=[[1,'24 horas'],[7,'7 dias'],[30,'30 dias']] as const;
const number=(n:number)=>n.toLocaleString('pt-BR');
const minutes=(n:number|null)=>n===null?'—':n<60?n.toLocaleString('pt-BR',{maximumFractionDigits:1})+' min':Math.floor(n/60)+' h '+String(Math.round(n%60)).padStart(2,'0');
const plural=(n:number,one:string,many:string)=>number(n)+' '+(n===1?one:many);

export function IndicatorsPanel(){
 const [period,setPeriod]=useState<1|7|30>(7),[data,setData]=useState<IndicatorsResponse|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 useEffect(()=>{
  let alive=true;setLoading(true);setError('');
  void api<IndicatorsResponse>('/restaurant/indicators?days='+period).then(r=>{if(alive)setData(r);}).catch(e=>{if(alive)setError(humanError(e));}).finally(()=>{if(alive)setLoading(false);});
  return()=>{alive=false;};
 },[period]);
 const label=PERIODS.find(p=>p[0]===period)?.[1]??'';
 return <section className="restaurant-indicators" aria-busy={loading}>
  <div className="restaurant-indicators-filters" role="group" aria-label="Período dos indicadores">
   {PERIODS.map(([value,text])=><button type="button" key={value} className={period===value?'active':''} aria-pressed={period===value} disabled={loading&&period===value} onClick={()=>setPeriod(value)}>{text}</button>)}
   <span className="restaurant-indicators-period" role="status">{loading?'Atualizando…':'Últimos '+label}</span>
  </div>
  {error&&<div className="notice error" role="alert">{error}</div>}
  {!data?(!error&&<><div className="restaurant-shimmer heading"/><div className="restaurant-shimmer kpi"/></>):<Content data={data}/>}
 </section>;
}

function Content({data}:{data:IndicatorsResponse}){
 const {calls,tables}=data;
 return <>
  <div className="restaurant-indicators-tiles">
   <Tile icon={<BellRing size={20}/>} value={number(calls.total)} label="Chamados" detail={`Garçom ${number(calls.waiter)} · Conta ${number(calls.bill)} · Rápidos ${number(calls.quick)}`}/>
   <Tile icon={<Timer size={20}/>} value={minutes(calls.averageMinutes)} label="Tempo médio até atender" detail={plural(calls.attended,'chamado atendido','chamados atendidos')}/>
   <Tile icon={<Clock3 size={20}/>} value={calls.onTimePercent===null?'—':calls.onTimePercent+'%'} label={`Atendidos em até ${data.onTimeMinutes} min`} detail="Entre os chamados atendidos"/>
   <Tile icon={<UsersRound size={20}/>} value={number(tables.occupancies)} label="Mesas abertas" detail={tables.averageMinutes===null?'Sem mesas encerradas':'Média de '+minutes(tables.averageMinutes)+' por mesa'}/>
  </div>
  <HourChart hours={calls.byHour}/>
  <div className="restaurant-indicators-grid">
   <RankCard icon={<BellRing size={18}/>} title="Pedidos rápidos mais usados" items={calls.topQuick} empty="Nenhum pedido rápido no período."/>
   {data.menuInterest&&<RankCard icon={<BookOpen size={18}/>} title="Interesse no cardápio" items={data.menuInterest} empty={'Ninguém tocou em "Tenho interesse" no período.'}/>}
   {data.campaigns&&<RankCard icon={<Megaphone size={18}/>} title="Campanhas" items={data.campaigns} empty={'Ninguém tocou em "Quero aproveitar" no período.'}/>}
   {data.satisfaction&&<div className="restaurant-indicators-card">
    <h2><Star size={18} aria-hidden="true"/> Satisfação</h2>
    <strong className="restaurant-indicators-big">{data.satisfaction.average===null?'—':data.satisfaction.average.toLocaleString('pt-BR',{minimumFractionDigits:1})+' de 5'}</strong>
    <p>{data.satisfaction.count===0?'Nenhuma resposta no período.':plural(data.satisfaction.count,'resposta','respostas')+' na pesquisa depois da conta.'}</p>
   </div>}
   {data.waitlist&&<div className="restaurant-indicators-card">
    <h2><ListOrdered size={18} aria-hidden="true"/> Fila de espera</h2>
    <dl className="restaurant-indicators-facts">
     <div><dt>Entraram</dt><dd>{number(data.waitlist.joined)}</dd></div>
     <div><dt>Sentaram</dt><dd>{number(data.waitlist.seated)}</dd></div>
     <div><dt>Saíram da fila</dt><dd>{number(data.waitlist.gaveUp)}</dd></div>
     <div><dt>Espera média até chamar</dt><dd>{minutes(data.waitlist.averageWaitMinutes)}</dd></div>
    </dl>
    <p>Últimas {data.waitlist.hours} horas. A fila guarda os nomes só por 2 dias.</p>
   </div>}
   {data.club&&<div className="restaurant-indicators-card">
    <h2><Gift size={18} aria-hidden="true"/> Clube de Benefícios</h2>
    <dl className="restaurant-indicators-facts">
     <div><dt>Membros</dt><dd>{number(data.club.members)}</dd></div>
     <div><dt>Novos no período</dt><dd>{number(data.club.newMembers)}</dd></div>
     <div><dt>Pontos dados</dt><dd>{number(data.club.pointsEarned)}</dd></div>
     <div><dt>Resgates</dt><dd>{number(data.club.redemptions)}</dd></div>
    </dl>
    <p>Lançamentos desfeitos pelo gerente não entram na conta.</p>
   </div>}
  </div>
  <p className="restaurant-indicators-note">Só contagens: nenhum nome, telefone ou mesa aparece aqui. Os chamados de um mês ficam guardados até o dia 4 do mês seguinte.</p>
 </>;
}

function Tile({icon,value,label,detail}:{icon:ReactNode;value:string;label:string;detail:string}){
 return <div className="restaurant-indicators-tile">
  <span className="restaurant-indicators-tile-icon" aria-hidden="true">{icon}</span>
  <div><strong>{value}</strong><span>{label}</span><small>{detail}</small></div>
 </div>;
}

function HourChart({hours}:{hours:number[]}){
 const [active,setActive]=useState<number|null>(null);
 const max=Math.max(...hours),total=hours.reduce((a,b)=>a+b,0);
 const peak=total?hours.indexOf(max):-1;
 const tip=(h:number)=>`${String(h).padStart(2,'0')}h às ${String((h+1)%24).padStart(2,'0')}h: ${plural(hours[h],'chamado','chamados')}`;
 return <div className="restaurant-indicators-card restaurant-indicators-hours">
  <div className="restaurant-indicators-card-head">
   <h2>Chamados por hora do dia</h2>
   <span role="status">{active!==null?tip(active):peak>=0?'Mais movimento: '+String(peak).padStart(2,'0')+'h às '+String((peak+1)%24).padStart(2,'0')+'h':'Sem chamados no período'}</span>
  </div>
  <div className="restaurant-indicators-bars" onMouseLeave={()=>setActive(null)}>
   {hours.map((n,h)=><button type="button" key={h} className={'restaurant-indicators-bar'+(active===h?' is-active':'')} aria-label={tip(h)}
     onMouseEnter={()=>setActive(h)} onFocus={()=>setActive(h)} onBlur={()=>setActive(null)}>
    <span ref={el=>{if(el)el.style.height=(max?Math.max(n?4:0,Math.round(n/max*100)):0)+'%';}}/>
   </button>)}
  </div>
  <div className="restaurant-indicators-axis" aria-hidden="true">{[0,3,6,9,12,15,18,21].map(h=><span key={h}>{String(h).padStart(2,'0')}h</span>)}</div>
  <details className="restaurant-indicators-table">
   <summary>Ver em tabela</summary>
   <table><thead><tr><th scope="col">Hora</th><th scope="col">Chamados</th></tr></thead>
    <tbody>{hours.map((n,h)=><tr key={h}><td>{String(h).padStart(2,'0')}h</td><td>{number(n)}</td></tr>)}</tbody></table>
  </details>
 </div>;
}

function RankCard({icon,title,items,empty}:{icon:ReactNode;title:string;items:Ranked;empty:string}){
 const max=Math.max(1,...items.map(i=>i.count));
 return <div className="restaurant-indicators-card">
  <h2>{icon} {title}</h2>
  {items.length===0?<p>{empty}</p>:<ol className="restaurant-indicators-rank">
   {items.map(i=><li key={i.label}>
    <span className="restaurant-indicators-rank-label">{i.label}</span><strong>{number(i.count)}</strong>
    <span className="restaurant-indicators-rank-bar" aria-hidden="true"><span ref={el=>{if(el)el.style.width=Math.round(i.count/max*100)+'%';}}/></span>
   </li>)}
  </ol>}
 </div>;
}
