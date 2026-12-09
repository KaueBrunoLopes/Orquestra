import {useEffect,useState,type FormEvent} from 'react';
import {Gift,RefreshCcw,Save,Plus,Trash2,FileText,Check,Search,X,UserCheck} from 'lucide-react';
import {api,ApiError,humanError} from '../shared/api';
import {clubErrorText,clubRulesText,dateLabel,dateTimeLabel,moneyLabel,pointsLabel,type ClubRules} from './clubText';
import {ClubMessages} from './ClubMessages';
import {ClubDesk} from './ClubDesk';
import './club.css';

/** Aba "Clube de Benefícios" do /restaurante: regras, recompensas e clientes (decisões de 06/12/2026). */
type Settings=ClubRules&{active:boolean};
type Reward={id:string;name:string;description:string;pointsCost:number;active:boolean;revision:number};
type Overview={settings:Settings;configured:boolean;revision:number;rulesVersion:number;staffEnabled:boolean;joinAvailable:boolean;keyConfigured:boolean;
 rewards:Reward[];stats:{members:number;pointsInCirculation:number;pointsEarned30d:number;redemptions30d:number};csrfToken:string};
type Member={id:string;name:string;phoneMasked:string;balance:number;joinedAt:string;lastActivityAt:string;joinedVia:'CUSTOMER'|'STAFF'};
type Summary={balance:number;expiringSoon:{points:number;date:string|null};visitedToday:boolean;redeemedToday:boolean;joinedAt:string};
export type Entry={id:string;kind:string;canReverse?:boolean;label:string;delta:number;occurredAt:string;rewardName:string|null;amountCents:number|null;reference:string|null;actorName:string;reason:string|null;reversed?:boolean};
type RewardForm={name:string;description:string;pointsCost:string;active:boolean};
const emptyReward:RewardForm={name:'',description:'',pointsCost:'',active:true};

function message(e:unknown){
 if(e instanceof ApiError)return clubErrorText[e.code]||humanError(e);
 return humanError(e);
}

export function RestaurantClub(){
 const [data,setData]=useState<Overview|null>(null),[form,setForm]=useState<Settings|null>(null);
 const [members,setMembers]=useState<{list:Member[];page:number;hasMore:boolean;query?:string;truncated?:boolean}|null>(null);
 const [query,setQuery]=useState(''),[summary,setSummary]=useState<Summary|null>(null);
 const [rewardForm,setRewardForm]=useState<RewardForm>(emptyReward),[editing,setEditing]=useState<Reward|null>(null);
 const [openMember,setOpenMember]=useState<string|null>(null),[history,setHistory]=useState<Entry[]>([]);
 const [deleting,setDeleting]=useState<Member|null>(null),[deleteReason,setDeleteReason]=useState('');
 const [deskOpen,setDeskOpen]=useState(false);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');

 const send=(path:string,method:string,body:unknown)=>{
  if(!data)throw new Error('Clube ainda carregando');
  return api(path,{method,headers:{'X-CSRF-Token':data.csrfToken},body:JSON.stringify(body)});
 };
 async function loadMembers(page=0){
  try{const r=await api<{members:Member[];page:number;hasMore:boolean}>(`/restaurant/club/members?page=${page}`);setMembers({list:r.members,page:r.page,hasMore:r.hasMore});setOpenMember(null);}
  catch(e){setMembers(null);if(!(e instanceof ApiError&&e.code==='CUSTOMER_DATA_KEY_UNAVAILABLE'))setError(message(e));}
 }
 async function load(){
  setLoading(true);setError('');
  try{const r=await api<Overview>('/restaurant/club');setData(r);setForm(r.settings);setOpenMember(null);await loadMembers(0);}
  catch(e){setError(message(e));}
  finally{setLoading(false);}
 }
 useEffect(()=>{void load();},[]);
 async function run(fn:()=>Promise<void>){
  if(busy)return;setBusy(true);setError('');setNotice('');
  try{await fn();}catch(e){setError(message(e));}finally{setBusy(false);}
 }
 const saveSettings=(e:FormEvent)=>{e.preventDefault();if(!form||!data)return;void run(async()=>{
  const r=await send('/restaurant/club/settings','PUT',{...form,revision:data.revision}) as {settings:Settings;revision:number;rulesVersion:number};
  setData({...data,settings:r.settings,revision:r.revision,rulesVersion:r.rulesVersion,configured:true});setForm(r.settings);
  setNotice(r.settings.active?'Regras salvas. O Clube está ligado.':'Regras salvas. O Clube está pausado: ninguém ganha nem troca pontos até você ligar.');
 });};
 const saveReward=(e:FormEvent)=>{e.preventDefault();void run(async()=>{
  const body={name:rewardForm.name,description:rewardForm.description,pointsCost:Number.parseInt(rewardForm.pointsCost,10),active:rewardForm.active};
  if(editing)await send('/restaurant/club/rewards/'+editing.id,'PUT',{...body,revision:editing.revision});
  else await send('/restaurant/club/rewards','POST',body);
  setRewardForm(emptyReward);setEditing(null);
  const r=await api<Overview>('/restaurant/club');setData(r);
  setNotice(editing?'Recompensa atualizada. Resgates já feitos não mudam.':'Recompensa criada.');
 });};
 const toggleFile=(m:Member)=>{
  if(openMember===m.id){setOpenMember(null);return;}
  void run(async()=>{const r=await api<{history:Entry[];summary:Summary}>(`/restaurant/club/members/${m.id}`);setHistory(r.history);setSummary(r.summary);setOpenMember(m.id);});
 };
 // Busca por nome ou parte do WhatsApp (o servidor abre os cadastros cifrados e devolve só os que batem).
 const search=(e:FormEvent)=>{e.preventDefault();const q=query.trim();if(!q){void run(()=>loadMembers(0));return;}void run(async()=>{
  const r=await api<{members:Member[];query:string;truncated:boolean}>(`/restaurant/club/members?q=${encodeURIComponent(q)}`);
  setMembers({list:r.members,page:0,hasMore:false,query:r.query,truncated:r.truncated});setOpenMember(null);
 });};
 const clearSearch=()=>{setQuery('');void run(()=>loadMembers(0));};
 const confirmDelete=(e:FormEvent)=>{e.preventDefault();if(!deleting)return;void run(async()=>{
  await send(`/restaurant/club/members/${deleting.id}/delete`,'POST',{confirm:true,reason:deleteReason});
  setDeleting(null);setDeleteReason('');await loadMembers(members?.page??0);
  const r=await api<Overview>('/restaurant/club');setData(r);
  setNotice('Cadastro apagado. Nome e WhatsApp foram removidos e os pontos foram encerrados.');
 });};

 const set=<K extends keyof Settings>(k:K,v:Settings[K])=>setForm(f=>f?{...f,[k]:v}:f);
 const num=(v:string)=>Number.parseInt(v,10)||0;
 return <section className="club-panel" aria-labelledby="club-title">
  <header className="club-header">
   <div><div className="restaurant-eyebrow">FIDELIDADE</div><h2 id="club-title"><Gift size={20}/> Clube de Benefícios</h2>
    <p>Seus clientes juntam pontos a cada compra ou visita e trocam por recompensas que você escolhe. A equipe lança e confirma pelo /equipe ou aqui em "Atender cliente", sempre com o PIN de cada um.</p></div>
   <button type="button" className="btn secondary small" disabled={loading||busy} onClick={()=>void load()}><RefreshCcw size={15}/> Atualizar</button>
  </header>
  {error&&<p className="notice error" role="alert">{error}</p>}
  {notice&&<p className="notice success" role="status"><Check size={16}/> {notice}</p>}
  {loading&&!data&&<p role="status">Carregando o Clube…</p>}
  {data&&form&&<>
   {!data.keyConfigured&&<p className="notice warning">A chave de proteção dos dados dos clientes não está configurada no servidor. Fale com a TOORU antes de ligar o Clube.</p>}
   {data.keyConfigured&&!data.joinAvailable&&<p className="notice warning">Neste ambiente o cadastro de novos clientes ainda não foi liberado pela TOORU. Consultas e pontos de quem já está no Clube funcionam.</p>}
   {!data.settings.active&&<p className="notice warning">O Clube está pausado: os clientes não veem o Clube no NFC e a equipe não lança pontos. Marque "Clube ligado" e salve as regras para voltar.</p>}
   {!data.staffEnabled&&<p className="notice warning">O módulo Equipe individual precisa estar ligado para a equipe lançar pontos.</p>}
   <div className="club-stats">
    <div className="club-stat"><strong>{data.stats.members.toLocaleString('pt-BR')}</strong><span>Clientes no Clube</span></div>
    <div className="club-stat"><strong>{data.stats.pointsInCirculation.toLocaleString('pt-BR')}</strong><span>Pontos guardados pelos clientes</span></div>
    <div className="club-stat"><strong>{data.stats.pointsEarned30d.toLocaleString('pt-BR')}</strong><span>Pontos dados em 30 dias</span></div>
    <div className="club-stat"><strong>{data.stats.redemptions30d.toLocaleString('pt-BR')}</strong><span>Recompensas trocadas em 30 dias</span></div>
   </div>
   {data.staffEnabled&&data.settings.active&&(deskOpen?<ClubDesk csrfToken={data.csrfToken} onClose={()=>{setDeskOpen(false);void load();}}/>
    :<div className="club-desk-cta">
     <div><strong><UserCheck size={18}/> Atender cliente</strong><span>Lançar pontos, trocar recompensa e, na gerência, desfazer. Pede o PIN de quem está atendendo.</span></div>
     <button type="button" className="btn" disabled={busy} onClick={()=>setDeskOpen(true)}><UserCheck size={16}/> Atender cliente</button>
    </div>)}
   <div className="club-card" aria-labelledby="club-members-title">
    <h3 id="club-members-title">Clientes do Clube</h3>
    {members&&<form className="club-member-search" role="search" onSubmit={search}>
     <label>Buscar por nome ou WhatsApp<input type="search" autoComplete="off" maxLength={60} value={query} placeholder="Ex.: Ana ou 7777" onChange={e=>setQuery(e.target.value)}/></label>
     <button className="btn" type="submit" disabled={busy}><Search size={16}/> Buscar</button>
     {members.query&&<button type="button" className="btn secondary" disabled={busy} onClick={clearSearch}><X size={16}/> Limpar</button>}
    </form>}
    {members?.query&&<p className="club-search-result" role="status">{members.list.length?`${members.list.length} ${members.list.length===1?'cliente encontrado':'clientes encontrados'} para "${members.query}"${members.truncated?'. Mostrando os 50 primeiros: refine a busca.':'.'}`:`Ninguém encontrado para "${members.query}".`}</p>}
    {!members?<p className="hint">A lista aparece quando a chave de proteção dos dados estiver configurada.</p>:members.list.length?<ul className="club-members">{members.list.map(m=><li key={m.id}>
     <div className="club-member-line">
      <div><strong>{m.name}</strong><small>WhatsApp {m.phoneMasked} · desde {dateLabel(m.joinedAt)} · {m.joinedVia==='STAFF'?'cadastrado pela equipe':'entrou pelo NFC'}</small></div>
      <span className="club-points">{pointsLabel(m.balance)}</span>
      <div className="club-actions">
       <button type="button" className="btn secondary small" aria-expanded={openMember===m.id} disabled={busy} onClick={()=>toggleFile(m)}><FileText size={15}/> {openMember===m.id?'Fechar ficha':'Ver ficha'}</button>
       <button type="button" className="btn secondary small club-danger" disabled={busy} onClick={()=>{setDeleting(m);setDeleteReason('');}}><Trash2 size={15}/> Apagar</button>
      </div>
     </div>
     {deleting?.id===m.id&&<form className="club-delete" onSubmit={confirmDelete}>
      <p>Apagar o cadastro de <strong>{m.name}</strong>? Nome e WhatsApp são removidos e {pointsLabel(m.balance)} deixam de valer. Não dá para desfazer.</p>
      <label>Motivo<input required minLength={3} maxLength={200} value={deleteReason} placeholder="Exemplo: pedido do cliente" onChange={e=>setDeleteReason(e.target.value)}/></label>
      <div className="club-actions"><button className="btn club-danger-solid" type="submit" disabled={busy}>Apagar cadastro</button><button type="button" className="btn secondary" disabled={busy} onClick={()=>setDeleting(null)}>Cancelar</button></div>
     </form>}
     {openMember===m.id&&<div className="club-member-file" aria-label={'Ficha de '+m.name}>
      {summary&&<div className="club-file-stats">
       <div><strong>{pointsLabel(summary.balance)}</strong><span>Saldo para usar</span></div>
       <div><strong>{summary.expiringSoon.points>0&&summary.expiringSoon.date?pointsLabel(summary.expiringSoon.points):'Nenhum'}</strong><span>{summary.expiringSoon.points>0&&summary.expiringSoon.date?'vencem em '+dateLabel(summary.expiringSoon.date):'ponto vencendo em 30 dias'}</span></div>
       <div><strong>{dateLabel(m.joinedAt)}</strong><span>No Clube desde</span></div>
       <div><strong>{dateLabel(m.lastActivityAt)}</strong><span>Último movimento</span></div>
      </div>}
      <ClubMessages path={`/restaurant/club/members/${m.id}/message`} csrfToken={data.csrfToken} disabled={busy}/>
      <h4 className="club-file-title">Histórico</h4>
      <HistoryList entries={history}/>
     </div>}
    </li>)}</ul>:members.query?null:<p className="hint">Ninguém entrou no Clube ainda.</p>}
    {members&&(members.page>0||members.hasMore)&&<div className="club-actions">
     <button type="button" className="btn secondary small" disabled={busy||members.page===0} onClick={()=>void run(()=>loadMembers(members.page-1))}>Anteriores</button>
     <button type="button" className="btn secondary small" disabled={busy||!members.hasMore} onClick={()=>void run(()=>loadMembers(members.page+1))}>Próximos</button>
    </div>}
   </div>
   <div className="club-grid">
    <form className="club-card" onSubmit={saveSettings} aria-labelledby="club-rules-title">
     <h3 id="club-rules-title">Regras</h3>
     <label className="club-toggle"><input type="checkbox" checked={form.active} onChange={e=>set('active',e.target.checked)}/> Clube ligado</label>
     <p className="hint">Pausar não apaga nada: os saldos ficam guardados e os pontos continuam com a mesma validade.</p>
     <label>Nome do Clube<input value={form.programName} maxLength={60} minLength={3} required onChange={e=>set('programName',e.target.value)}/></label>
     <label>Como o cliente ganha pontos
      <select value={form.earnMode} onChange={e=>set('earnMode',e.target.value as Settings['earnMode'])}>
       <option value="AMOUNT">Pelo valor gasto (recomendado)</option><option value="VISIT">Por visita</option><option value="BOTH">Valor gasto ou visita</option>
      </select></label>
     <div className="club-row">
      {form.earnMode!=='VISIT'&&<label>Pontos por R$ 1,00<input type="number" inputMode="numeric" min={1} max={100} required value={form.pointsPerReal} onChange={e=>set('pointsPerReal',num(e.target.value))}/></label>}
      {form.earnMode!=='AMOUNT'&&<label>Pontos por visita<input type="number" inputMode="numeric" min={1} max={10000} required value={form.visitPoints} onChange={e=>set('visitPoints',num(e.target.value))}/></label>}
      <label>Validade (meses)<input type="number" inputMode="numeric" min={1} max={60} required value={form.validityMonths} onChange={e=>set('validityMonths',num(e.target.value))}/></label>
     </div>
     <label>Observação no regulamento (opcional)<textarea maxLength={600} rows={3} value={form.rulesNote} placeholder="Exemplo: recompensas válidas só no salão." onChange={e=>set('rulesNote',e.target.value)}/></label>
     <details className="club-rules-preview"><summary>Ver o regulamento que o cliente lê</summary><ol>{clubRulesText(form).map((t,i)=><li key={i}>{t}</li>)}</ol></details>
     {data.configured&&<p className="hint">Mudanças em pontos, visita ou validade só valem para os próximos lançamentos.</p>}
     <button className="btn" type="submit" disabled={busy}><Save size={16}/> Salvar regras</button>
    </form>
    <div className="club-card" aria-labelledby="club-rewards-title">
     <h3 id="club-rewards-title">Recompensas</h3>
     {data.rewards.length?<ul className="club-list">{data.rewards.map(r=><li key={r.id} className={r.active?'':'is-off'}>
      <div><strong>{r.name}</strong>{r.description&&<small>{r.description}</small>}</div>
      <span className="club-points">{pointsLabel(r.pointsCost)}{!r.active&&' · desativada'}</span>
      <button type="button" className="btn secondary small" disabled={busy} onClick={()=>{setEditing(r);setRewardForm({name:r.name,description:r.description,pointsCost:String(r.pointsCost),active:r.active});}}>Editar</button>
     </li>)}</ul>:<p className="hint">Nenhuma recompensa ainda. Crie a primeira abaixo (exemplo: "Sobremesa grátis", 100 pontos).</p>}
     <form className="club-reward-form" onSubmit={saveReward}>
      <h4>{editing?'Editar recompensa':'Nova recompensa'}</h4>
      <label>Nome<input required minLength={2} maxLength={60} value={rewardForm.name} onChange={e=>setRewardForm(f=>({...f,name:e.target.value}))}/></label>
      <label>Descrição (opcional)<input maxLength={200} value={rewardForm.description} onChange={e=>setRewardForm(f=>({...f,description:e.target.value}))}/></label>
      <div className="club-row">
       <label>Pontos necessários<input type="number" inputMode="numeric" min={1} max={1000000} required value={rewardForm.pointsCost} onChange={e=>setRewardForm(f=>({...f,pointsCost:e.target.value}))}/></label>
       <label className="club-toggle"><input type="checkbox" checked={rewardForm.active} onChange={e=>setRewardForm(f=>({...f,active:e.target.checked}))}/> Disponível</label>
      </div>
      <div className="club-actions">
       <button className="btn" type="submit" disabled={busy}>{editing?<><Save size={16}/> Salvar</>:<><Plus size={16}/> Criar recompensa</>}</button>
       {editing&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>{setEditing(null);setRewardForm(emptyReward);}}>Cancelar</button>}
      </div>
     </form>
    </div>
   </div>
  </>}
 </section>;
}

export function HistoryList({entries,onReverse,busy}:{entries:Entry[];onReverse?:(e:Entry)=>void;busy?:boolean}){
 if(!entries.length)return <p className="hint">Sem lançamentos ainda.</p>;
 return <ul className="club-history">{entries.map(e=><li key={e.id} className={e.reversed?'is-off':''}>
  <div><strong>{e.label}{e.rewardName?': '+e.rewardName:''}</strong>
   <small>{dateTimeLabel(e.occurredAt)} · {e.actorName}{e.amountCents!=null?' · '+moneyLabel(e.amountCents):''}{e.reference?' · comanda '+e.reference:''}{e.reason?' · '+e.reason:''}{e.reversed?' · desfeito':''}</small></div>
  <span className={'club-delta '+(e.delta>=0?'up':'down')}>{e.delta>0?'+':''}{e.delta.toLocaleString('pt-BR')}</span>
  {onReverse&&e.canReverse&&<button type="button" className="btn secondary small" disabled={busy} onClick={()=>onReverse(e)}>Desfazer</button>}
 </li>)}</ul>;
}
