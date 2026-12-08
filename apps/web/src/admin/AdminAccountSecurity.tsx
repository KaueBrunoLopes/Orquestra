import {useEffect,useState,type FormEvent} from 'react';
import {api,post,humanError,ApiError} from '../shared/api';

type Summary={environment:string;recoveryRemaining:number;sessions:{current:boolean;expiresAt:string}[];events:{action:string;occurred_at:string}[]};
type Setup={secret:string;challenge:string;expiresAt:string;accountLabel:string};
const labels:Record<string,string>={ADMIN_MFA_ROTATED:'Autenticador substituído',RECOVERY_CODES_ROTATED:'Códigos de recuperação renovados',ADMIN_SESSIONS_REVOKED:'Outras sessões encerradas'};
const errors:Record<string,string>={
 INVALID_MFA_CODE:'Código inválido. Confira o ambiente e o horário automático do celular.',
 INVALID_NEW_MFA_CODE:'O código do novo autenticador está incorreto. Confira a chave cadastrada.',
 MFA_REPLAYED:'Aguarde o próximo código de 30 segundos e tente novamente.',
 MFA_SETUP_EXPIRED:'A configuração expirou ou o autenticador mudou. Inicie novamente.',
 MFA_SECURITY_CONFLICT:'A sessão, conta ou fator mudou. Confira o estado antes de tentar novamente.',
 INVALID_CREDENTIALS:'Senha atual incorreta.',
 RATE_LIMITED:'Limite de tentativas atingido. Aguarde 15 minutos.',
 AUTH_EXPIRED:'Sua sessão expirou. Entre novamente.',
 MFA_CONFIGURATION_INVALID:'Configuração de segurança indisponível. Contate o responsável técnico.'
};
function describe(e:unknown){return e instanceof ApiError&&errors[e.code]?errors[e.code]:humanError(e);}
const date=(v:string)=>new Date(v).toLocaleString('pt-BR');
export function AdminAccountSecurity(){
 const [summary,setSummary]=useState<Summary|null>(null),[setup,setSetup]=useState<Setup|null>(null);
 const [mode,setMode]=useState<'TOTP'|'RECOVERY'|'REVOKE'|null>(null),[password,setPassword]=useState(''),[factor,setFactor]=useState(''),[newCode,setNewCode]=useState('');
 const [savedAuthenticator,setSavedAuthenticator]=useState(false),[savedCodes,setSavedCodes]=useState(false),[codes,setCodes]=useState<string[]>([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 async function refresh(){try{setSummary(await api<Summary>('/admin/auth/security'));}catch(e){setError(describe(e));}}
 useEffect(()=>{void refresh();},[]);
 useEffect(()=>{if(!codes.length||savedCodes)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[codes,savedCodes]);
 function clearForm(){setMode(null);setSetup(null);setPassword('');setFactor('');setNewCode('');setSavedAuthenticator(false);}
 async function begin(next:'TOTP'|'RECOVERY'|'REVOKE'){
  if(busy||codes.length&&!savedCodes)return;
  clearForm();setError('');setMessage('');setMode(next);
  if(next!=='TOTP')return;
  setBusy(true);
  try{setSetup(await post<Setup>('/admin/auth/security/setup',{}));}catch(e){setError(describe(e));setMode(null);}finally{setBusy(false);}
 }
 async function confirm(e:FormEvent){
  e.preventDefault();if(busy||!mode||mode==='TOTP'&&(!setup||!savedAuthenticator))return;
  setBusy(true);setError('');setMessage('');
  try{
   if(mode==='REVOKE'){
    await post('/admin/auth/security/revoke-others',{password});setMessage('Outras sessões encerradas. Sua sessão atual foi preservada.');
   }else{
    const result=await post<{codes:string[]}>('/admin/auth/security/rotate',{mode,password,factor,challenge:setup?.challenge,newCode,savedAuthenticator});
    setSavedCodes(false);setCodes(result.codes);setMessage(mode==='TOTP'?'Novo autenticador ativo. Aguarde o próximo código antes de testar um novo login.':'Novos códigos emitidos. Os anteriores não são mais válidos.');
   }
   clearForm();await refresh();
  }catch(e){setPassword('');setFactor('');setNewCode('');setError(describe(e));}finally{setBusy(false);}
 }
 async function copy(value:string){try{await navigator.clipboard.writeText(value);setMessage('Copiado. Guarde em local seguro.');}catch{setError('Selecione e copie o texto manualmente.');}}
 const mustSave=codes.length>0&&!savedCodes;
 return <section aria-label="Segurança administrativa">
  <p>Ambiente: <strong>{summary?.environment==='production'?'PRODUÇÃO':summary?.environment==='homologation'?'HOMOLOGAÇÃO':summary?.environment??'Verificando'}</strong></p>
  <p>Códigos de recuperação disponíveis: <strong>{summary?.recoveryRemaining??'—'}</strong>. {summary?.recoveryRemaining===0?'Atenção: não há códigos de emergência disponíveis.':''}</p>
  {error&&<div className="notice error" role="alert">{error}</div>}{message&&<div className="notice success" role="status">{message}</div>}
  {codes.length>0&&<div className="credential">
   <strong>Novos códigos de recuperação — exibidos uma única vez</strong>
   <p>Salve em um gerenciador de senhas ou local seguro, separado do autenticador. Cada código só funciona uma vez.</p>
   <pre style={{whiteSpace:'pre-wrap',userSelect:'all'}}>{codes.join('\n')}</pre>
   <button type="button" className="btn secondary small" onClick={()=>void copy(codes.join('\n'))}>Copiar códigos</button>
   <label><input type="checkbox" checked={savedCodes} onChange={e=>setSavedCodes(e.target.checked)}/> Confirmei que guardei os códigos em local seguro.</label>
   <button type="button" className="btn secondary small" disabled={!savedCodes} onClick={()=>setCodes([])}>Ocultar códigos</button>
  </div>}
  <div style={{display:'flex',flexWrap:'wrap',gap:8,marginBlock:12}}>
   <button type="button" className="btn secondary small" disabled={busy||mustSave||!summary} onClick={()=>void begin('TOTP')}>Substituir autenticador</button>
   <button type="button" className="btn secondary small" disabled={busy||mustSave||!summary} onClick={()=>void begin('RECOVERY')}>Gerar códigos de recuperação</button>
   <button type="button" className="btn secondary small" disabled={busy||mustSave||!summary} onClick={()=>void begin('REVOKE')}>Encerrar outras sessões</button>
   <button type="button" className="text-button" disabled={busy} onClick={()=>void refresh()}>Atualizar situação</button>
  </div>
  {mode&&<form onSubmit={confirm} autoComplete="off">
   <h3>{mode==='TOTP'?'Configurar novo autenticador':mode==='RECOVERY'?'Renovar códigos de recuperação':'Encerrar outras sessões'}</h3>
   {mode==='TOTP'&&setup&&<div className="credential">
    <p>No aplicativo autenticador, adicione uma nova conta baseada em tempo (6 dígitos, 30 segundos). Não exclua o cadastro antigo antes da confirmação.</p>
    <p>Nome: <strong>{setup.accountLabel}</strong></p>
    <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',userSelect:'all'}}>{setup.secret}</pre>
    <button type="button" className="btn secondary small" onClick={()=>void copy(setup.secret)}>Copiar chave de configuração</button>
    <p>Validade da configuração: {date(setup.expiresAt)}.</p>
    <label><input type="checkbox" checked={savedAuthenticator} onChange={e=>setSavedAuthenticator(e.target.checked)}/> Cadastrei a nova chave no autenticador.</label>
    <label>Código do NOVO autenticador<input inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="off" value={newCode} onChange={e=>setNewCode(e.target.value)} required/></label>
   </div>}
   <label>Senha atual<input type="password" autoComplete="current-password" maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} required/></label>
   {mode!=='REVOKE'&&<label>{mode==='TOTP'?'Código do autenticador anterior ou código de recuperação (inclusive o usado nesta sessão)':'Código atual do autenticador (aguarde a renovação)'}<input type="password" maxLength={35} autoComplete="off" value={factor} onChange={e=>setFactor(e.target.value)} required/></label>}
   <p>{mode==='TOTP'?'A confirmação invalida o autenticador anterior e os códigos antigos, emite novos códigos e encerra outras sessões. Sua sessão atual permanece ativa.':mode==='RECOVERY'?'Os códigos antigos serão invalidados.':'A sessão deste navegador será mantida.'}</p>
   <button className="btn" disabled={busy||mode==='TOTP'&&(!setup||!savedAuthenticator)}>Confirmar {mode==='TOTP'?'novo autenticador':mode==='RECOVERY'?'novos códigos':'encerramento'}</button>
   <button type="button" className="text-button" disabled={busy} onClick={clearForm}>Cancelar</button>
  </form>}
  <h3>Sessões verificadas</h3>
  <ul>{summary?.sessions.map((s,i)=><li key={i}>{s.current?'Sessão atual':'Outra sessão'} — expira em {date(s.expiresAt)}</li>)}</ul>
  <h3>Histórico de alterações de segurança</h3>
  {summary?.events.length?<ul>{summary.events.map((ev,i)=><li key={i}>{labels[ev.action]??ev.action} — {date(ev.occurred_at)}</li>)}</ul>:<p>Nenhuma alteração registrada nesta conta.</p>}
 </section>;
}
