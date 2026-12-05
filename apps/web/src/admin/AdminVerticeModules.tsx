import {useEffect,useRef,useState} from 'react';
import {api,humanError} from '../shared/api';
const entries=[['menu','Cardápio interno'],['staff','Equipe individual'],['orders','Pedidos e comandas'],['kds','Cozinha digital (KDS)'],['billing','Caixa avançado'],['manualPrint','Impressão manual']] as const;
type Flags=Record<typeof entries[number][0],boolean>;
type Snapshot={modules:Flags;revision:number;occupied:boolean;openChecks:boolean;managerReady:boolean;keysReady:boolean;csrfToken:string};
export function AdminVerticeModules({restaurantId,active}:{restaurantId:string;active:boolean}){
 const [data,setData]=useState<Snapshot|null>(null),[draft,setDraft]=useState<Flags|null>(null),[reason,setReason]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const lock=useRef(false);
 const path='/admin/restaurants/'+encodeURIComponent(restaurantId)+'/vertice/modules';
 useEffect(()=>{
  if(!active)return;let alive=true;
  setData(null);setDraft(null);setReason('');setError('');setNotice('');
  void api<Snapshot>(path).then(r=>{if(alive){setData(r);setDraft(r.modules);}}).catch(e=>{if(alive)setError(humanError(e));});
  return()=>{alive=false;};
 },[active,path]);
 const changed=!!data&&!!draft&&entries.some(([k])=>data.modules[k]!==draft[k]);
 const dependencies=!!draft&&(!draft.orders||draft.menu&&draft.staff&&draft.kds)&&(!draft.kds||draft.orders)&&(!draft.billing||draft.orders)&&(!draft.manualPrint||draft.kds);
 async function save(){
  if(!active||!data||!draft||!changed||!dependencies||reason.trim().length<5||lock.current||!navigator.onLine)return;
  if(!window.confirm('Confirmar alteração dos recursos contratados deste restaurante? Nenhuma cobrança é gerada.'))return;
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{const saved=await api<Snapshot>(path,{method:'PATCH',headers:{'X-CSRF-Token':data.csrfToken},body:JSON.stringify({modules:draft,revision:data.revision,reason:reason.trim()})});setData(saved);setDraft(saved.modules);setReason('');setNotice('Recursos atualizados.');}
  catch(e){setError(humanError(e));}
  finally{lock.current=false;setBusy(false);}
 }
 return <section className="panel" aria-label="Recursos contratados">
 <h2>Recursos contratados — Vértice</h2><p>Ativação individual por restaurante, sem contratação ou cobrança automática. Os novos recursos começam desligados.</p>
 {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {data&&draft&&<><p>Chaves de equipe: {data.keysReady?'configuradas':'pendentes'} · Gerente MFA e aparelho: {data.managerReady?'prontos':'pendentes'} · Ocupações abertas: {data.occupied||data.openChecks?'sim':'não'}</p>
 {!data.managerReady&&<p className="hint">Cardápio interno e Equipe individual podem ser ativados já. O gerente com MFA só é exigido para ligar Pedidos e comandas: ative a Equipe, cadastre o gerente em Painel do restaurante → Equipe e aparelhos e conclua o MFA em /equipe.</p>}
 <fieldset disabled={busy}><legend>Módulos</legend>{entries.map(([key,label])=><label key={key}><input type="checkbox" checked={draft[key]} onChange={e=>setDraft(v=>v?{...v,[key]:e.target.checked}:v)}/> {label}</label>)}</fieldset>
 {!dependencies&&<p role="status">Pedidos exigem cardápio, equipe e KDS; caixa exige pedidos, impressão exige KDS.</p>}
 <label>Motivo da alteração<input maxLength={160} value={reason} onChange={e=>setReason(e.target.value)} disabled={busy}/></label>
 <button type="button" className="btn small" disabled={busy||!changed||!dependencies||reason.trim().length<5} onClick={()=>void save()}>Salvar recursos</button>
 <button type="button" className="btn secondary small" disabled={busy} onClick={()=>{setDraft(data.modules);setReason('');}}>Descartar alterações</button></>}
 </section>;
}
