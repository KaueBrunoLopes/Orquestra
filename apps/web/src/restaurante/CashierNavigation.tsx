import {PanelLeftOpen,PanelLeftClose,Wallet,ChartNoAxesColumn,ShoppingBag,Clock,History,Table2,Gift,Settings} from 'lucide-react';
const icons:Record<string,typeof PanelLeftOpen>={atender:Wallet,indicadores:ChartNoAxesColumn,balcao:ShoppingBag,turno:Clock,historico:History,semconsumo:Table2,clube:Gift,gerencia:Settings,lancamentos:ShoppingBag};
export function CashierNavigation({tabs,active,onSelect,collapsed,onToggle,onClose}:{tabs:readonly {id:string;label:string}[];active:string;onSelect:(id:string)=>void;collapsed:boolean;onToggle:()=>void;onClose:()=>void}){
 return <>
 {!collapsed&&<button type="button" className="cashier-mobile-backdrop" aria-label="Fechar menu" onClick={onClose}/>}
 <aside id="cashier-navigation" className="cashier-sidebar" aria-label="Navegação do caixa">
  <div className="cashier-sidebar-head"><span className="cashier-sidebar-brand">CAIXA</span><button type="button" className="cashier-sidebar-toggle" aria-label={collapsed?'Expandir menu lateral':'Recolher menu lateral'} aria-expanded={!collapsed} aria-controls="cashier-navigation" onClick={onToggle}>{collapsed?<PanelLeftOpen size={21}/>:<PanelLeftClose size={21}/>}</button></div>
  <nav className="cashier-nav-items" role="tablist" aria-label="Áreas do turno" aria-orientation="vertical">
   <span className="cashier-sidebar-caption" aria-hidden="true">OPERAÇÃO</span>
   {tabs.map(t=>{const Icon=icons[t.id]??PanelLeftOpen;return <button type="button" role="tab" key={t.id} id={'staff-tab-'+t.id} title={t.label} aria-label={t.label} aria-controls={'staff-panel-'+t.id} aria-selected={active===t.id} className={active===t.id?'active':''} onClick={()=>onSelect(t.id)}><Icon size={20} aria-hidden="true"/><span className="cashier-nav-label">{t.label}</span></button>;})}
  </nav>
  <div className="cashier-sidebar-footer"><span>ORQUESTRA RESTAURANTE</span><small>por TOORU</small></div>
 </aside></>;
}
