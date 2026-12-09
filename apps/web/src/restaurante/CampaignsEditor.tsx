import {useEffect,useState,type FormEvent} from 'react';
import {Check,Megaphone,Plus,RefreshCcw,Trash2} from 'lucide-react';
import {api,humanError} from '../shared/api';
import './campaignsEditor.css';
import {askConfirm} from '../shared/confirmDialog';

/** Campanhas da página do cliente (E6, 06/12/2026): aparecem no NFC só nos dias, horários e mesas escolhidos.
 * "Quero aproveitar" avisa a equipe como um chamado; o restaurante aplica a oferta no próprio caixa. */
export type Campaign={id:string;enabled:boolean;title:string;text:string;photoUrl?:string;days:number[];start:string;end:string;tables:string[];interest:boolean};
type Response={campaigns:Campaign[];version:number;interestThisMonth:Record<string,number>};
const DAYS=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
const LIMIT=6;
const blank=():Campaign=>({id:'cmp_'+crypto.randomUUID().replace(/-/g,'').slice(0,20),enabled:false,title:'',text:'',days:[1,2,3,4,5],start:'11:00',end:'15:00',tables:[],interest:true});
/** Campos vazios opcionais não vão para o servidor; mesas digitadas separadas por vírgula. */
const clean=(list:Campaign[])=>list.map(({photoUrl,...c})=>({...c,title:c.title.trim(),text:c.text.trim(),tables:c.tables.map(t=>t.trim()).filter(Boolean),...(photoUrl?.trim()?{photoUrl:photoUrl.trim()}:{})}));
export function CampaignsEditor({onDirtyChange,tableLabels=[]}:{onDirtyChange:(dirty:boolean)=>void;tableLabels?:string[]}){
 const [items,setItems]=useState<Campaign[]>([]),[saved,setSaved]=useState<Campaign[]>([]),[version,setVersion]=useState(0);
 const [counts,setCounts]=useState<Record<string,number>>({}),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false);
 const [error,setError]=useState(''),[message,setMessage]=useState('');
 const [tablesText,setTablesText]=useState<Record<string,string>>({});
 const dirty=JSON.stringify(clean(items))!==JSON.stringify(saved);
 useEffect(()=>{onDirtyChange(dirty);},[dirty,onDirtyChange]);
 useEffect(()=>()=>onDirtyChange(false),[onDirtyChange]);
 const apply=(r:Response)=>{setItems(r.campaigns);setSaved(r.campaigns);setVersion(r.version);setCounts(r.interestThisMonth||{});setTablesText(Object.fromEntries(r.campaigns.map(c=>[c.id,c.tables.join(', ')])));};
 const load=async()=>{
  if(dirty&&!await askConfirm('Descartar alterações não salvas e carregar as campanhas atuais?'))return;
  setLoading(true);setError('');setMessage('');
  try{apply(await api<Response>('/restaurant/campaigns'));}catch(e){setError(humanError(e));}finally{setLoading(false);}
 };
 useEffect(()=>{let alive=true;void api<Response>('/restaurant/campaigns').then(r=>{if(alive)apply(r);}).catch(e=>{if(alive)setError(humanError(e));}).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;};},[]);
 const change=(id:string,fields:Partial<Campaign>)=>setItems(list=>list.map(c=>c.id===id?{...c,...fields}:c));
 const toggleDay=(c:Campaign,d:number)=>change(c.id,{days:c.days.includes(d)?c.days.filter(x=>x!==d):[...c.days,d].sort((a,b)=>a-b)});
 const save=async(e:FormEvent)=>{
  e.preventDefault();if(!dirty||saving)return;
  setSaving(true);setError('');setMessage('');
  try{const r=await api<{campaigns:Campaign[];version:number}>('/restaurant/campaigns',{method:'PUT',body:JSON.stringify({campaigns:clean(items),version})});
   apply({...r,interestThisMonth:counts});setMessage('Campanhas salvas. As ativas aparecem na página do cliente no dia e horário escolhidos.');}
  catch(e){setError(humanError(e));}finally{setSaving(false);}
 };
 if(loading)return <section className="restaurant-campaigns" role="status" aria-label="Carregando campanhas"><div className="restaurant-shimmer heading"/><div className="restaurant-shimmer kpi"/></section>;
 return <form className="restaurant-campaigns" onSubmit={e=>void save(e)}>
  <div className="restaurant-guest-heading">
   <div><div className="restaurant-eyebrow">VENDAS</div><h2>Campanhas</h2>
    <p>Mostre uma oferta ou novidade na página do cliente só nos dias, horários e mesas que você escolher. Quando o cliente toca em “Quero aproveitar”, a equipe recebe um chamado.</p></div>
   <button type="button" className="btn secondary small" disabled={saving} onClick={()=>void load()}><RefreshCcw size={16}/> Recarregar</button>
  </div>
  {error&&<div className="notice error" role="alert">{error}</div>}
  {message&&<div className="notice success" role="status"><Check size={16}/>{message}</div>}
  {!items.length&&<div className="restaurant-campaigns-empty"><Megaphone size={26}/><p>Nenhuma campanha ainda. Exemplo: “Happy hour: chope em dobro” de segunda a sexta, das 17h às 19h.</p></div>}
  <div className="restaurant-campaign-list">
   {items.map(c=><fieldset className="restaurant-campaign" key={c.id}>
    <legend>{c.title.trim()||'Nova campanha'}</legend>
    <div className="restaurant-campaign-top">
     <label className="restaurant-quick-enable"><input type="checkbox" checked={c.enabled} onChange={e=>change(c.id,{enabled:e.target.checked})}/><span>Ativa</span></label>
     <span className="restaurant-campaign-count">{counts[c.id]?`${counts[c.id]} pedido(s) de “Quero aproveitar” neste mês`:'Nenhum pedido neste mês'}</span>
     <button type="button" className="restaurant-campaign-remove" onClick={()=>setItems(l=>l.filter(x=>x.id!==c.id))} aria-label={'Remover campanha '+(c.title||'nova')}><Trash2 size={17}/></button>
    </div>
    <label>Título<input maxLength={60} value={c.title} onChange={e=>change(c.id,{title:e.target.value})} placeholder="Ex.: Happy hour: chope em dobro"/></label>
    <label>Texto (opcional)<textarea maxLength={160} rows={2} value={c.text} onChange={e=>change(c.id,{text:e.target.value})} placeholder="Ex.: Peça ao garçom. Válido para consumo no local."/></label>
    <label>Link da foto (opcional)<input type="url" inputMode="url" maxLength={500} value={c.photoUrl??''} onChange={e=>change(c.id,{photoUrl:e.target.value})} placeholder="https://"/></label>
    <div className="restaurant-campaign-days" role="group" aria-label={'Dias da campanha '+(c.title||'nova')}>
     {DAYS.map((d,i)=><button type="button" key={d} className={c.days.includes(i)?'is-on':''} aria-pressed={c.days.includes(i)} onClick={()=>toggleDay(c,i)}>{d}</button>)}
    </div>
    <div className="restaurant-campaign-hours">
     <label>Começa<input type="time" value={c.start} onChange={e=>change(c.id,{start:e.target.value})}/></label>
     <label>Termina<input type="time" value={c.end} onChange={e=>change(c.id,{end:e.target.value})}/></label>
    </div>
    {tableLabels.length>0?(()=>{
     // UX7 (07/12/2026): mesas escolhidas tocando nelas. Nenhuma marcada = todas as mesas. Nome antigo que não existe mais continua visível para poder tirar.
     const labels=[...tableLabels,...c.tables.filter(t=>!tableLabels.includes(t))];
     const toggleTable=(label:string)=>change(c.id,{tables:c.tables.includes(label)?c.tables.filter(t=>t!==label):[...c.tables,label]});
     return <div className="restaurant-campaign-tables" role="group" aria-label={'Mesas da campanha '+(c.title||'nova')}>
      <span className="restaurant-campaign-tables-title">Mesas <small>{c.tables.length?`${c.tables.length} escolhida${c.tables.length>1?'s':''}`:'todas'}</small></span>
      <div className="restaurant-campaign-days">
       <button type="button" className={c.tables.length===0?'is-on':''} aria-pressed={c.tables.length===0} onClick={()=>change(c.id,{tables:[]})}>Todas</button>
       {labels.map(label=><button type="button" key={label} className={c.tables.includes(label)?'is-on':''} aria-pressed={c.tables.includes(label)} onClick={()=>toggleTable(label)}>{label}</button>)}
      </div>
     </div>;
    })():
    <label>Mesas (opcional, separadas por vírgula; vazio = todas)<input value={tablesText[c.id]??''} placeholder="Ex.: 01, 02, Varanda"
     onChange={e=>{const v=e.target.value;setTablesText(t=>({...t,[c.id]:v}));change(c.id,{tables:v.split(',').map(x=>x.trim()).filter(Boolean)});}}/></label>}
    <label className="restaurant-quick-enable"><input type="checkbox" checked={c.interest} onChange={e=>change(c.id,{interest:e.target.checked})}/><span>Mostrar botão “Quero aproveitar”</span></label>
   </fieldset>)}
  </div>
  <button type="button" className="restaurant-quick-add" disabled={items.length>=LIMIT} onClick={()=>setItems(l=>[...l,blank()])}><Plus size={17}/> Adicionar campanha</button>
  <p className="restaurant-quick-warning">Até {LIMIT} campanhas. A página do cliente mostra no máximo 3 ao mesmo tempo, na ordem desta lista. Horário no fuso do restaurante; para a madrugada, crie duas campanhas (até 23:59 e a partir de 00:00).</p>
  <div className="restaurant-guest-form-footer">
   <span>Alterações salvas valem para todas as mesas deste restaurante.</span>
   <button type="submit" className="btn" disabled={saving||!dirty}>{saving?'Salvando…':dirty?'Salvar campanhas':'Campanhas salvas'}</button>
  </div>
 </form>;
}
