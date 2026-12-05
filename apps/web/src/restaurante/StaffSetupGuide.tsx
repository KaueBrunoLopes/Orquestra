import {CheckCircle2,CircleDot,Lock,ExternalLink} from 'lucide-react';

type Member={role:string;status:string};
type Device={status:string};
export type StaffGuideData={staff:Member[];devices:Device[];managerRequired:boolean;canManage:boolean;staffCsrfToken?:string};

/** Primeiros passos da equipe (UX 05/12/2026). Mostra, com o estado real, a ordem que o servidor exige:
 * gerente → aparelho autorizado → /equipe com PIN → MFA → gerência conectada neste aparelho.
 * Só leitura: os formulários e todas as verificações continuam os mesmos. */
export function StaffSetupGuide({data,onRefresh,busy}:{data:StaffGuideData;onRefresh:()=>void;busy:boolean}){
 const hasManager=data.staff.some(m=>m.role==='MANAGER'&&m.status==='ACTIVE');
 const hasDevice=data.devices.some(d=>d.status==='AUTHORIZED');
 const mfaDone=data.managerRequired;
 const connectedHere=mfaDone&&data.canManage&&!!data.staffCsrfToken;
 const steps=[
  {done:hasManager,title:'Cadastrar o gerente',detail:'Em "Novo funcionário", escolha o perfil Gerência e um PIN de 6 a 8 dígitos que só ele saiba.',href:'#vertice-staff-new',cta:'Ir para o cadastro'},
  {done:hasDevice,title:'Autorizar este aparelho',detail:'Em "Parear aparelho", dê um nome (ex.: Computador do caixa) e gere o código. Ele vale por poucos minutos e uma única vez.',href:'#vertice-staff-pair',cta:'Gerar código'},
  {done:mfaDone,title:'Entrar no /equipe e ativar o MFA do gerente',detail:'Neste mesmo aparelho, abra o /equipe, informe o identificador do restaurante e o código, entre com o PIN do gerente e siga a ativação do autenticador (guarde os códigos de recuperação).',link:'/equipe',cta:'Abrir /equipe'},
  {done:connectedHere,title:'Voltar aqui e atualizar',detail:'Com a gerência conectada neste aparelho, cadastros protegidos (cardápio, equipe, aparelhos) ficam liberados. A sessão do gerente vence sozinha; quando vencer, entre de novo pelo /equipe.',refresh:true,cta:'Atualizar'},
 ];
 const next=steps.findIndex(s=>!s.done);
 if(next===-1)return <section className="panel staff-setup-guide is-complete" aria-label="Primeiros passos da equipe">
  <p className="staff-setup-done"><CheckCircle2 size={18} aria-hidden="true"/> Gerência conectada neste aparelho. Cadastre os demais funcionários e configure o cardápio.</p>
 </section>;
 return <section className="panel staff-setup-guide" aria-labelledby="staff-setup-title">
  <p className="eyebrow">PRIMEIROS PASSOS DA EQUIPE</p>
  <h2 id="staff-setup-title">Configure a gerência em 4 passos</h2>
  <p>Enquanto não houver gerente com MFA, este painel pode cadastrar. Depois disso, mudanças protegidas exigem a gerência conectada no mesmo aparelho.</p>
  <ol className="staff-setup-steps">
   {steps.map((s,i)=><li key={s.title} className={s.done?'is-done':i===next?'is-next':'is-waiting'}>
    <span className="staff-setup-icon">{s.done?<CheckCircle2 size={20} aria-hidden="true"/>:i===next?<CircleDot size={20} aria-hidden="true"/>:<Lock size={18} aria-hidden="true"/>}</span>
    <div><strong>{i+1}. {s.title}</strong><small>{s.detail}</small></div>
    {!s.done&&i===next&&(s.link?<a className="btn small" href={s.link} target="_blank" rel="noopener">{s.cta} <ExternalLink size={14} aria-hidden="true"/></a>
     :s.refresh?<button type="button" className="btn small" disabled={busy} onClick={onRefresh}>{s.cta}</button>
     :<a className="btn small" href={s.href}>{s.cta}</a>)}
   </li>)}
  </ol>
 </section>;
}
