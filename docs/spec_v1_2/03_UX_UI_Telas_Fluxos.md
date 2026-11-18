> **TOORU — MVP Atendimento para Restaurantes | Versão documental 1.2 | 17/11/2026**  
> **Situação:** especificação para revisão; **não** autoriza programação, criação de repositório, configuração de Cloudflare ou publicação.  
> **Legenda:** **[A]** aprovado nas rodadas; **[P]** proposta técnica aprovada conceitualmente, dependente de detalhamento/testes; **[V]** requer verificação externa ou prova; **[J]** requer validação jurídica.

# 03 — UX/UI, telas e fluxos

## 1. Princípios
Mobile-first para cliente; painel responsivo para equipe; TOORU admin em identidade bordô #8B0F14, creme #F4EDE4 e neutros. Marca do restaurante controlada pela TOORU. Cores sempre acompanhadas por texto/ícone. Acessibilidade de foco, teclado, contraste e leitores de tela [P].

## 2. Cliente
| Tela | Conteúdo | Ações/erros |
|---|---|---|
| C01 Inicial | Logo, mesa, cardápio, garçom, conta | NFC abre URL permanente; GET não ocupa; POST de inicialização; falha de rede |
| C02 Confirmação | Tipo, status enviado | Apenas após persistência confirmada |
| C03 Pendente | Status sem cronômetro | Bloqueio de repetição do tipo |
| C04 Atendido | Status concluído | Novo chamado permitido se ocupação ativa |
| C05 Encerrada | Sessão encerrada | Nenhuma nova ação; exigir novo acesso à mesma tag NFC ou à sua URL permanente |
| C06 Tag bloqueada/link não encontrado | Mensagem segura | Orientar procurar funcionário |
| C07 Offline/erro | Estado de conexão | Reconciliar antes de reenviar |

Cada dispositivo vê apenas chamados em que participa; não mostra chamados de terceiros [A]. Se um chamado pendente for compartilhado, a participação do dispositivo é registrada sem gerar segundo chamado operacional [P].

## 3. Restaurante
| Tela | Elementos e comportamento |
|---|---|
| R01 Login | Identificação, senha, mensagens genéricas; 4º acesso bloqueado |
| R02 Painel | KPIs, grade verde/azul/vermelho, fila conta antes de garçom; FIFO por tipo |
| R03 Mesa | Ocupação, chamados, concluir e liberar manualmente com confirmação |
| R04 Histórico | Seleção de mês calendário, consulta e exportação CSV; alerta de expurgo a partir do dia 5 do mês seguinte |
| R05 Preferências | Ligar/desligar som e selecionar som; ativação por interação |
| R06 Sessões | Visualizar e encerrar uma sessão para liberar vaga |
| R07 Conexão | Aviso de desconexão, reconexão e sincronização |

Alertas visuais permanecem mesmo se som bloqueado pelo navegador. Ao completar conta, exibir confirmação de liberação e encerramento de outras pendências [A].

## 4. Administração
A01 login/MFA; A02 lista restaurantes; A03 cadastro e status; A04 marca/cardápio/credenciais; A05 mesas e bloqueios; A06 cadastro de tags NFC, leitura da URL fixa, redefinição de acesso sem regravação e bloqueio; A07 auditoria; A08 suporte/diagnóstico. Bloquear/redefinir acesso da tag exige confirmação de impacto sobre ocupação ativa [P].

## 5. Estados transversais
Normal, carregando, vazio, sucesso, erro, sem conexão, sessão expirada, sem permissão, recurso bloqueado. Cada tela precisa de texto, ação de recuperação, API envolvida e teste de acessibilidade [P].

## 6. Entregável visual ainda pendente [V]
Protótipos finais navegáveis e validação em telas reais (celular/tablet/desktop); diagramas textuais deste pacote não equivalem a design aprovado.


---
**Atualização v1.2:** consultar o documento `14_NFC_URL_Fixa_Retencao_Mensal.md`, que prevalece sobre referências anteriores a QR rotativo e histórico móvel de 30 dias. Permanecem vigentes DEC-001–DEC-044 nos demais aspectos; DEC-045 e DEC-046 detalham e substituem as regras de identificação física e retenção operacional.


## Atualização v1.2 — experiência NFC [A/PR]
- O cartão de mesa poderá instruir: “Aproxime o celular da tag NFC”. Em dispositivos sem leitura NFC disponível, QR secundário **com o mesmo destino** poderá ser disponibilizado como contingência visual [PR].
- A equipe não troca nem regrava o link da tag após encerramento de conta, bloqueio temporário ou redefinição de sessão.
- No histórico, disponibilizar seletor de **mês** e aviso: “O histórico de [mês] fica disponível até dia 4 de [mês seguinte]”; a partir do dia 5 a remoção é programada.
- A operação admin de revogar sessões deve mostrar: “A URL da tag continuará a mesma”; se a tag for clonada, isso **não** elimina cópias [V].
