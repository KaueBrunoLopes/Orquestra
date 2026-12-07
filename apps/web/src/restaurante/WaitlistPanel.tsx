import {useCallback,useEffect,useState} from 'react';
import {BellRing,Check,Copy,MessageCircle,Printer,UserX,UsersRound} from 'lucide-react';
import {api,post,humanError} from '../shared/api';
import {qrMatrix,qrSvgPath} from '../shared/qr';
import './waitlistPanel.css';
import {askConfirm} from '../shared/confirmDialog';

/** Fila de espera (E7, 06/12/2026): liga/desliga, QR próprio para a porta e lista com Chamar / Sentou / Remover.
 *  Atualiza a cada 15 s. Nome e telefone somem sozinhos 2 dias depois da entrada. */
type Entry={id:string;name:string;partySize:number;status:'WAITING'|'CALLED';createdAt:string;calledAt:string|null;whatsappUrl:string|null};
type Response={enabled:boolean;publicId:string|null;seatedRecently:number;entries:Entry[]};
const minutesSince=(iso:string,nowMs:number)=>Math.max(0,Math.floor((nowMs-Date.parse(iso))/60000));

export function WaitlistPanel(){
 const [data,setData]=useState<Response|null>(null),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState<string|null>(null);
 const [nowMs,setNowMs]=useState(()=>Date.now());
 const load=useCallback(async()=>{try{setData(await api<Response>('/restaurant/waitlist'));setNowMs(Date.now());}catch(e){setError(humanError(e));}},[]);
 useEffect(()=>{void load();const t=window.setInterval(()=>{if(document.visibilityState==='visible')void load();},15000);return()=>window.clearInterval(t);},[load]);
 async function toggle(enabled:boolean){
  if(busy)return;setBusy('toggle');setError('');setMessage('');
  try{const r=await api<{enabled:boolean;publicId:string}>('/restaurant/waitlist',{method:'PUT',body:JSON.stringify({enabled})});
   setData(d=>d?{...d,enabled:r.enabled,publicId:r.publicId}:d);setMessage(r.enabled?'Fila aberta. Imprima o QR Code e deixe na entrada.':'Fila fechada. Quem já está na fila continua na lista.');}
  catch(e){setError(humanError(e));}finally{setBusy(null);}
 }
 async function act(entry:Entry,action:'call'|'seat'|'remove'){
  if(busy)return;
  if(action==='remove'&&!await askConfirm(`Remover ${entry.name} da fila?`))return;
  setBusy(entry.id+action);setError('');setMessage('');
  try{await post(`/restaurant/waitlist/${encodeURIComponent(entry.id)}/${action}`,{});await load();}
  catch(e){setError(humanError(e));await load();}finally{setBusy(null);}
 }
 if(!data)return <section className="restaurant-waitlist" aria-busy={!error}>{error?<div className="notice error" role="alert">{error}</div>:<><div className="restaurant-shimmer heading"/><div className="restaurant-shimmer kpi"/></>}</section>;
 const link=data.publicId?`${window.location.origin}/fila/${data.publicId}`:null;
 const qr=link?qrSvgPath(qrMatrix(link)):null;
 const waiting=data.entries.filter(e=>e.status==='WAITING').length;
 return <section className="restaurant-waitlist">
  <div className="restaurant-waitlist-top">
   <div className="restaurant-waitlist-card">
    <label className="restaurant-waitlist-switch">
     <input type="checkbox" checked={data.enabled} disabled={busy==='toggle'} onChange={e=>void toggle(e.target.checked)}/>
     <span><strong>Fila de espera aberta</strong><small>O cliente lê o QR Code na entrada, informa nome, quantas pessoas e, se quiser, o WhatsApp. Sem aplicativo.</small></span>
    </label>
    <div className="restaurant-waitlist-kpis">
     <span><strong>{waiting}</strong> esperando</span>
     <span><strong>{data.entries.length-waiting}</strong> chamados</span>
     <span><strong>{data.seatedRecently}</strong> sentaram (2 dias)</span>
    </div>
    {message&&<div className="notice success" role="status"><Check size={16}/>{message}</div>}
    {error&&<div className="notice error" role="alert">{error}</div>}
   </div>
   {link&&qr&&<div className="restaurant-waitlist-card restaurant-waitlist-qr">
    <svg viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label="QR Code da fila de espera" shapeRendering="crispEdges"><rect width={qr.size} height={qr.size} fill="#fff"/><path d={qr.d} fill="#000"/></svg>
    <div>
     <strong>QR Code da entrada</strong>
     <small className="restaurant-waitlist-link">{link}</small>
     <div className="restaurant-waitlist-qr-actions">
      <button type="button" className="btn secondary small" onClick={()=>{void navigator.clipboard?.writeText(link).then(()=>setMessage('Link copiado.'));}}><Copy size={16}/> Copiar link</button>
      <button type="button" className="btn secondary small" onClick={()=>window.print()}><Printer size={16}/> Imprimir</button>
     </div>
    </div>
   </div>}
  </div>
  <div className="restaurant-waitlist-card">
   <h2>Na fila agora</h2>
   {data.entries.length===0?<p className="restaurant-waitlist-empty">{data.enabled?'Ninguém esperando.':'A fila está fechada.'}</p>:
    <ol className="restaurant-waitlist-list">
     {data.entries.map((entry,index)=><li key={entry.id} className={entry.status==='CALLED'?'is-called':''}>
      <span className="restaurant-waitlist-pos" aria-hidden="true">{index+1}</span>
      <div className="restaurant-waitlist-who">
       <strong>{entry.name}</strong>
       <small><UsersRound size={14} aria-hidden="true"/> {entry.partySize} {entry.partySize===1?'pessoa':'pessoas'} · há {minutesSince(entry.createdAt,nowMs)} min
        {entry.status==='CALLED'&&<span className="restaurant-waitlist-tag">Chamado {entry.calledAt?`há ${minutesSince(entry.calledAt,nowMs)} min`:''}</span>}</small>
      </div>
      <div className="restaurant-waitlist-actions">
       <button type="button" className="btn small" onClick={()=>void act(entry,'call')} disabled={!!busy}><BellRing size={16}/> {entry.status==='CALLED'?'Chamar de novo':'Chamar'}</button>
       {entry.whatsappUrl&&<a className="btn secondary small" href={entry.whatsappUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"><MessageCircle size={16}/> WhatsApp</a>}
       <button type="button" className="btn secondary small" onClick={()=>void act(entry,'seat')} disabled={!!busy}><Check size={16}/> Sentou</button>
       <button type="button" className="btn secondary small" onClick={()=>void act(entry,'remove')} disabled={!!busy} aria-label={`Remover ${entry.name}`}><UserX size={16}/></button>
      </div>
     </li>)}
    </ol>}
  </div>
 </section>;
}
