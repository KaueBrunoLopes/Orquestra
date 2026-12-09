import {useRef} from 'react';
import {Menu,X,Wallet,ChartNoAxesColumn,ShoppingBag,Clock,History,Table2,Gift,Settings} from 'lucide-react';
const icons:Record<string,typeof Menu>={atender:Wallet,indicadores:ChartNoAxesColumn,balcao:ShoppingBag,turno:Clock,historico:History,semconsumo:Table2,clube:Gift,gerencia:Settings,lancamentos:ShoppingBag};
export function CashierNavigation({tabs,active,onSelect}:{tabs:readonly {id:string;label:string}[];active:string;onSelect:(id:string)=>void}){
 const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null);
 function close(){dialog.current?.close();}
 return <><div className="cashier-nav-bar"><button ref={trigger} type="button" className="btn secondary cashier-nav-trigger" aria-haspopup="dialog" onClick={()=>dialog.current?.showModal()}><Menu size={20} aria-hidden="true"/> Menu do caixa</button><span>Área atual: <strong>{tabs.find(t=>t.id===active)?.label}</strong></span></div>
 <dialog ref={dialog} className="cashier-nav-drawer" aria-labelledby="cashier-nav-title" onClose={()=>trigger.current?.focus()} onClick={e=>{if(e.target!==e.currentTarget)return;const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();}}>
 <header><div><h2 id="cashier-nav-title">Menu do caixa</h2><p>Áreas da operação</p></div><button type="button" className="btn secondary small" aria-label="Fechar menu" onClick={close}><X size={20} aria-hidden="true"/></button></header>
 <nav className="staff-tabs cashier-nav-items" role="tablist" aria-label="Áreas do turno" aria-orientation="vertical">{tabs.map(t=>{const Icon=icons[t.id]??Menu;return <button type="button" role="tab" key={t.id} id={'staff-tab-'+t.id} aria-controls={'staff-panel-'+t.id} aria-selected={active===t.id} className={active===t.id?'active':''} onClick={()=>{close();onSelect(t.id);}}><Icon size={19} aria-hidden="true"/><span>{t.label}</span></button>;})}</nav>
 </dialog></>;
}
