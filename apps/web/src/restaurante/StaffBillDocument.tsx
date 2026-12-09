import {useEffect,useRef,useState} from 'react';
import {createPortal,flushSync} from 'react-dom';
import {api,ApiError,humanError} from '../shared/api';
import './StaffBillDocument.css';
type Kind='prebill'|'receipt';
type DocumentData={id:string;kind:Kind;revision:number;closedAt:string|null;tableLabel:string;serviceKind?:'TABLE'|'COUNTER';restaurantName:string;timezone:string;generatedAt:string;grossCents:number;adjustmentsCents:number;serviceFeeCents?:number;generalDiscountCents?:number;adjustmentStale?:number;managerReleased?:number;paidCents:number;balanceCents:number;items:{id:string;name:string;quantity:number;unitCents:number;netCents:number;state:string;seatNumber:number|null;options:string}[];payments:{id:string;kind:string;amountCents:number;method:string|null;occurredAt:string}[]};
const money=(c:number)=>(c/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const methods:Record<string,string>={PIX:'Pix',CARD:'Cartão',CASH:'Dinheiro',OTHER:'Outro'};
const date=(at:string,tz:string)=>{try{return new Date(at).toLocaleString('pt-BR',{timeZone:tz});}catch{return new Date(at).toISOString();}};
const same=(a:DocumentData,b:DocumentData)=>JSON.stringify({...a,generatedAt:''})===JSON.stringify({...b,generatedAt:''});
export function StaffBillDocument({checkId,kind,disabled=false,secondCopy=false}:{checkId:string;kind:Kind;disabled?:boolean;secondCopy?:boolean}){
 const [data,setData]=useState<DocumentData|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[width,setWidth]=useState('80'),[notice,setNotice]=useState('');
 const dialog=useRef<HTMLDialogElement>(null),alive=useRef(true),lock=useRef(false),trigger=useRef<HTMLButtonElement>(null);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{if(data&&dialog.current&&!dialog.current.open)dialog.current.showModal();},[data]);
 const title=kind==='prebill'?'CONFERÊNCIA DE CONSUMO':'COMPROVANTE DE RECEBIMENTOS';
 async function load(print=false){
  if(lock.current||disabled)return;
  if(!navigator.onLine){setError('Sem conexão. Atualize a conta antes de imprimir.');return;}
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{
   const next=await api<DocumentData>('/vertice/finance/documents/'+kind+'/'+encodeURIComponent(checkId));
   if(!alive.current)return;
   if(next.id!==checkId||next.kind!==kind)throw new Error('document mismatch');
   if(kind==='prebill'&&next.adjustmentStale){setData(null);setError('A pré-conta não pode ser impressa: a taxa ou desconto foi calculado antes da alteração da comanda. Revise e confirme os novos valores no caixa.');return;}
   if(print&&data&&same(data,next)){
    flushSync(()=>setData(next));
    window.print();
    setNotice('Diálogo de impressão solicitado. Confira a saída na impressora.');
   }else{
    setData(next);
    if(print)setNotice('A conta mudou. Confira os valores atualizados antes de imprimir.');
   }
  }catch(e){if(alive.current){setData(null);setError(e instanceof ApiError&&e.status===404?'Conta indisponível ou encerrada. Atualize a lista.':e instanceof ApiError&&e.code==='DOCUMENT_TOO_LARGE'?'Conta muito extensa para impressão segura. Consulte o suporte.':humanError(e));}}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 function close(){if(lock.current)return;setData(null);setNotice('');requestAnimationFrame(()=>trigger.current?.focus());}
 const row=(label:string,value:number)=><div className="pdv-document-total"><span>{label}</span><strong>{money(value)}</strong></div>;
 return <div className="pdv-document-action">
 <button ref={trigger} type="button" className="btn secondary small" disabled={disabled||busy} onClick={()=>void load()}>{kind==='prebill'?'Imprimir pré-conta':secondCopy?'Comprovante / 2ª via':'Imprimir comprovante'}</button>
 {error&&<p role="alert">{error}</p>}
 {data&&createPortal(<dialog ref={dialog} className="pdv-document-layer" aria-label={title} onCancel={e=>{e.preventDefault();close();}}>
 <div className="pdv-document-controls"><strong>Prévia de impressão</strong><label>Papel<select value={width} onChange={e=>setWidth(e.target.value)} disabled={busy}><option value="58">Térmico 58 mm</option><option value="80">Térmico 80 mm</option><option value="A4">A4</option></select></label>
 <button type="button" className="btn secondary small" onClick={close} disabled={busy}>Fechar prévia</button><button type="button" className="btn" disabled={disabled||busy} onClick={()=>void load(true)}>Imprimir documento</button>
 {notice&&<p role="status">{notice}</p>}</div>
 <section className="pdv-document-paper" data-paper={width}>
 <header><h2>{data.restaurantName}</h2><h3>{title}</h3><strong>NÃO FISCAL</strong>{kind==='receipt'&&secondCopy&&<p>2ª VIA / CONSULTA DE RECEBIMENTOS</p>}<p>{data.serviceKind==='COUNTER'?data.tableLabel:'Mesa '+data.tableLabel} · {date(data.generatedAt,data.timezone)}</p><p>Comanda {data.id.slice(-12)} · revisão {data.revision}</p></header>
 <table><thead><tr><th>Item / quantidade</th><th>Valor</th></tr></thead><tbody>{data.items.map(i=><tr key={i.id}><td>{i.quantity} × {i.name}<small>{money(i.unitCents)} / un.{i.seatNumber?' · Cadeira '+i.seatNumber:''}</small>{i.options&&<small>{i.options}</small>}{i.state==='CANCELLED'?<small>{i.netCents>0?'Cancelado — cobrança mantida':'Cancelado — sem cobrança'}</small>:i.state==='AWAITING_APPROVAL'?<small>Aguardando aprovação</small>:i.state!=='READY'?<small>Produção pendente</small>:null}</td><td>{money(i.netCents)}</td></tr>)}</tbody></table>
 {row('Consumo bruto',data.grossCents)}{row('Descontos e ajustes dos itens',-(data.adjustmentsCents-(data.generalDiscountCents??0)))}{!!data.generalDiscountCents&&row('Desconto geral',-data.generalDiscountCents)}{!!data.serviceFeeCents&&row('Taxa de serviço',data.serviceFeeCents)}{row('Recebimentos líquidos',data.paidCents)}
 <div className="pdv-document-balance">{row(data.managerReleased?'Saldo registrado na liberação':'Saldo a pagar',data.balanceCents)}</div>
 {kind==='receipt'&&<><h4>Recebimentos registrados</h4>{data.payments.map(p=><div key={p.id} className="pdv-document-payment"><span>{p.kind==='PAYMENT_REVERSAL'?'Reversão · ':''}{methods[p.method??'']??'Outro'}<small>{date(p.occurredAt,data.timezone)}</small></span><strong>{money(p.kind==='PAYMENT_REVERSAL'?-p.amountCents:p.amountCents)}</strong></div>)}<p>{data.managerReleased?'Mesa liberada pela gerência sem quitação normal.':data.closedAt?'Conta encerrada.':data.balanceCents===0?'Saldo zerado; atendimento ainda aberto.':'Recebimento parcial; saldo em aberto.'}</p></>}
 {data.managerReleased&&!!data.adjustmentStale&&<p>Saldo provisório: taxa/desconto não revisados.</p>}
 <p className="pdv-document-footer">{kind==='prebill'?'Conferência de consumo. Não comprova pagamento.':'Registro de recebimento externo. Não é comprovante bancário ou fiscal.'}</p>
 </section></dialog>,document.body)}
 </div>;
}
