import {Armchair,ClipboardList,ChefHat,Wallet,Gift,Printer,UsersRound,ChevronRight} from 'lucide-react';
import {OPERATION_AREAS,OPERATION_LABELS,operationAvailable,type OperationModules,type OperationArea} from '../../../../services/api/src/verticeOperationAreas';
import './centralOperacoes.css';
const cards:Record<OperationArea,{Icon:typeof Armchair;description:string}>={
 salao:{Icon:Armchair,description:'Mesas e chamados do atendimento'},
 comandas:{Icon:ClipboardList,description:'Lançar pedidos e acompanhar consumo'},
 cozinha:{Icon:ChefHat,description:'Fila e etapas de preparo'},
 caixa:{Icon:Wallet,description:'Conferência e fechamento de contas'},
 clube:{Icon:Gift,description:'Pontos e recompensas dos clientes'},
 impressao:{Icon:Printer,description:'Fila de impressão e reimpressões'},
 gerencia:{Icon:UsersRound,description:'Funcionários, permissões e operação'}
};
export function CentralOperacoes({modules,restaurantSlug,onSetup}:{modules:OperationModules;restaurantSlug:string;onSetup:()=>void}){
 const areas=OPERATION_AREAS.filter(area=>operationAvailable(area,modules));
 const validSlug=/^[a-z0-9-]{2,80}$/.test(restaurantSlug);
 return <section className="panel central-operations">
  <h2>Ferramentas da equipe</h2><p>Escolha uma ferramenta. Cada funcionário entra com o próprio PIN em um aparelho autorizado.</p>
  {!validSlug&&<p role="status">Não foi possível identificar o restaurante. Atualize a página para tentar novamente.</p>}
  <div className="central-operations-grid">{areas.map(area=>{
   const {Icon,description}=cards[area];
   const href='/equipe?'+new URLSearchParams({restaurante:restaurantSlug,area}).toString();
   return <article className="central-operation-card" key={area}><Icon size={26} aria-hidden="true"/><h3>{OPERATION_LABELS[area]}</h3><p>{description}</p>
    {validSlug&&<a className="btn secondary" href={href} target="_blank" rel="noopener noreferrer">Abrir <ChevronRight size={16} aria-hidden="true"/></a>}
   </article>;
  })}</div>
  <p className="hint">Aparelho ainda não autorizado? Gere um código em Equipe e aparelhos. O acesso abre em outra aba e mantém o painel do restaurante aberto.</p>
  <button type="button" className="btn secondary small" onClick={onSetup}>Equipe e aparelhos</button>
 </section>;
}
