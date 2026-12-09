import {useEffect,useRef,useState} from 'react';
import {Gift,X} from 'lucide-react';
import {StaffClub} from '../club/StaffClub';
type Check={id:string;paidCents:number;closed:boolean;expectedCents:number};
export function CashierClubDrawer({csrfToken,check,label,active=true,disabled=false}:{csrfToken:string;check:Check;label:string;active?:boolean;disabled?:boolean}){
 const [open,setOpen]=useState(false),[visited,setVisited]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(!active)setOpen(false);},[active]);
 useEffect(()=>{const d=dialog.current;if(!d)return;if(open&&active&&!d.open)d.showModal();else if((!open||!active)&&d.open)d.close();},[open,active]);
 function close(){setOpen(false);}
 return <>
 <button ref={trigger} type="button" className="btn cashier-club-trigger" aria-haspopup="dialog" aria-expanded={open&&active} disabled={disabled} onClick={()=>{setVisited(true);setOpen(true);}}><Gift size={19} aria-hidden="true"/> Clube de benefícios</button>
 <dialog ref={dialog} className="cashier-club-drawer" aria-labelledby="cashier-club-title" onCancel={e=>{e.preventDefault();close();}} onClose={()=>{setOpen(false);if(active)trigger.current?.focus();}} onClick={e=>{if(e.target!==e.currentTarget)return;const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();}}>
 <header className="cashier-club-heading"><div><h2 id="cashier-club-title">Clube de benefícios</h2><p>{label} · {check.closed?'Conta encerrada':'Em atendimento'}</p></div><button type="button" className="btn secondary small" aria-label="Fechar clube" onClick={close}><X size={20} aria-hidden="true"/></button></header>
 <div className="cashier-club-body"><div className="staff-cash-club">{visited&&<StaffClub csrfToken={csrfToken} settledCheck={check}/>}</div></div>
 </dialog></>;
}
