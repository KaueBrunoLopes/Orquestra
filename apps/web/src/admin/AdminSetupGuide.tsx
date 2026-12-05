import {useEffect,useState} from 'react';
import {CheckCircle2,Circle,CircleDot,ChevronDown,ChevronRight,Lock} from 'lucide-react';
import {api} from '../shared/api';
import type {RestaurantTab} from './AdminRestaurantTabs';
import type {ModulesSnapshot} from './verticeModules';
import './adminSetup.css';

type Status='done'|'todo'|'blocked'|'optional';
type Step={id:string;title:string;detail:string;status:Status;action?:{label:string;tab?:RestaurantTab;run?:()=>void};where?:string};
type Props={
 restaurantId:string;restaurantActive:boolean;
 hasTable:boolean;hasTag:boolean;hasCredential:boolean;readyToActivate:boolean;busy:boolean;
 refreshKey:number;onGo:(tab:RestaurantTab)=>void;onActivate:()=>void;
};

/** Configuração guiada do restaurante (UX 05/12/2026): uma lista única, em ordem, do cadastro até os módulos.
 * Só lê dados que o Admin já pode ler; cada ação leva à aba existente ou à ativação já protegida por confirmação. */
export function AdminSetupGuide(p:Props){
 const [mods,setMods]=useState<ModulesSnapshot|null>(null),[open,setOpen]=useState<boolean|null>(null);
 useEffect(()=>{
  let alive=true;setMods(null);
  void api<ModulesSnapshot>('/admin/restaurants/'+encodeURIComponent(p.restaurantId)+'/vertice/modules').then(r=>{if(alive)setMods(r);}).catch(()=>{if(alive)setMods(null);});
  return()=>{alive=false;};
 },[p.restaurantId,p.refreshKey]);
 const base:Step[]=[
  {id:'tables',title:'Cadastrar as mesas',detail:'Uma linha por mesa, com a identificação que o cliente vê (ex.: 01, Varanda 02).',status:p.hasTable?'done':'todo',action:{label:'Abrir Mesas e NFC',tab:'tables'}},
  {id:'tags',title:'Emitir uma tag NFC por mesa',detail:'O endereço da tag é permanente: grave na placa e não troque depois.',status:p.hasTag?'done':p.hasTable?'todo':'blocked',action:{label:'Abrir Mesas e NFC',tab:'tables'}},
  {id:'credential',title:'Gerar a senha do restaurante',detail:'Senha única do painel do restaurante (até 3 aparelhos). Aparece uma vez: entregue ao responsável.',status:p.hasCredential?'done':'todo',action:{label:'Abrir Acessos',tab:'access'}},
  {id:'brand',title:'Revisar marca e boas-vindas',detail:'Nome, logo, cores e mensagem da tela do cliente. Opcional: o padrão já funciona.',status:'optional',action:{label:'Abrir Marca',tab:'brand'}},
  {id:'activate',title:'Ativar o restaurante',detail:p.restaurantActive?'Restaurante atendendo.':p.readyToActivate?'Tudo pronto. Ao ativar, as mesas passam a aceitar chamados.':'Disponível depois das mesas, das tags e da senha.',
   status:p.restaurantActive?'done':p.readyToActivate?'todo':'blocked',action:p.restaurantActive?undefined:{label:'Ativar agora',run:p.onActivate}},
 ];
 const m=mods?.modules;
 const vertice:Step[]=mods&&m?[
  {id:'menu-staff',title:'Ligar Cardápio interno e Equipe individual',detail:mods.keysReady?'Primeiro par de módulos. Não exige gerente nem mesas livres.':'Bloqueado: faltam as chaves da equipe no servidor (configuração TOORU).',
   status:m.menu&&m.staff?'done':mods.keysReady?'todo':'blocked',action:{label:'Abrir Configurações',tab:'settings'}},
  {id:'manager',title:'Preparar o gerente com MFA',detail:'Feito pelo restaurante: em Equipe e aparelhos cadastra o gerente e gera um código; no aparelho abre /equipe, entra com o PIN e ativa o MFA.',
   status:mods.managerReady?'done':m.staff?'todo':'blocked',where:'Painel do restaurante e /equipe'},
  {id:'orders',title:'Ligar Pedidos e comandas com Cozinha digital',detail:!mods.managerReady?'Disponível depois do gerente com MFA.':mods.occupied||mods.openChecks?'Encerre as mesas ocupadas antes de ligar.':'Pedidos pelo NFC e pelo garçom, com fila na cozinha.',
   status:m.orders&&m.kds?'done':mods.managerReady&&!mods.occupied&&!mods.openChecks?'todo':'blocked',action:{label:'Abrir Configurações',tab:'settings'}},
  {id:'billing',title:'Caixa avançado (se contratado)',detail:'Pagamentos parciais, rateio e estorno. Exige Pedidos.',status:m.billing?'done':'optional',action:{label:'Abrir Configurações',tab:'settings'}},
  {id:'print',title:'Impressão manual (se contratado)',detail:'Só depois do teste com uma impressora real.',status:m.manualPrint?'done':'optional',action:{label:'Abrir Configurações',tab:'settings'}},
 ]:[];
 const required=base.filter(s=>s.status!=='optional');
 const doneCount=required.filter(s=>s.status==='done').length;
 const allBaseDone=doneCount===required.length;
 const next=[...base,...(p.restaurantActive?vertice:[])].find(s=>s.status==='todo');
 const expanded=open??!allBaseDone;
 const icon=(s:Status)=>s==='done'?<CheckCircle2 size={20} aria-hidden="true"/>:s==='blocked'?<Lock size={18} aria-hidden="true"/>:s==='todo'?<CircleDot size={20} aria-hidden="true"/>:<Circle size={20} aria-hidden="true"/>;
 const label={done:'Concluído',todo:'A fazer',blocked:'Aguardando etapa anterior',optional:'Opcional'} as const;
 const row=(s:Step,n:number)=><li key={s.id} className={'setup-step is-'+s.status+(next?.id===s.id?' is-next':'')}>
  <span className="setup-step-icon">{icon(s.status)}</span>
  <div className="setup-step-copy">
   <strong><span className="setup-step-number">{n}.</span> {s.title}</strong>
   <small>{s.detail}</small>
   {s.where&&<small className="setup-step-where">Onde: {s.where}</small>}
  </div>
  <span className="sr-only">{label[s.status]}</span>
  {s.action&&s.status!=='done'&&<button type="button" className={'btn small '+(next?.id===s.id?'':'secondary')}
   disabled={p.busy||(s.status==='blocked'&&!!s.action.run)} onClick={()=>s.action?.run?s.action.run():s.action?.tab&&p.onGo(s.action.tab)}>{s.action.label}</button>}
 </li>;
 return <section className="admin-setup-guide" aria-labelledby="admin-setup-title">
  <button type="button" className="admin-setup-head" aria-expanded={expanded} aria-controls="admin-setup-steps" onClick={()=>setOpen(!expanded)}>
   <span>
    <span className="eyebrow">CONFIGURAÇÃO DO RESTAURANTE</span>
    <strong id="admin-setup-title">{allBaseDone?'Restaurante pronto para atender':'Siga as etapas para colocar o restaurante no ar'}</strong>
    <small>{doneCount} de {required.length} etapas obrigatórias concluídas{next?' · Próximo: '+next.title:''}</small>
   </span>
   <span className="admin-setup-progress" aria-hidden="true"><span style={{width:Math.round(doneCount/required.length*100)+'%'}}/></span>
   {expanded?<ChevronDown size={18} aria-hidden="true"/>:<ChevronRight size={18} aria-hidden="true"/>}
  </button>
  <div id="admin-setup-steps" hidden={!expanded}>
   <ol className="setup-steps">{base.map((s,i)=>row(s,i+1))}</ol>
   {vertice.length>0&&!p.restaurantActive&&<p className="setup-group-title">Depois de ativar: módulos Vértice <small>(opcional, só os contratados)</small></p>}
   {vertice.length>0&&p.restaurantActive&&<>
    <p className="setup-group-title">Módulos Vértice <small>(só os contratados, nesta ordem)</small></p>
    <ol className="setup-steps">{vertice.map((s,i)=>row(s,base.length+i+1))}</ol>
   </>}
  </div>
 </section>;
}
