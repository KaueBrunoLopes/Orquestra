import {ArrowLeft,ShieldCheck} from 'lucide-react';
import {useSystemColorScheme} from '../shared/useSystemColorScheme';

/** Página informativa pública. A política jurídica final exige validação pré-lançamento. */
export function PrivacyNotice(){
 const scheme=useSystemColorScheme();
 return <div className="privacy-shell" data-ui="blue-gray" data-ui-theme={scheme}>
  <header className="privacy-header">
   <a href="/" className="privacy-brand" aria-label="Orquestra Restaurante — voltar ao início">
    <img src="/tooru-mark.svg" alt="" width={31} height={31}/> <span>ORQUESTRA RESTAURANTE <small>POR TOORU</small></span>
   </a>
   <a href="/" className="privacy-back"><ArrowLeft size={16} aria-hidden="true"/> Voltar</a>
  </header>
  <main className="privacy-content">
   <div className="privacy-kicker"><ShieldCheck size={17} aria-hidden="true"/> TRANSPARÊNCIA E PROTEÇÃO DE DADOS</div>
   <h1>Privacidade no Orquestra Restaurante</h1>
   <p className="privacy-lead">Informações sobre os registros técnicos necessários para atender solicitações feitas pelo celular nas mesas de restaurantes que usam o Orquestra Restaurante.</p>
   <p className="privacy-draft">Aviso informativo da versão de homologação. Antes do lançamento comercial, os avisos definitivos e os canais dos responsáveis pelo tratamento serão publicados após revisão jurídica.</p>
   <section>
    <h2>O que é registrado</h2>
    <p>O cliente não precisa criar uma conta nem informar nome ou documento para chamar o garçom ou pedir a conta. Para o serviço funcionar, o sistema registra identificadores técnicos de tag NFC, restaurante, mesa, visita e sessão, os tipos e horários dos pedidos, os estados do atendimento e os eventos necessários à operação.</p>
    <p>Se o restaurante habilitar a identificação opcional na tag NFC, o visitante poderá informar nome e celular para se identificar na visita. Ele também pode continuar sem informar esses dados e utilizar o atendimento normalmente. Nome e telefone são protegidos por criptografia e ficam acessíveis somente ao restaurante da visita mediante autenticação. A identificação não autoriza mensagens promocionais e o número informado não é confirmado por SMS.</p>
    <p>O acesso da equipe utiliza contas e sessões autenticadas. O sistema mantém registros de segurança e auditoria. Tokens de sessão são armazenados como resumos criptográficos, não em texto puro no banco; os controles contra excesso de tentativas utilizam identificadores derivados por hash.</p>
   </section>
   <section>
    <h2>Para que são usados</h2>
    <p>Esses registros são utilizados para encaminhar solicitações à equipe, impedir chamados duplicados, sincronizar os painéis, controlar sessões e demonstrar o histórico operacional autorizado de cada restaurante. As informações de um restaurante não devem aparecer em outro.</p>
    <p>O convite opcional para avaliar o estabelecimento abre uma página externa do Google: o Orquestra Restaurante não solicita nem armazena sua nota ou o conteúdo da avaliação. Links externos podem ter práticas próprias de privacidade.</p>
   </section>
   <section>
    <h2>Conservação e descarte</h2>
    <p>Chamados concluídos ou encerrados ficam disponíveis para histórico operacional até a janela de expurgo mensal, a partir do dia 5 do mês seguinte, conforme o fuso horário do restaurante. Chamados pendentes não são descartados por esse processo.</p>
    <p>O sistema também possui limpeza periódica de registros de auditoria antigos (30 dias), sessões inativas ou expiradas (após 30 dias), códigos de recuperação já consumidos (após 30 dias) e ocupações encerradas (após 90 dias, sem vínculos pendentes). A remoção ocorre em lotes, de maneira gradual, e pode levar mais de um ciclo de processamento.</p>
    <p>Quando a identificação opcional está ativa, o vínculo operacional com a visita termina após o atendimento. O cadastro separado do restaurante pode ser conservado conforme a finalidade e os prazos informados pelo responsável. Na versão de homologação, há um limite técnico preliminar: cadastros sem novas visitas por 365 dias são eliminados gradualmente. Esse prazo e a política de backups ainda precisam de validação jurídica antes do lançamento comercial. Desativar a coleta não apaga automaticamente os registros anteriores.</p>
    <p>As tags NFC instaladas nas mesas têm endereços permanentes. O expurgo de uma visita não modifica o endereço da tag. Prazos de backups, retenções legais e situações excepcionais dependerão de política contratual e jurídica definitiva.</p>
   </section>
   <section>
    <h2>Seus direitos e o canal de atendimento</h2>
    <p>Para questões sobre uma visita ou pedido registrado em determinado estabelecimento, procure o canal oficial do restaurante onde ocorreu o atendimento. A definição formal dos papéis de controlador e operador e dos canais de privacidade da TOORU será indicada nos documentos definitivos antes da ativação comercial.</p>
    <p>Pedidos de acesso, correção, eliminação e outros direitos previstos na Lei Geral de Proteção de Dados devem passar por identificação proporcional e análise do responsável, considerando os requisitos legais de conservação.</p>
    <p>O restaurante dispõe, no painel autenticado, de ferramentas para corrigir e excluir um cadastro após verificar a solicitação. A exclusão da base ativa não altera o histórico operacional de chamados; cópias de segurança podem ter ciclos de retenção distintos, que serão formalizados antes da ativação comercial.</p>
   </section>
   <footer className="privacy-footer">
    <a href="/" referrerPolicy="no-referrer">Orquestra Restaurante · TOORU</a>
    <span>Informação técnica de homologação — revisão jurídica pendente.</span>
   </footer>
  </main>
 </div>;
}
