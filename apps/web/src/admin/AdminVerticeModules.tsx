import {useEffect,useRef,useState} from 'react';
import {CheckCircle2,CircleAlert,Lock} from 'lucide-react';
import {api,humanError} from '../shared/api';
import {MODULES,blockedReason,changeSummary,toggleModule,validDependencies,type ModuleFlags,type ModulesSnapshot} from './verticeModules';
import './adminSetup.css';
import {askConfirm} from '../shared/confirmDialog';

/** Recursos contratados — Vértice. UX 05/12/2026: cartões por módulo, dependências marcadas
 * automaticamente e motivo do bloqueio ao lado de cada um. Regras e auditoria seguem no servidor. */
export function AdminVerticeModules({restaurantId,active,onSaved}:{restaurantId:string;active:boolean;onSaved?:()=>void}){
 const [data,setData]=useState<ModulesSnapshot|null>(null),[draft,setDraft]=useState<ModuleFlags|null>(null),[reason,setReason]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const lock=useRef(false);
 const path='/admin/restaurants/'+encodeURIComponent(restaurantId)+'/vertice/modules';
 useEffect(()=>{
  if(!active)return;let alive=true;
  setData(null);setDraft(null);setReason('');setError('');setNotice('');
  void api<ModulesSnapshot>(path).then(r=>{if(alive){setData(r);setDraft(r.modules);}}).catch(e=>{if(alive)setError(humanError(e));});
  return()=>{alive=false;};
 },[active,path]);
 const changed=!!data&&!!draft&&MODULES.some(({key})=>data.modules[key]!==draft[key]);
 const dependencies=!!draft&&validDependencies(draft);
 const summary=data&&draft?changeSummary(data.modules,draft):{on:[],off:[]};
 const blockedOn=data&&draft?MODULES.filter(m=>!data.modules[m.key]&&draft[m.key]&&blockedReason(data,m.key)):[];
 async function save(){
  if(!active||!data||!draft||!changed||!dependencies||reason.trim().length<5||lock.current||!navigator.onLine)return;
  if(!await askConfirm('Confirmar alteração dos recursos contratados deste restaurante? Nenhuma cobrança é gerada.'))return;
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{const saved=await api<ModulesSnapshot>(path,{method:'PATCH',headers:{'X-CSRF-Token':data.csrfToken},body:JSON.stringify({modules:draft,revision:data.revision,reason:reason.trim()})});setData(saved);setDraft(saved.modules);setReason('');setNotice('Recursos atualizados.');onSaved?.();}
  catch(e){setError(humanError(e));}
  finally{lock.current=false;setBusy(false);}
 }
 const chip=(ok:boolean,yes:string,no:string)=><span className={'setup-chip '+(ok?'is-ok':'is-pending')}>{ok?<CheckCircle2 size={14} aria-hidden="true"/>:<CircleAlert size={14} aria-hidden="true"/>}{ok?yes:no}</span>;
 return <section className="panel admin-modules" aria-label="Recursos contratados">
  <p className="eyebrow">MÓDULOS OPCIONAIS</p>
  <h2>Recursos contratados</h2>
  <p>Ligue só o que o restaurante contratou. Tudo começa desligado e nada é cobrado automaticamente. Ao marcar um módulo, os que ele exige são marcados junto.</p>
  {error&&<p className="notice error" role="alert">{error}</p>}{notice&&<p className="notice success" role="status">{notice}</p>}
  {!data&&!error&&<p role="status">Carregando recursos…</p>}
  {data&&draft&&<>
   {/* UX7 (07/12/2026): visão única do que este restaurante tem, contratado ou não. */}
   <div className="admin-resources-overview" aria-label="Recursos deste restaurante">
    <strong>Recursos deste restaurante</strong>
    <p><span className="admin-resources-caption">Contratados com a TOORU:</span> {MODULES.filter(m=>data.modules[m.key]).map(m=>m.label).join(', ')||'nenhum ainda'}.</p>
    <p><span className="admin-resources-caption">Sempre incluídos</span> (o restaurante liga e ajusta no painel dele): Mesas e chamados, Solicitações rápidas, Campanhas, Informações aos clientes, Botões e avaliação, Satisfação, Fila de espera e Indicadores.</p>
   </div>
   <div className="setup-chips" aria-label="Pré-requisitos">
    {chip(data.keysReady,'Chaves da equipe configuradas','Chaves da equipe pendentes')}
    {chip(data.managerReady,'Gerente criado','Gerente pendente (Acessos)')}
    {chip(!data.occupied&&!data.openChecks,'Nenhuma mesa ocupada','Há mesas ocupadas ou comandas abertas')}
   </div>
   <fieldset disabled={busy} className="admin-module-list"><legend>Módulos</legend>
    {MODULES.map(m=>{
     const on=draft[m.key],was=data.modules[m.key],blocked=!was?blockedReason(data,m.key):null;
     return <label key={m.key} className={'admin-module-card'+(on?' is-on':'')+(blocked?' is-blocked':'')}>
      <input type="checkbox" checked={on} disabled={!on&&!!blocked} onChange={e=>setDraft(v=>v?toggleModule(v,m.key,e.target.checked):v)}/>
      <span className="admin-module-copy">
       <strong>{m.label}{was&&<span className="setup-chip is-ok">Ligado</span>}</strong>
       <small>{m.description}</small>
       {m.needs&&<small className="admin-module-needs">Precisa de: {m.needs}</small>}
       {blocked&&<small className="admin-module-blocked"><Lock size={13} aria-hidden="true"/> {blocked}</small>}
      </span>
     </label>;
    })}
   </fieldset>
   {!dependencies&&<p className="notice warning" role="status">Pedidos exigem cardápio, equipe e KDS; caixa exige pedidos, impressão exige KDS.</p>}
   {changed&&<p className="notice" role="status">{summary.on.length>0&&<>Vai ligar: <strong>{summary.on.join(', ')}</strong>. </>}{summary.off.length>0&&<>Vai desligar: <strong>{summary.off.join(', ')}</strong>.</>}{summary.off.some(l=>l==='Equipe individual')&&' Desligar a Equipe encerra todos os turnos.'}</p>}
   {blockedOn.length>0&&<p className="notice warning" role="status">{blockedOn.map(m=>m.label).join(', ')}: {blockedReason(data,blockedOn[0].key)}</p>}
   <label>Motivo da alteração (fica registrado na auditoria)<input maxLength={160} value={reason} onChange={e=>setReason(e.target.value)} disabled={busy} placeholder="Ex.: contrato do piloto assinado"/></label>
   <div className="inline-controls">
    <button type="button" className="btn small" disabled={busy||!changed||!dependencies||reason.trim().length<5||blockedOn.length>0} onClick={()=>void save()}>Salvar recursos</button>
    <button type="button" className="btn secondary small" disabled={busy||!changed} onClick={()=>{setDraft(data.modules);setReason('');}}>Descartar alterações</button>
    {changed&&reason.trim().length<5&&<small className="hint">Escreva o motivo (mínimo de 5 letras) para salvar.</small>}
   </div>
  </>}
 </section>;
}
