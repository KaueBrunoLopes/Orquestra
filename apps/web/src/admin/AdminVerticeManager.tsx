import {useEffect,useState,type FormEvent} from 'react';
import {KeyRound,Smartphone,UserPlus} from 'lucide-react';
import {api,humanError} from '../shared/api';
import {askConfirm} from '../shared/confirmDialog';

type Manager={id:string;displayName:string;role:'MANAGER';status:'ACTIVE'|'DISABLED';revision:number;locked:boolean};
type TeamSnapshot={staff:Manager[];restaurantSlug:string;csrfToken:string};
type Pairing={code:string;restaurantSlug:string;expiresAt:string;label:string};
const pinProps={type:'password',inputMode:'numeric' as const,autoComplete:'new-password',pattern:'[0-9]{6,8}',minLength:6,maxLength:8,required:true};

/** Gerente do restaurante (decisão do proprietário, 05/12/2026): a TOORU cria o login da gerência (nome + PIN),
 * sem autenticador, e gera o código de uso único do primeiro aparelho. O restante da equipe é cadastrado
 * pelo gerente no /equipe. O PIN nunca é exibido de volta: a TOORU entrega ao gerente pelo canal combinado. */
export function AdminVerticeManager({restaurantId,active,onChanged}:{restaurantId:string;active:boolean;onChanged?:()=>void}){
 const path='/admin/restaurants/'+encodeURIComponent(restaurantId)+'/vertice/';
 const [data,setData]=useState<TeamSnapshot|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [name,setName]=useState(''),[pin,setPin]=useState(''),[reset,setReset]=useState<Manager|null>(null),[newPin,setNewPin]=useState('');
 const [label,setLabel]=useState('Aparelho do gerente'),[pairing,setPairing]=useState<Pairing|null>(null);
 async function load(){setData(await api<TeamSnapshot>(path+'team'));}
 useEffect(()=>{if(!active)return;let alive=true;setError('');void api<TeamSnapshot>(path+'team').then(v=>{if(alive)setData(v);}).catch(e=>{if(alive)setError(humanError(e));});return()=>{alive=false;};},[restaurantId,active]);
 useEffect(()=>{if(!pairing)return;const t=window.setTimeout(()=>setPairing(null),Math.max(0,Date.parse(pairing.expiresAt)-Date.now()));return()=>window.clearTimeout(t);},[pairing]);
 async function run(fn:()=>Promise<void>){
  if(busy||!data)return;setBusy(true);setError('');setNotice('');
  try{await fn();}catch(e){setError(humanError(e));}finally{setBusy(false);}
 }
 const send=<T,>(sub:string,body:unknown,method='POST')=>api<T>(path+sub,{method,headers:{'X-CSRF-Token':data!.csrfToken},body:JSON.stringify(body)});
 function create(e:FormEvent){e.preventDefault();void run(async()=>{try{await send('team',{displayName:name.trim(),role:'MANAGER',pin});setNotice('Gerente criado. Entregue o PIN ao gerente e gere o código do aparelho abaixo.');setName('');}finally{setPin('');}await load();onChanged?.();});}
 const managers=data?.staff??[],activeManagers=managers.filter(m=>m.status==='ACTIVE');
 return <section className="panel admin-vertice-manager" aria-labelledby="admin-vertice-manager-title">
  <p className="eyebrow">EQUIPE · GERÊNCIA</p>
  <h2 id="admin-vertice-manager-title">Gerente do restaurante</h2>
  <p>O gerente entra no <strong>/equipe</strong> com o próprio PIN, sem autenticador. Lá ele cadastra garçons, cozinha e caixa e autoriza os aparelhos da equipe.</p>
  {error&&<p className="notice error" role="alert">{error}</p>}
  {notice&&<p className="notice success" role="status">{notice}</p>}
  {!data&&!error&&<p role="status">Carregando…</p>}
  {data&&<>
   <ol className="admin-manager-steps">
    <li className={activeManagers.length?'is-done':''}><strong>1. Criar o gerente</strong><span>Nome e um PIN de 6 a 8 números que só ele vai usar.</span></li>
    <li><strong>2. Autorizar o aparelho do gerente</strong><span>Gere o código abaixo e digite no /equipe do aparelho junto com o identificador <code>{data.restaurantSlug}</code>.</span></li>
    <li><strong>3. Entrar e cadastrar a equipe</strong><span>No /equipe, o gerente escolhe o próprio nome, digita o PIN e usa a seção Equipe.</span></li>
   </ol>
   {managers.length>0&&<ul className="admin-manager-list">{managers.map(m=><li key={m.id}>
    <span><strong>{m.displayName}</strong><small>{m.status==='ACTIVE'?'Ativo':'Desativado'}{m.locked?' · PIN bloqueado por tentativas':''}</small></span>
    <span className="tag-actions">
     <button type="button" className="btn secondary small" disabled={busy} onClick={()=>{setReset(m);setNewPin('');}}><KeyRound size={15} aria-hidden="true"/> Novo PIN</button>
     <button type="button" className="btn secondary small" disabled={busy} onClick={async()=>{const status=m.status==='ACTIVE'?'DISABLED':'ACTIVE';if(!await askConfirm(status==='DISABLED'?`Desativar ${m.displayName} e encerrar os turnos abertos?`:`Reativar ${m.displayName}?`))return;void run(async()=>{await send('team/'+m.id,{revision:m.revision,status},'PATCH');await load();onChanged?.();});}}>{m.status==='ACTIVE'?'Desativar':'Reativar'}</button>
    </span>
   </li>)}</ul>}
   {reset&&<form className="admin-manager-form" onSubmit={e=>{e.preventDefault();void run(async()=>{try{await send('team/'+reset.id+'/pin',{pin:newPin,revision:reset.revision});setNotice(`PIN de ${reset.displayName} redefinido. Os turnos abertos foram encerrados.`);setReset(null);}finally{setNewPin('');}await load();});}}>
    <fieldset disabled={busy}><legend>Novo PIN de {reset.displayName}</legend>
     <label>Novo PIN<input {...pinProps} value={newPin} onChange={e=>setNewPin(e.target.value)}/></label>
     <button className="btn small" type="submit">Salvar PIN</button> <button className="btn secondary small" type="button" onClick={()=>{setReset(null);setNewPin('');}}>Cancelar</button>
    </fieldset></form>}
   <form className="admin-manager-form" onSubmit={create}><fieldset disabled={busy}>
    <legend><UserPlus size={16} aria-hidden="true"/> {managers.length?'Adicionar outro gerente':'Criar o gerente'}</legend>
    <label>Nome do gerente<input value={name} onChange={e=>setName(e.target.value)} required minLength={2} maxLength={100} autoComplete="off"/></label>
    <label>PIN (6 a 8 números)<input {...pinProps} value={pin} onChange={e=>setPin(e.target.value)}/></label>
    <button className={'btn small'+(activeManagers.length?' secondary':'')} type="submit">Criar gerente</button>
   </fieldset></form>
   <form className="admin-manager-form" onSubmit={e=>{e.preventDefault();void run(async()=>{setPairing(null);setPairing(await send<Pairing>('pairings',{label:label.trim()}));});}}><fieldset disabled={busy||!activeManagers.length}>
    <legend><Smartphone size={16} aria-hidden="true"/> Código do aparelho</legend>
    <label>Nome do aparelho<input value={label} onChange={e=>setLabel(e.target.value)} required minLength={2} maxLength={80}/></label>
    <button className={'btn small'+(activeManagers.length?'':' secondary')} type="submit">Gerar código (10 minutos)</button>
    {!activeManagers.length&&<small className="hint">Crie o gerente primeiro.</small>}
   </fieldset></form>
   {pairing&&<div className="credential admin-manager-pairing" role="status">
    <p>No aparelho, abra <strong>/equipe</strong> e informe:</p>
    <p>Identificador do restaurante: <strong>{pairing.restaurantSlug}</strong></p>
    <p>Código: <strong className="admin-manager-code">{pairing.code}</strong></p>
    <small>Uso único, válido até {new Date(pairing.expiresAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}.</small>
   </div>}
  </>}
 </section>;
}
