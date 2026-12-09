import {useEffect,useMemo,useState,type FormEvent} from 'react';
import {KeyRound,LogOut,UserCheck,X} from 'lucide-react';
import {api,ApiError,humanError} from '../shared/api';
import {clubErrorText} from './clubText';
import {ClubCounter,type ClubCounterApi} from './StaffClub';

/** "Atender cliente" na aba Clube do /restaurante (cartão do Kaue, 06/12/2026).
 * O painel do restaurante é um login compartilhado, então lançar, trocar e desfazer continuam exigindo o PIN
 * individual de quem atende (regra D3). O passe que o servidor devolve vale 15 minutos, fica só na memória desta tela
 * (some ao recarregar ou sair da aba) e cai na hora se o PIN mudar ou a pessoa for desativada. */
type StaffOption={id:string;name:string;role:'WAITER'|'CASHIER'|'MANAGER'};
type Operator={pass:string;staffId:string;name:string;role:StaffOption['role'];canReverse:boolean;expiresAt:string};
const ROLE:Record<StaffOption['role'],string>={WAITER:'Garçom',CASHIER:'Caixa',MANAGER:'Gerência'};
const timeLabel=(iso:string)=>new Date(iso).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});

function message(e:unknown){
 if(e instanceof ApiError)return clubErrorText[e.code]||humanError(e);
 return humanError(e);
}

export function ClubDesk({csrfToken,onClose}:{csrfToken:string;onClose:()=>void}){
 const [staff,setStaff]=useState<StaffOption[]|null>(null),[unavailable,setUnavailable]=useState('');
 const [staffId,setStaffId]=useState(''),[pin,setPin]=useState('');
 const [operator,setOperator]=useState<Operator|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');

 useEffect(()=>{
  api<{staff:StaffOption[]}>('/restaurant/club/desk').then(r=>{setStaff(r.staff);if(r.staff.length===1)setStaffId(r.staff[0].id);})
   .catch(e=>setUnavailable(message(e)));
 },[]);
 // O passe vence sozinho: a tela volta a pedir o PIN sem esperar um erro do servidor.
 useEffect(()=>{
  if(!operator)return;
  const t=window.setTimeout(()=>{setOperator(null);setNotice('Atendimento encerrado depois de 15 minutos. Digite o PIN para continuar.');},Math.max(0,Date.parse(operator.expiresAt)-Date.now()));
  return ()=>window.clearTimeout(t);
 },[operator]);

 const endpoint=useMemo<ClubCounterApi|null>(()=>operator?{base:'/restaurant/club/desk',infoPath:'/restaurant/club/desk/info',
  headers:{'X-Club-Operator':operator.pass},
  onAuthLost:()=>{setOperator(null);setNotice('O acesso de quem estava atendendo mudou ou venceu. Digite o PIN de novo.');}}:null,[operator]);

 const login=(e:FormEvent)=>{e.preventDefault();if(busy||!staffId)return;
  setBusy(true);setError('');setNotice('');
  api<{operator:Operator}>('/restaurant/club/desk/login',{method:'POST',headers:{'X-CSRF-Token':csrfToken},body:JSON.stringify({staffId,pin})})
   .then(r=>{setOperator(r.operator);setPin('');})
   .catch(err=>{setPin('');setError(message(err));})
   .finally(()=>setBusy(false));
 };
 const finish=()=>{setOperator(null);setNotice('Atendimento encerrado.');};

 return <div className="club-card club-desk" aria-labelledby="club-desk-title">
  <div className="club-desk-head">
   <h3 id="club-desk-title"><UserCheck size={18}/> Atender cliente</h3>
   <button type="button" className="btn secondary small" aria-label="Fechar atendimento" onClick={onClose}><X size={15}/></button>
  </div>
  {unavailable?<p className="notice warning" role="status">{unavailable}</p>:!staff?<p role="status">Carregando a equipe…</p>:!operator?<>
   <p className="hint">Para lançar pontos ou trocar recompensas, quem está atendendo escolhe o próprio nome e digita o PIN individual. Tudo fica registrado no nome dessa pessoa.</p>
   {notice&&<p className="notice warning" role="status">{notice}</p>}
   {error&&<p className="notice error" role="alert">{error}</p>}
   {staff.length?<form className="club-desk-login" onSubmit={login}>
    <label>Quem está atendendo<select required value={staffId} onChange={e=>setStaffId(e.target.value)}>
     <option value="">Escolha…</option>
     {staff.map(s=><option key={s.id} value={s.id}>{s.name} · {ROLE[s.role]}</option>)}
    </select></label>
    <label>PIN<input type="password" inputMode="numeric" autoComplete="off" pattern="[0-9]{6,8}" minLength={6} maxLength={8} required value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,''))}/></label>
    <button className="btn" type="submit" disabled={busy||!staffId||pin.length<6}><KeyRound size={16}/> Entrar com PIN</button>
   </form>:<p className="notice warning" role="status">Nenhum funcionário de salão, caixa ou gerência cadastrado. Cadastre a equipe no /equipe (perfil de gerência).</p>}
  </>:<>
   <div className="club-desk-operator" role="status">
    <span>Atendendo como <strong>{operator.name}</strong> · {ROLE[operator.role]}. Encerra sozinho às {timeLabel(operator.expiresAt)}.</span>
    <button type="button" className="btn secondary small" onClick={finish}><LogOut size={15}/> Encerrar atendimento</button>
   </div>
   {endpoint&&<ClubCounter key={operator.pass} csrfToken={csrfToken} endpoint={endpoint} embedded/>}
  </>}
 </div>;
}
