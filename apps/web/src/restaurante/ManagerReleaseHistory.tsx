import {useRef,useState} from 'react';
import {api,humanError} from '../shared/api';
type Release={id:string;tableLabel:string;checkId:string|null;actorType:'RESTAURANT'|'STAFF';managerName:string|null;reason:string;releasedAt:string;balanceCents:number;paidCents:number;adjustmentStale:number;pendingItems:number};
const money=(n:number)=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export function ManagerReleaseHistory({portal=false}:{portal?:boolean}){
 const [records,setRecords]=useState<Release[]|null>(null),[cursor,setCursor]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const lock=useRef(false);
 async function load(next=false){
  if(lock.current||next&&!cursor)return;lock.current=true;setBusy(true);setError('');
  try{const path=(portal?'/restaurant/tables/manager-release':'/vertice/manager-release')+'/history'+(next?'?before='+encodeURIComponent(cursor!):'');const data=await api<{records:Release[];nextCursor:string|null}>(path);setRecords(old=>next?[...(old??[]),...data.records]:data.records);setCursor(data.nextCursor);}
  catch(e){setError(humanError(e));}finally{lock.current=false;setBusy(false);}
 }
 return <section className="panel" aria-label="Liberações gerenciais"><h2>Liberações gerenciais</h2><p>Atendimentos liberados sem quitação normal. Valores e pendências são preservados no momento da liberação; não entram como vendas quitadas.</p>
 <button type="button" className="btn secondary small" disabled={busy} onClick={()=>void load()}>Consultar liberações</button>
 {error&&<p role="alert">{error}</p>}{busy&&<p role="status">Buscando registros…</p>}
 {records?.length===0&&<p>Nenhuma liberação registrada.</p>}
 {records?.map(r=><article className="panel" key={r.id}><strong>Mesa {r.tableLabel} — liberação sem quitação normal</strong><p>{new Date(r.releasedAt).toLocaleString('pt-BR')} · {r.managerName??'Painel do restaurante'}</p><p>Motivo: {r.reason}</p>{r.checkId&&<p>Comanda {r.checkId.slice(-12)}</p>}<p>Recebido: {money(r.paidCents)} · {r.balanceCents<0?'Excedente registrado: '+money(-r.balanceCents):'Saldo registrado: '+money(r.balanceCents)}</p>{!!r.adjustmentStale&&<p>Taxa/desconto não revisados: saldo provisório.</p>}{r.pendingItems>0&&<p>Produção pendente na liberação: {r.pendingItems} item(ns).</p>}</article>)}
 {cursor&&<button className="btn secondary small" disabled={busy} onClick={()=>void load(true)}>Carregar mais liberações</button>}</section>;
}
