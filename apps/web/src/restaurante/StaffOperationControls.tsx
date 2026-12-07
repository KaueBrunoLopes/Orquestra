import {useEffect,useState} from 'react';
import {api,ApiError,humanError} from '../shared/api';
type Grant={role?:string;staffId?:string;permission:string;allowed:number};
type PermissionData={roles:string[];permissions:string[];defaults:Record<string,Record<string,boolean>>;grants:Grant[];overrides:Grant[];staff:{id:string;displayName:string;role:string;status:string}[];revision:number};
type Table={id:string;label:string;seatCount:number;revision:number;layout:{seat:number;x:number;y:number}[]};
const base='/vertice/operation/';
const roles:Record<string,string>={WAITER:'Garçom',KITCHEN:'Cozinha',CASHIER:'Caixa',MANAGER:'Gerência'};
const labels:Record<string,string>={VIEW_TABLES:'Consultar mesas',CREATE_ORDER:'Criar pedido',APPROVE_NFC:'Aprovar NFC',CANCEL_PREPARATION:'Cancelar preparo',VIEW_KDS:'Consultar cozinha',UPDATE_KDS:'Atualizar produção',TRANSFER_ITEMS:'Transferir itens',VIEW_BILL:'Consultar conta',REGISTER_PAYMENT:'Registrar pagamento',APPLY_DISCOUNT:'Aplicar desconto',APPLY_REFUND:'Estornar',PRINT_ORDER:'Imprimir',REPRINT_ORDER:'Reimprimir',EDIT_MENU:'Editar cardápio',MANAGE_STAFF:'Gerenciar equipe',CONFIGURE_OPERATION:'Configurar operação'};
const errorMessage=(e:unknown)=>e instanceof ApiError&&e.code==='SEAT_COUNT_CONFLICT_OR_CONSUMPTION'?'Há consumo em uma cadeira a remover ou a configuração mudou. Transfira o consumo e atualize.':e instanceof ApiError&&e.status===409?'A configuração mudou. Atualize antes de salvar.':humanError(e);
export function StaffPermissions({csrfToken,onChanged}:{csrfToken:string;onChanged:()=>void}){
 const [data,setData]=useState<PermissionData|null>(null),[scope,setScope]=useState('role'),[target,setTarget]=useState('WAITER'),[perm,setPerm]=useState('VIEW_TABLES'),[value,setValue]=useState('inherit'),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function load(){try{setData(await api<PermissionData>(base+'permissions'));}catch(e){setError(humanError(e));}}
 useEffect(()=>{void load();},[]);
 useEffect(()=>{const found=(scope==='role'?data?.grants.find(g=>g.role===target&&g.permission===perm):data?.overrides.find(g=>g.staffId===target&&g.permission===perm));setValue(found?found.allowed===1?'allow':'deny':'inherit');},[data,scope,target,perm]);
 async function save(){
  if(!data||busy||!target||!navigator.onLine)return;
  setBusy(true);setError('');
  try{await api(base+'permissions',{method:'PATCH',headers:{'content-type':'application/json','X-CSRF-Token':csrfToken},body:JSON.stringify({...(scope==='role'?{role:target}:{staffId:target}),permission:perm,allowed:value==='inherit'?null:value==='allow',revision:data.revision})});await load();onChanged();}
  catch(e){setError(errorMessage(e));}finally{setBusy(false);}
 }
 // UX7 (07/12/2026): tabela perfil × permissão; um toque troca entre permitido e bloqueado. Voltar ao padrão do perfil apaga a regra.
 const effective=(role:string,permission:string)=>{const g=data?.grants.find(x=>x.role===role&&x.permission===permission);return g?g.allowed===1:!!data?.defaults[role]?.[permission];};
 async function toggle(role:string,permission:string){
  if(!data||busy||!navigator.onLine)return;
  const next=!effective(role,permission),fallback=!!data.defaults[role]?.[permission];
  setBusy(true);setError('');
  try{await api(base+'permissions',{method:'PATCH',headers:{'content-type':'application/json','X-CSRF-Token':csrfToken},body:JSON.stringify({role,permission,allowed:next===fallback?null:next,revision:data.revision})});await load();onChanged();}
  catch(e){setError(errorMessage(e));}finally{setBusy(false);}
 }
 return <section><h2>Permissões da equipe</h2>{error&&<p role="alert">{error}</p>}<button className="btn secondary small" type="button" disabled={busy} onClick={()=>void load()}>Atualizar permissões</button>
 {data&&<p className="staff-perm-hint" id="staff-perm-hint">Toque para permitir ou bloquear. O ponto (•) marca o que é diferente do padrão do perfil.</p>}
 {data&&<div className="staff-perm-matrix-wrap"><table className="staff-perm-matrix" aria-describedby="staff-perm-hint">
  <thead><tr><th scope="col">Permissão</th>{data.roles.map(r=><th scope="col" key={r}>{roles[r]??r}</th>)}</tr></thead>
  <tbody>{data.permissions.map(perm=><tr key={perm}><th scope="row">{labels[perm]??perm}</th>{data.roles.map(r=>{const on=effective(r,perm),custom=data.grants.some(g=>g.role===r&&g.permission===perm);
   return <td key={r}><button type="button" className={on?'is-on':''} aria-pressed={on} disabled={busy} aria-label={`${labels[perm]??perm} para ${roles[r]??r}: ${on?'permitido':'bloqueado'}`} onClick={()=>void toggle(r,perm)}>{on?'Sim':'Não'}{custom?' •':''}</button></td>;})}</tr>)}</tbody>
 </table></div>}
 {data&&<details className="staff-perm-advanced"><summary>Mais opções (exceção para um funcionário)</summary><form onSubmit={e=>{e.preventDefault();void save();}}><fieldset disabled={busy}><label>Tipo de configuração<select value={scope} onChange={e=>{setScope(e.target.value);setTarget(e.target.value==='role'?'WAITER':data.staff[0]?.id??'');}}><option value="role">Por perfil</option><option value="staff">Exceção individual</option></select></label><label>Perfil ou funcionário<select value={target} required onChange={e=>setTarget(e.target.value)}>{scope==='role'?data.roles.map(r=><option key={r} value={r}>{roles[r]??r}</option>):data.staff.map(s=><option key={s.id} value={s.id}>{s.displayName} · {roles[s.role]}</option>)}</select></label><label>Permissão<select value={perm} onChange={e=>setPerm(e.target.value)}>{data.permissions.map(p=><option key={p} value={p}>{labels[p]??p}</option>)}</select></label><label>Regra<select value={value} onChange={e=>setValue(e.target.value)}><option value="inherit">Herdar padrão</option><option value="allow">Permitir</option><option value="deny">Negar</option></select></label><p>As regras obrigatórias de segurança prevalecem sobre as permissões personalizadas: gestão da equipe e configuração são só da gerência; pagamentos, descontos e estornos só de caixa e gerência.</p><button className="btn" disabled={!target}>Salvar permissão</button></fieldset></form></details>}
 </section>;
}
export function StaffSeats({csrfToken}:{csrfToken:string}){
 const [tables,setTables]=useState<Table[]>([]),[id,setId]=useState(''),[count,setCount]=useState(4),[reason,setReason]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[view,setView]=useState<'map'|'list'>('map');
 const selected=tables.find(t=>t.id===id);
 async function load(){try{setTables((await api<{tables:Table[]}>(base+'seats')).tables);}catch(e){setError(humanError(e));}}
 useEffect(()=>{void load();},[]);
 useEffect(()=>{if(selected)setCount(selected.seatCount);},[selected]);
 async function save(){if(!selected||busy||!navigator.onLine)return;setBusy(true);setError('');try{await api(base+'seats/'+encodeURIComponent(id),{method:'PATCH',headers:{'content-type':'application/json','X-CSRF-Token':csrfToken},body:JSON.stringify({seatCount:count,reason,revision:selected.revision})});setReason('');await load();}catch(e){setError(errorMessage(e));}finally{setBusy(false);}}
 return <section><h2>Cadeiras por mesa</h2>{error&&<p role="alert">{error}</p>}<button className="btn secondary small" type="button" disabled={busy} onClick={()=>void load()}>Atualizar mesas</button><label>Mesa para configuração<select value={id} onChange={e=>setId(e.target.value)}><option value="">Selecione</option>{tables.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
 {selected&&<><div className="inline-controls"><button type="button" className="btn secondary small" aria-pressed={view==='map'} onClick={()=>setView('map')}>Mapa</button><button type="button" className="btn secondary small" aria-pressed={view==='list'} onClick={()=>setView('list')}>Lista</button></div>
 {view==='map'?<div style={{position:'relative',width:'100%',maxWidth:340,aspectRatio:'1 / 1',margin:'16px auto'}} aria-label="Mapa das cadeiras atuais"><div style={{position:'absolute',inset:'24% 22%',border:'1px solid currentColor',borderRadius:'50%',display:'grid',placeItems:'center'}}>Mesa {selected.label}</div>{selected.layout.map(s=><span key={s.seat} style={{position:'absolute',left:s.x+'%',top:s.y+'%',transform:'translate(-50%,-50%)',fontSize:selected.seatCount>24?9:12}}>{s.seat}</span>)}</div>:<p>{selected.layout.map(s=>'Cadeira '+s.seat).join(' · ')}</p>}
 <form onSubmit={e=>{e.preventDefault();void save();}}><fieldset disabled={busy}><label>Quantidade de cadeiras<input type="number" required min={1} max={60} value={count} onChange={e=>setCount(Number(e.target.value))}/></label><label>Motivo da alteração<input value={reason} required minLength={2} maxLength={160} onChange={e=>setReason(e.target.value)}/></label><button className="btn" disabled={count===selected.seatCount}>Salvar cadeiras</button></fieldset></form></>}
 </section>;
}
