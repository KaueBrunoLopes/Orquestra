import {useEffect,useRef,useState} from 'react';
import {api,humanError,ApiError} from '../shared/api';
type Config={productId:string;revision:number;regularPriceCents:number;featured:boolean;kind:'PRODUCT'|'COMBO';offer:{id:string;priceCents:number;startsAt:string;endsAt:string}|null};
const localInput=(s:string)=>{const d=new Date(s);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
export function ProductPresentationEditor({productId,csrfToken,parseMoney}:{productId:string;csrfToken:string;parseMoney:(v:string)=>number|null}){
 const path='/restaurant/vertice/menu/products/'+productId+'/presentation';
 const [config,setConfig]=useState<Config|null>(null),[featured,setFeatured]=useState(false),[kind,setKind]=useState<'PRODUCT'|'COMBO'>('PRODUCT'),[enabled,setEnabled]=useState(false),[price,setPrice]=useState(''),[start,setStart]=useState(''),[end,setEnd]=useState('');
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[reload,setReload]=useState(0);const lock=useRef(false);
 const apply=(c:Config)=>{setConfig(c);setFeatured(c.featured);setKind(c.kind);setEnabled(!!c.offer);setPrice(c.offer?(c.offer.priceCents/100).toFixed(2):'');setStart(c.offer?localInput(c.offer.startsAt):'');setEnd(c.offer?localInput(c.offer.endsAt):'');};
 useEffect(()=>{let active=true;setConfig(null);setError('');setNotice('');void api<Config>(path).then(c=>{if(active)apply(c);}).catch(e=>{if(active)setError(humanError(e));});return()=>{active=false;};},[path,reload]);
 async function save(){
  if(!config||lock.current||!navigator.onLine)return;
  const amount=parseMoney(price),a=new Date(start),b=new Date(end);
  if(enabled&&(amount===null||amount>=config.regularPriceCents||!Number.isFinite(a.getTime())||!Number.isFinite(b.getTime())||a>=b)){setError('Informe preço promocional menor que o preço normal e período válido.');return;}
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{const next=await api<Config>(path,{method:'PATCH',headers:{'content-type':'application/json','X-CSRF-Token':csrfToken},body:JSON.stringify({revision:config.revision,featured,kind,offer:enabled?{priceCents:amount,startsAt:a.toISOString(),endsAt:b.toISOString()}:null})});apply(next);setNotice('Apresentação atualizada.');}
  catch(e){setError(e instanceof ApiError&&e.status===409?'O produto mudou. Recarregue as configurações.':humanError(e));}
  finally{lock.current=false;setBusy(false);}
 }
 return <section className="vertice-menu-form" aria-label="Destaque e promoção">
  <h3>Destaque, combo e promoção</h3><p>Combo: um produto com grupos obrigatórios de escolhas publicados. O conjunto segue para o setor do produto; os componentes não são pedidos separados.</p>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {config&&<fieldset disabled={busy} className="vm-option-group">
   <label className="vm-option-toggle"><input type="checkbox" checked={featured} onChange={e=>setFeatured(e.target.checked)}/> Destacar no cardápio</label>
   <label>Tipo de produto<select value={kind} onChange={e=>setKind(e.target.value as 'PRODUCT'|'COMBO')}><option value="PRODUCT">Produto</option><option value="COMBO">Combo</option></select></label>
   <label className="vm-option-toggle"><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/> Promoção programada</label>
   {enabled&&<><label>Preço promocional (R$)<input inputMode="decimal" value={price} onChange={e=>setPrice(e.target.value)}/></label><label>Início<input type="datetime-local" value={start} onChange={e=>setStart(e.target.value)}/></label><label>Fim<input type="datetime-local" value={end} onChange={e=>setEnd(e.target.value)}/></label><p>Horários do dispositivo ({Intl.DateTimeFormat().resolvedOptions().timeZone}). O servidor armazena os instantes em UTC. Uma oferta por produto, sem acumular descontos.</p></>}
   <button type="button" className="btn" disabled={busy} onClick={()=>void save()}>Salvar destaque e promoção</button>
  </fieldset>}
  <button type="button" className="btn secondary small" disabled={busy} onClick={()=>setReload(n=>n+1)}>Recarregar apresentação</button>
 </section>;
}
