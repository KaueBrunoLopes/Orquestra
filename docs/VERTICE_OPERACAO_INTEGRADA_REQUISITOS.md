# Vértice — Nova fase | Operação integrada de salão, pedidos e cozinha

**Status:** levantamento de requisitos em andamento. **Rodadas concluídas:** 1, 2, 3 e 4. **Próxima etapa:** decisões finais de operação e arquitetura (Rodada 5). **Implementação:** NÃO INICIADA. **Lançamento em produção:** PAUSADO por decisão do proprietário.

## 1. Objetivo e compatibilidade

Evoluir o Vértice de atendimento NFC/chamados para uma operação integrada, com:
- painel do garçom em aparelho móvel com mapa de mesas, cadeiras e tomada de pedidos;
- painel da cozinha com fila digital, opção de impressão manual/automática, andamento da produção e notificação de pedido pronto;
- salão recebendo atualização em tempo real de pedidos prontos por mesa;
- cardápio interno compartilhado como fonte única dos itens disponíveis ao garçom e ao NFC;
- comanda e conta por mesa e, quando aplicável, por cadeira;
- recursos e permissões configuráveis conforme o restaurante.

**Invariante obrigatório:** não alterar ou desativar os fluxos existentes de abertura NFC, chamados de garçom, pedido de conta, solicitações rápidas, identificação opcional de clientes, isolamento entre restaurantes, sessões, filas ou notificações sem decisão explícita, testes de regressão e estratégia de migração aditiva. Chamados operacionais são diferentes de itens de consumo e não devem ser lançados como venda automaticamente.

## 2. Rodada 1 — decisões confirmadas pelo proprietário

| Tema | Definição aprovada |
| --- | --- |
| Quem registra pedidos | Configurável por restaurante: somente garçom, somente cliente via NFC ou ambos |
| Cadeiras | Mapa visual e modo simples numerado; **Rodada 3 definiu desenho automático a partir da quantidade**, substituindo a hipótese de posicionamento livre |
| Cozinha | Recebimento configurável por restaurante: fila unificada ou setores |
| Comanda | Valor acumulado por mesa e individualização por cadeira |
| Impressão | Operação 100% digital, impressão manual e automática, configuráveis |

## 3. Rodada 2 — decisões confirmadas pelo proprietário

| Tema | Definição aprovada |
| --- | --- |
| Pedido iniciado via NFC | Vinculado **somente à mesa**, sem obrigar seleção de cadeira pelo cliente |
| Aprovação do pedido NFC | Configurável: confirmação pelo garçom ou encaminhamento automático à cozinha |
| Etapas da cozinha | Restaurante personaliza o fluxo de produção; preservar marcos técnicos de rastreamento (a especificar) |
| Cardápio | Categorias, produtos, fotos, preços e descrições **somente**; adicionais, variações, combos, estoque e ficha técnica NÃO fazem parte do escopo aprovado |
| Funcionários | Perfis e permissões configuráveis por função; autenticação/autorização por papel a especificar |
| Equipamentos | Painel digital, impressão manual e automática; opções configuráveis por restaurante e dependentes de viabilidade técnica de hardware |
| Comanda/pagamentos | Calcular valores, dividir, aplicar descontos e registrar pagamentos realizados **externamente**. Não implica processar cartões, PIX, emitir documentos fiscais ou integrar PDV |
| Comercialização | Planos por pacote, com módulos adicionais opcionais |

## 4. Regras arquiteturais propostas — ainda dependem de validação

1. Fonte única de produtos, pedidos, itens, estágios, preços e pagamentos externos; visões e permissões próprias para garçom, cozinha, salão, caixa e NFC.
2. Pedido NFC permanece em **consumo coletivo da mesa**, sem cadeira vinculada (Rodada 3); a eventual distribuição do valor coletivo no fechamento será tratada como rateio financeiro, **não** como alteração retroativa da autoria do pedido. Itens lançados pelo garçom podem pertencer à cadeira numerada.
3. Transições semânticas mínimas para manter coerência entre painéis (recebido/em produção/pronto/entregue/cancelado), com subetapas personalizadas pelo restaurante e transições auditáveis, sem permitir que a customização suprima invariantes.
4. Pedido pronto não significa entregue; fechamento da mesa não pode ocultar consumos ainda não cobrados. Valores de itens do pedido devem ser capturados no lançamento, e mudanças de preços posteriores no catálogo não podem retroagir para pedidos já confirmados.
5. Impressão automática sem um canal estável/impressora compatível exige agente/serviço local ou solução homologada. Browser puro não garante impressão silenciosa universal. Falha de impressão nunca pode causar perda do pedido nem gerar duplicação de produção.
6. Planejar idempotência para envio de pedido, reconexão, fila, reimpressão e registro de pagamento, com isolamento por restaurante.
7. Separar configurações de módulos e contratos por pacote, sem impedir o funcionamento das funções legadas quando módulos de pedidos não forem contratados.
8. **Nenhum item deste tópico autoriza criação de D1 remoto, novas credenciais, deploy de nova feature ou alteração de produção antes de encerrar o levantamento e obter aprovação.**

## 5. Rodada 3 — decisões confirmadas pelo proprietário

| Tema | Definição aprovada |
| --- | --- |
| Comanda durante a refeição | Permanece aberta; garçom acrescenta itens e envia **novas rodadas** de pedidos, sem sobrescrever as anteriores |
| Cadeiras | Restaurante define **quantidade e números**; o mapa das cadeiras é **gerado automaticamente**, sem editor de posicionamento livre (esta decisão posterior prevalece sobre a ambiguidade da Rodada 1) |
| Produtos originados no NFC | Permanecem **sempre em consumo coletivo da mesa**. Não são atribuídos a cadeiras após o lançamento. O rateio de valores coletivos, se aprovado, será operação financeira separada |
| Andamento de produção | Cada item ou grupo de itens pode ter andamento independente; salão recebe notificações de itens prontos, mesmo que os demais estejam em preparo |
| Cancelamento/alteração | **Qualquer garçom** pode alterar ou cancelar pedidos, **inclusive após o início de preparo**, sem aprovação obrigatória de gerente; a implementação deve preservar log, informar a cozinha e tratar concorrência/impacto financeiro |
| Observações | Campo textual **curto** de instruções de preparo, sem cálculo de acréscimo automático de preço |
| Impressão | Por setor, manual ou automática, com alerta de falha e recurso de reimpressão |
| Falha de internet | **Bloquear novos lançamentos** e alterações enquanto desconectado, até obter confirmação da conexão e do estado atualizado; não enfileirar pedidos localmente |
| Transferências | Garçom **autorizado** pode transferir itens/cadeiras ou mesa inteira, com histórico; não foi aprovado juntar mesas numa só conta |
| Pagamento e fechamento | Pagamentos parciais registrados, saldo remanescente visível; bloquear fechamento enquanto houver pendências. Gerente pode resolver exceções com rastreabilidade |

### 5.1 Regras de integridade derivadas das decisões (especificação técnica proposta, ainda não implementada)

1. **Rodadas aditivas:** uma comanda de mesa aberta aceita múltiplos envios; cada rodada, item e ação deve ter identificador e instante próprios, preços congelados no lançamento e idempotência para evitar cobrança ou produção duplicadas.
2. **Cadeira versus consumo coletivo:** itens do garçom podem referenciar uma cadeira numerada ou a mesa. Itens enviados pelo NFC ficam classificados como **coletivos**, sem conversão posterior em pedido individual. Rateio de preço na conta não altera o vínculo original.
3. **Mapa automático:** quantidade de cadeiras definida por mesa; layout visual gerado a partir desse número e opção de lista simples. Renumeração com comanda ativa precisa preservar referências antigas e não alterar autoria/contas retroativamente.
4. **Produção personalizada com marcos estáveis:** configuração de estágios visuais e fluxo por setor não pode apagar os fatos mínimos `recebido`, `em preparação`, `pronto`, `entregue` e `cancelado`. A condição `pronto` não significa `entregue`.
5. **Alteração/cancelamento após preparo:** deve ocorrer como operação auditável (autor, motivo se exigido, estado anterior, instante, impacto no valor), emitir comunicação imediata à cozinha, tratar disputa com mudança de estado simultânea e impedir que um ticket já cancelado seja silenciosamente entregue. Regra para cobrança de produção iniciada ainda precisa de confirmação na entrevista.
6. **Impressão resiliente:** cada tentativa de impressão e reimpressão deve ser identificada; falha não remove pedido da tela nem dispara produção duplicada. Impressão automática silenciosa pode exigir agente local ou hardware homologado, não sendo garantida por navegador puro.
7. **Internet indisponível:** proibir inclusão, edição, cancelamento e transferência enquanto sem conectividade confirmada; após reconectar, atualizar o estado no servidor antes de permitir qualquer mudança. Não criar fila offline invisível.
8. **Dinheiro e fechamento:** pagamentos externos parciais registrados não equivalem a transação processada pelo Vértice; saldo auditável, operação de exceção gerencial identificada e vedação de encerramento inconsistente.
9. **Legado intacto:** manter botões NFC de garçom/conta, solicitações rápidas, identificação facultativa e eventos operacionais. O novo pedido de conta pode iniciar fechamento financeiro, mas **não** deve liberar a mesa automaticamente enquanto houver saldo ou itens pendentes; este detalhe exige reconciliação e testes de regressão.

## 6. Rodada 4 — decisões confirmadas pelo proprietário

| Tema | Definição aprovada |
| --- | --- |
| Acesso dos funcionários | Usuário **individual** com PIN em dispositivo previamente autorizado; gerência utiliza autenticação reforçada |
| Gestão de permissões | Perfis-base de **garçom, cozinha, caixa e gerente** com permissões configuráveis e exceções individuais |
| Cancelamento durante preparo | Política de cobrança configurada por restaurante; **cancelamento da produção e ajuste financeiro são ações separadas e auditáveis**. A Rodada 3 mantém a faculdade de **qualquer garçom cancelar a produção** |
| Compatibilidade de impressoras | Lista oficial de modelos homologados; priorizar impressoras de rede e USB, demais tecnologias somente em fase futura |
| Entrega de impressão | **Inicialmente somente impressão manual**; impressão automática é fase posterior e NÃO integra a primeira entrega dos novos módulos |
| Falhas de impressão | Registro de fila persistente, alerta, reimpressão com trilha de auditoria e configuração de impressora reserva; na fase manual o sistema registra solicitação/acionamento, **sem afirmar que a impressora fisicamente imprimiu** sem mecanismo de confirmação |
| Administração de recursos | Restaurante administra o dia a dia; TOORU configura implantação, integrações e habilita somente recursos contratados |
| Publicação do cardápio | Cada alteração **salva e validada** fica imediatamente visível, sem fluxo de rascunho/publicação futura |
| Comercialização | **Três pacotes progressivos**, com módulos adicionais opcionais |
| Referência de cobrança | **Mensalidade por unidade de restaurante**, ajustada por faixas de mesas e módulos |
| Equipamentos / implantação | Pode fornecer TOORU ou restaurante; implantação cobrada separadamente da mensalidade e hardware |
| Prioridade da cozinha | **Painel de leitura e gestão digital é obrigatório e central**, impressão é opcional e complementar, nunca substituto do painel |

### 6.1 Consequências técnicas e restrições

- **Credenciais:** PIN individual não é licença para credenciais compartilhadas. Precisam existir cadastro e desligamento de funcionário, vínculo do dispositivo, proteção contra força bruta, rate limiting, logout, trocas de turno, registro de autor da operação e autenticação reforçada da gestão. Nunca guardar PIN em claro.
- **Permissões:** autorizações aplicadas **no servidor**, não apenas escondendo botões; privilégios opcionais individuais não podem ultrapassar as regras de integridade ou o escopo do restaurante. O papel de gerente não implica poder modificar saldo arbitrariamente sem auditoria.
- **Cancelamentos:** qualquer garçom cancela produção sob política aprovada; lançamento do estorno/ajuste financeiro segue configuração e autorização próprias. Se preparo já começou, notificar estação, mostrar confirmação, preservar registro original e evitar disputa com ticket já pronto. Ver Rodada 5 para política de conta, reembolso e estado final.
- **Impressão fase 1:** botão de imprimir/reimprimir em pedido e fila por setor, logs, tentativa e alerta. O processo da cozinha funciona integralmente pelo KDS sem impressora. A **fila persistente de jobs** não equivale a envio automático ou impressão silenciosa. Impressão automática posterior requer seleção de equipamento/agente ou integração aprovada; não prometer esta função no pacote inicial.
- **Impressão fase 2:** registrar especificação futura (não implementar agora), agentes de impressão autenticados, formato térmico, ACK físico quando suportado, deduplicação, reenvio seguro e backup por setor. Materialização da fila deve preservar status por job.
- **Cardápio imediato:** servidor mantém versão/coerência; todos os pontos de venda consultam catálogo atualizado, com invalidação de cache. Pedidos confirmados congelam nome/valor do item em snapshot, sem mudanças retroativas mesmo que produto seja removido ou preço mude. Fechamentos usam ledger de itens/ajustes, não o cardápio vivo.
- **KDS (painel cozinha):** tela digital dedicada, acessível em tablet, computador ou monitor; a estação lê itens, observações e mesa/setor, controla status e informa o salão em tempo real. Impressora não é condição para produzir.
- **Modelo SaaS:** isolamento por restaurante, habilitação por pacote, configurações por unidade, rebaixamento de plano sem apagar histórico, dados e auditoria; contratos devem refletir limites e canais de suporte. Nenhum preço ilustrativo de estudo equivale a oferta comercial aprovada.

## 7. Rodada 5 — pendências finais para fechar a arquitetura

1. **Alocação de pagamentos:** definir como pagamentos externos são registrados, quem lança, como desfazer erro, como ratear consumo coletivo NFC entre pessoas e como preservar o histórico de caixa.
2. **Transição de mesa/conta legada:** a solicitação **BILL** atual pode liberar mesa depois de atendida; quando o módulo de comandas está ativo, a liberação deve exigir estados financeiros coerentes e uma regra de migração configurável **sem alterar restaurantes usando apenas o sistema legado**.
3. **Mudança de quantidade de cadeiras em atendimento:** permitir e rastrear adição/remoção/renumeração sem corromper as comandas já registradas.
4. **Política de cancelamento e responsabilidade:** situação de prato cancelado no meio do preparo, quantidade, estorno, descontos e compensações, inclusive impressões já efetuadas.
5. **Ciclo mínimo comum de status:** fases personalizáveis não podem suprimir o controle de enviado/em preparo/pronto/entregue/cancelado; atribuir autorização a quem marca "entregue" e separar cozinha versus salão.
6. **Política de instabilidade:** a opção de não funcionar offline bloqueia operação no aparelho desconectado. Definir procedimento de contingência manual do restaurante, evitando prometer disponibilidade offline.
7. **Impressão manual:** modelo de comprovante (itens, mesa, cadeira quando de garçom, observação, horário, setor, operador), reimpressão com marcação de duplicata e filas digitais. Seleção de hardware só após homologação física.
8. **Setores e dispositivos:** número de KDS simultâneos, limite de usuários/mesas por pacote e políticas de login individual por dispositivo; não incluir preço de equipamento não cotado.
9. **Cardápio:** indisponibilidade de produtos e autoria das alterações, evitando aceitar pedido para item excluído enquanto o cliente ainda vê versão antiga.
10. **Comercial:** aprovar preços, horas de implantação e atendimento, limites de suporte e impostos efetivos somente após aferição de carga/uso e custo de aquisição.

## 8. Próximos artefatos (ainda não implementados)

Após a Rodada 5, refinamentos operacionais e aprovação formal: documento de requisitos versionado, matriz de perfis/permissões, estados e transições, modelo de dados aditivo, limites de impressão e dispositivos suportados, fluxos por tipo de pedido, wireframes de painéis e mapa de cadeiras, decisões de UX, testes de regressão e plano comercial em pacotes.

**Regras de governança:** usar branch dedicada, PRs pequenos, testes locais e homologação. Manter `main` preservada e os gates de lançamento fechados; o lançamento permanece pausado até decisão expressa posterior.
