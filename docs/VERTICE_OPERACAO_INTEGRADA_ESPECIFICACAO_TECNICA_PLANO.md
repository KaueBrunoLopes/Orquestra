# Vértice — Especificação funcional e arquitetura proposta | Salão + Comandas + Cozinha

**Versão:** 0.1 / levantamento de requisitos concluído nas Rodadas 1–5 (24/11/2026). **Estado:** regras de produto APROVADAS em 24/11/2026; desenvolvimento de P0/P1 autorizado em branch isolada, sem deploy em produção. **PR de requisitos:** #101, branch `docs/vertice-operacao-integrada-requisitos`. **Produção e lançamento:** pausados, `main` preservada.

**Documentos vinculados:**
- [Decisões aprovadas e precedência](./VERTICE_OPERACAO_INTEGRADA_REQUISITOS.md);
- [Proposta comercial e hipóteses de custos](./VERTICE_OPERACAO_INTEGRADA_PROPOSTA_COMERCIAL_CUSTOS.md);
- [Controles atuais de lançamento e segurança](./ETAPA_4_1_AUDITORIA_FINAL_SEGURANCA_HOMOLOG.md).

## 1. Visão do produto e fronteiras do escopo

**Uma plataforma, quatro experiências operacionais** com única fonte de dados por restaurante: (1) garçom em dispositivo móvel, (2) cozinha/KDS em tela digital, (3) salão com mesas/chamados/itens prontos, (4) caixa/gestão para contas e configurações. O cliente acessa o cardápio e, se habilitado, lança pedidos pela mesma experiência NFC já existente.

**Inclusos na primeira entrega dos novos módulos:** cardápio interno básico (categoria, nome, descrição, preço, foto e disponibilidade), cadeiras numeradas e desenho automático, produtos em rodadas, itens/estágios de produção, setores configuráveis, pedidos NFC por mesa, painel digital de cozinha, impressão manual autorizada e auditada, perfis individuais, contas por mesa/cadeira, rateio igual de consumo NFC, transferências, descontos, ajustes autorizados e pagamentos externos registrados.

**Fora de escopo nesta entrega:** impressão automática silenciosa, agentes locais de impressão, QR/NFC novos obrigatórios, estoque/insumos/ficha técnica, adicionais/combos/variações, fiscal/NF-e/NFC-e, PDV/TEF, Pix/cartão processado pelo Vértice, delivery, integração PDV, crédito de consumidor ou marketing. A impressão automática é fase posterior, após equipamentos homologados.

**Coexistência:** o restaurante contrata os módulos desejados e os habilita por flag/entitlement, nunca por alterações destrutivas. Restaurantes atuais sem módulo de comandas continuam com menu externo e comportamento original de chamados. `restaurant_quick_catalog` e `quick_requests` continuam **serviços leves, não produtos nem vendas**.

## 2. Achados reais da base existente e risco de compatibilidade

Código inspecionado em `chore/homolog-cloudflare`, `services/api/src/index.ts` e `database/migrations/0001_initial.sql`:

- A visita/ocupação é `table_sessions`; `client_sessions` controla NFC; `service_requests` separa WAITER e BILL; `quick_requests` mantém os chamados rápidos. A conta de restaurante atual usa `restaurant_accounts`/`auth_sessions`, não identidades por funcionário.
- O cardápio público atual usa o `restaurants.menu_url` externo. A rota `/api/v1/restaurant/dashboard` informa mesas e chamados e a `/api/v1/restaurant/stream` sincroniza via Durable Object/outbox por restaurante.
- **CRÍTICO — BILL:** `POST /api/v1/restaurant/requests/:id/complete` atualmente, no ramo `BILL`, marca o pedido atendido e fecha `table_sessions`, demais chamados e sessões NFC; devolve `tableReleased:true`. No novo módulo financeiro isso é **incompatível** com conferir conta antes de fechar. A mudança tem de ser estritamente condicionada ao entitlement e feita com testes explícitos de regressão.
- **CRÍTICO — liberações manuais/em lote:** `/api/v1/restaurant/tables/:id/release` e `/api/v1/restaurant/tables/release-all` podem encerrar a ocupação mesmo sem módulo financeiro. No modo com comandas, exigir guardas transacionais de saldo/produção e exceções gerenciais auditadas; sem módulo de comandas, preservar os fluxos existentes. Também revisar encerramento por suspensão, exclusão ou arquivamento sem apagar lançamentos financeiros históricos.
- A conta atual limita sessões de operador e não é RBAC individual; **não adaptar PIN de funcionários reutilizando cookies de cliente NFC**, nem supor que operador atual == garçom. Criar fluxo de autenticação staff separado, coexistindo com o painel de restaurante legado.

## 3. Modelo de dados proposto (migrações D1 **aditivas**, sem SQL aplicado)

Entidades e obrigações sugeridas; nomenclatura técnica final sujeita a revisão de esquema, índices e capacidade D1:

| Entidade | Finalidade e invariantes |
| --- | --- |
| `restaurant_modules` / `restaurant_operation_settings` | Entitlements administrativos e flags de operação separados, versionados, default **OFF**; modo de origens, aprovação NFC, setores, fluxo, cadeira, impressão, rateio e política de cancelamento |
| `staff_users`, `staff_roles`, `staff_permissions`, `staff_role_grants`, `staff_overrides` | Identidade única por empregado e restaurante, PIN **derivado com salt**/seguro, status, roles, overrides limitados, auditoria e revogação |
| `staff_devices`, `staff_sessions` | Dispositivos aprovados, confiança revogável, sessão de curta duração, bloqueios e limites; gerente com MFA |
| `menu_categories`, `menu_products` | Catálogo por restaurante, preço em **centavos inteiros**, foto e descrição, setor padrão opcional, estado `ACTIVE/SOLD_OUT/ARCHIVED`, versão e ordenação |
| `table_seats` ou snapshot/versionamento de layout | Posição `seat_number` por mesa, render automático; alterações rastreáveis, sem perder referências em pedidos antigos |
| `checks` / `check_rounds` | Comanda da ocupação e rodadas de envio. Uma comanda por `table_session_id` ativa (ajustar se houver regras posteriores), com versionamento concorrente |
| `order_items` | Itens por rodada, `origin=WAITER/NFC`, `seat_id` **opcional**; `origin=NFC` exige `seat_id=NULL` e classificação `SHARED`; quantidade, preço, nome e setor congelados no envio |
| `production_stages`, `production_item_state`, `order_events` | Etapas configuradas mapeadas para marcos canônicos; estados individuais, origem e operador, transições serializáveis e eventos auditáveis |
| `financial_entries`, `payment_records`, `shared_split_allocations` | Ledger imutável de débitos, ajustes, descontos, estornos e pagamentos externos; rateio igualitário; conta e saldo derivados, sem UPDATE arbitrário do total |
| `print_jobs`, `print_attempts`, `print_profiles` | Fila persistente **manual** e registro de tentativa/reimpressão por versão do ticket, setor, terminal e funcionário; seleção da impressora preferencial ou reserva na UI (não detecção física automática na fase 1) |

**Integridade obrigatória:** FK composta por restaurante e registros, chaves idempotentes por comando, índice único para vinculação de comanda/ocupação, validação contra mesa ativa, versão `expectedVersion`/concorrência para operações financeiras ou de estados, transições e ledger append-only, timestamps UTC, auditoria mínima sem PII vazada ao WebSocket.

**Risco de custo/desempenho:** índices necessários para `restaurant_id + active occupancy + status/station`; consultas paginadas por estação e conta; não publicar sem exercitar limites da D1, WebSockets/DO, utilização de fotos e retenção de eventos.

## 4. Regras funcionais e estados de ponta a ponta

### 4.1 Catálogo, disponibilidade e visualização

- Gerência/funcionário autorizado cadastra categoria/produto (descrição, foto, preço e setor). Toda alteração **salva com sucesso e validada pelo servidor** aparece imediatamente no cliente NFC e no painel do garçom; usar invalidação de cache/versionamento e ETags sem deixar pedido usar preço desatualizado.
- `SOLD_OUT` deixa produto visível com indicação de esgotado, mas API **rejeita novo pedido**. Produto arquivado não desaparece de comandas históricas; produto removido não afeta itens enviados.
- No modo legado, `menu_url` permanece funcional. Habilitar menu nativo por restaurante sem substituir o endereço ou fluxos anteriores de forma irreversível.

### 4.2 Comanda e rodadas

- Uma mesa com ocupação ativa mantém comanda aberta. Garçom escolhe mesa, visualiza mapa gerado a partir do número de cadeiras, seleciona cadeira ou mesa, escolhe itens do cardápio, quantidades e observação curta e **envia uma rodada**. Pode acrescentar rodadas posteriores.
- Pedidos NFC são associados somente à mesa, sempre coletivos, e entram em `AWAITING_APPROVAL` (configuração de confirmação por garçom) ou são aceitos e roteados aos setores automaticamente. No modo sem pedido pelo NFC, a página mantém o cardápio apenas consultivo. Autorização por configuração aplicada no backend.
- Cada rodada aceita confirmação total. A granularidade de status é **por item**, com agrupamento por setor; fases personalizadas são apresentacionais, mapeadas a marcos canônicos.
- Não salvar pedidos offline: se a API estiver inacessível, as operações mutantes ficam bloqueadas com erro explícito e recuperação por reconsulta. Uma resposta perdida não pode levar a clique duplo/cobrança dupla; consultar idempotência antes de tentar novamente.

### 4.3 Máquina de estados de produção (proposta de contrato canônico)

`DRAFT` (somente local online / não enviado) → `AWAITING_APPROVAL` (apenas NFC com revisão) → `RECEIVED` → `IN_PREPARATION` → `READY`. **Transição para READY grava simultaneamente evento de entrega automática `DELIVERY_AUTO_RECORDED` com `deliveryEvidence=AUTO_ASSUMED`, jamais afirma entrega física.** `CANCELLED` é possível por garçom autorizado a partir dos estados operacionais permitidos, inclusive após início do preparo, com aviso de cancelamento ao KDS.

- `READY` não pode ser confundido com `CANCELLED`, nem desfazer a entrega presumida sem evento compensatório. Uma disputa de mudança simultânea precisa retornar `409` e reconsultar estado.
- Cozinha vê alterações/cancelamentos e pode registrar preparo/pronto. Salão exibe **por mesa e item** o aviso de pronto, mesmo que outros itens permaneçam em preparo. Aviso de "entrega presumida" não representa prova física.
- Se status personalizados ocultarem ou eliminarem marcos básicos, configuração deve ser recusada, mesmo que o restaurante deseje simplificar o painel. Diferenciar `operationalState` do nome do estágio exibido.

### 4.4 Cancelamento, cobrança e histórico

- **Qualquer garçom** pode cancelar a produção ou pedir alteração do item em preparo; registrar autor, motivo e versão e avisar o setor imediatamente. Alteração de item já confirmado deve ser feita por cancelamento/compensação + novo item/rodada, preservando histórico; não sobrescrever item enviado.
- **Somente caixa/gerente** registram desconto ou estorno financeiro. O cancelamento operacional por garçom não implica apagar valor: aplicar política por restaurante e registrar evento financeiro independente; o saldo só muda em ação financeira validada.
- Se a cozinha marcou READY quase no mesmo instante de cancelamento, operação concorrente deve resolver com estado do servidor e histórico legível, sem produzir um "cancelado e entregue" fictício.

### 4.5 Mesas, cadeiras e transferências

- Configura-se a quantidade de cadeiras e a UI gera mapa visual + lista numerada. Adicionar cadeira durante sessão é permitido; remover cadeira com consumo exige **transferir seus itens** antes. Não apagar registros históricos ou mudar a autoria original de consumo anterior.
- Garçom com permissão específica pode transferir itens/cadeiras ou toda a mesa, com histórico de origem/destino, conferência de ocupações e prevenção de transferência cruzada entre restaurantes. Não incluir junção de várias mesas em uma conta nesta versão.

### 4.6 Caixa, rateio e fechamento

- Saldos calculados no servidor em centavos: débito de itens + ajustes autorizados − descontos/estornos − pagamentos externos lançados. `cashier` e `manager` autorizados; o sistema registra o meio externo informado, valor, horário, funcionário, referência não sensível e eventuais correções como **novos lançamentos**, nunca sobrescreve a cobrança anterior.
- **Consumo NFC sempre coletivo:** dividir **igualmente entre os N participantes da conta** no fechamento, mantendo origem SHARED. Definir N explicitamente, não assumir cadeira ou número de celulares; dividir em centavos, e distribuir o restante de forma estável por índice. Rateio financeiro não reclassifica produto NFC como pedido individual.
- A conta por cadeira de itens lançados pelo garçom é exibida separadamente. Evitar dupla contabilização entre total da mesa, valor da cadeira e rateio coletivo. Pagamentos parciais abatidos do saldo; na ausência de regra adicional, apenas caixa/gerente registram o pagamento.
- No módulo de comandas: pedido `BILL` informa equipe/prepara pré-conta. Atender chamado **não libera a mesa**. Fechamento só depois de contabilizar valores, pendências operacionais e confirmar quitação (ou exceção gerencial registrada como ajuste/baixa explícita). Em modo legado, preservar o ramo de encerramento atual.
- Liberação manual, em massa, exclusão/suspensão de restaurante e troca de mesa não podem fechar a comanda ativa com saldo não tratado; exigir guardas transacionais e operação de contingência gerencial, sem apagar histórico.

### 4.7 Impressão e KDS

- KDS é a **interface primária** e funciona sem impressora. Setores configuráveis, painel de itens agrupados, sinalização de preparo/pronto/cancelamento, atualização em tempo real e reconsulta/reconexão.
- Fase inicial: um funcionário autorizado abre o pedido ou job e aciona `Imprimir`/ `Reimprimir`; impressão manual via interface/browser e impressão térmica somente nos modelos homologados. Guardar `PRINT_REQUESTED`, `PRINT_UI_OPENED`, `PRINT_MANUAL_CONFIRMED` se houver confirmação humana; **não declarar `PRINTED` físico automaticamente**. Reimpressão leva indicação `2ª VIA` e identificador original.
- Fila persistente e notificações apontam pedidos ainda sem tentativa, impressão com falha relatada ou solicitação de reimpressão. Impressora reserva é opção de seleção manual. **Impressão automática, serviço local, ACK da impressora e failover automático ficam expressamente para etapa posterior**, mediante homologação física.
- Falha de impressão nunca apaga ou duplica item nem dispara outra rodada automaticamente.

## 5. Matriz inicial de perfis/permissões (hipótese operacional para homologação)

| Ação | Garçom | Cozinha | Caixa | Gerente |
| --- | :---: | :---: | :---: | :---: |
| Ver mesas/chamados autorizados | ✓ | leitura operacional | ✓ | ✓ |
| Criar rodadas e vincular cadeiras | ✓ | — | configurável | configurável |
| Confirmar NFC pendente | configurável | — | — | ✓ |
| Cancelar/alterar preparo | ✓ | conforme override | — | ✓ |
| Registrar etapas/pronto | conforme override | ✓ | — | ✓ |
| Transferir cadeira/mesa | se autorizado | — | se autorizado | ✓ |
| Ver, dividir, ratear e registrar pagamento externo | consulta autorizada | — | ✓ | ✓ |
| Desconto/estorno financeiro | **não** | **não** | ✓ | ✓ |
| Imprimir/reimprimir | configurável | configurável | configurável | configurável |
| Publicar cardápio e marcar esgotado | se autorizado | se autorizado | se autorizado | ✓ |
| Configurar funções operacionais | — | — | — | gerente autorizado |
| Entitlements, instalação e integrações | — | — | — | **TOORU** |

**Regra superior:** configurações individuais não concedem a garçons permissão para estornar/descontar, mesmo que o editor visual de papéis tente; somente caixa ou gerente são permitidos por decisão expressa. Autenticação individual + PIN vinculado a dispositivo aprovado, lockout, hash seguro, CSRF, cookies httpOnly e auditoria. Login reforçado no gerenciamento, acesso revogável. A política atual de 3 operadores no painel legado não deve ser aplicada cegamente aos novos dispositivos.

## 6. Contratos de API planejados (somente desenho; rotas NÃO existem)

Todas as rotas sugeridas começam com `/api/v1`; backend valida tenant, staff session, permissão, ocupação, módulo contratado e versão concorrente.

| Domínio | Exemplos de recursos futuros | Operações |
| --- | --- | --- |
| Habilitação/configuração | `/restaurant/modules`, `/restaurant/operation/settings` | Read-only de plano ao restaurante; escrita de operação com versão |
| Funcionários | `/restaurant/staff`, `/restaurant/staff/sessions`, `/restaurant/staff/devices` | Criar/revogar, aprovar aparelho, PIN/MFA e perfil |
| Cardápio | `/restaurant/menu/categories`, `/restaurant/menu/products` | CRUD auditável; edição imediata, preço e esgotado |
| NFC público | `/public/tags/:tagId/menu`, `/public/tags/:tagId/orders` | Consultar itens, criar pedido coletivo idempotente |
| Garçom | `/restaurant/checks/:id/rounds`, `/restaurant/orders/:id` | Enviar rodada, conferir aprovação NFC, alterar/cancelar |
| KDS | `/restaurant/kitchen/stations`, `/restaurant/kitchen/items/:id/status` | Listar por setor, mudar estado por item |
| Caixa | `/restaurant/checks/:id/summary`, `/restaurant/checks/:id/payments`, `/restaurant/checks/:id/close` | Contas, rateio, desconto, pagamento e fechamento |
| Impressão manual | `/restaurant/print/jobs`, `/restaurant/print/jobs/:id/attempts` | Criar/ver job, iniciar tentativa e registrar reimpressão |

**Não duplicar API/coleções por tela.** Cada ação gera log e `sync.required`/evento por tenant na outbox existente; os painéis fazem reconsulta de snapshot quando necessário. Proteger dados pessoais: nomes/telefones de clientes nunca em payload público de evento e sem necessidade de exibição na cozinha. Uma leitura do painel KDS não concede acesso financeiro.

## 7. Fluxos canônicos e estados entre painéis

### Fluxo A — pedido do garçom por cadeira
1. Login staff/PIN e validação do dispositivo → escolher mesa ativa e cadeira numerada.
2. Escolher produto ativo, quantidade e observação curta → servidor valida preço vigente e `expectedVersion`.
3. Confirmar rodada → gravar itens/snapshots e publicar evento atômico; permitir novas rodadas na comanda.
4. KDS vê itens por setor → cozinha atualiza estados → READY gera evento `DELIVERY_AUTO_RECORDED` e alerta ao salão.
5. Caixa mostra preço na cadeira e itens coletivos na mesa → registros de pagamento externo/ajustes → fechamento.

### Fluxo B — pedido NFC coletivo
1. NFC conserva identificação opcional e botão de chamado; menu interno somente se habilitado.
2. Cliente escolhe itens; servidor valida sessão NFC, restaurante, produto disponível e módulo.
3. Conforme opção do restaurante: pedido aguarda aprovação de garçom **ou** vai ao setor automaticamente; rejeitar duplicação por idempotency-key.
4. KDS opera; item permanece coletivo, sem cadeira; rateio igualmente calculado na pré-conta para N participantes.
5. Solicitar conta pelo NFC notifica a equipe e gera conferência; não fecha visita até confirmação financeira.

### Fluxo C — cancelar depois do preparo iniciado
1. Garçom autorizado aciona cancelamento com motivo → API valida versão da produção e grava evento.
2. KDS recebe cancelamento com destaque e sem perder histórico; item não some das telas antes da ciência da equipe.
3. Se há valor a ajustar, **caixa/gerente** aplica política financeira; só então o ledger muda. Impressões anteriores permanecem identificáveis.

### Fluxo D — falhas de internet/impressão e reconexão
1. Perda de conexão ou API indisponível → bloquear mutations e mostrar estado offline; não criar pedidos na fila local.
2. Retorno → revalidar identidade e recuperar snapshot da comanda/status/catálogo e job print; operador retoma do estado servidor.
3. Impressão não confirmada → registrar tentativa, permitir seleção manual de reserva e reimpressão auditada sem reenviar à produção.
4. Nunca interpretar `WS delivered:0` como entrega a operador; reconciliar via snapshot.

## 8. Plano de execução por módulos — sem datas fictícias nem deploy neste PR

Cada módulo demanda **branch de feature a partir de homologação**, migração aditiva com rollback de código compatível, testes unitários, integração SQLite e HTTP/WS, PR, CI, homolog e aceite. `main` permanece intocada até autorização comercial futura.

| Ordem | Pacote de implementação | Entregáveis | Gate para seguir |
| --- | --- | --- | --- |
| **P0** | Contratos, baseline e flags | Aceite das decisões abertas, testes de regressão legados, mapa da migração, entitlements por unidade default OFF, especificação de estados | Nenhum restaurante legado alterado, nenhuma migrations destrutiva |
| **P1** | Catálogo central e disponibilidade | Categorias/produtos/fotos/preço/esgotado, versões, modo menu nativo opcional mantendo `menu_url` | NFC legado intacto; preço/estoque lógico atualizado imediatamente e sem pedido esgotado |
| **P2** | Identidades, perfis e cadeiras | Staff individual PIN/device/MFA, papéis/overrides, mapa automático, vínculo com ocupação | Permissões servidor e separação total entre restaurantes; não quebrar 3 sessões do legado |
| **P2-UX (trilha visual paralela)** | Redesign exclusivo do Painel do Restaurante | Aplicar linguagem visual do Figma *Task Boards Dashboards — Community*, referência Blue Gray, frame `5094:11688`; layout, navegação, hierarquia, cartões de mesas/chamados, responsividade e estados visuais. **Nenhuma alteração de solicitações, ações, API, D1, WebSocket, autenticação, sons ou regras de negócio** | E2E funcional + teste visual desktop/mobile, confirmação de todos os chamados e botões, CI e aceite visual; branch/PR exclusivo, sem deploy automático |
| **P3** | Motor de comanda e novos pedidos | Checks, rodadas, itens/snapshots, pedidos por garçom e NFC coletivo configuráveis, aprovação opcional, cancelamento auditado | Idempotência, concorrência, filtros tenant, preço congelado e nenhuma duplicação |
| **P4** | KDS e salão | Estações, estados por item, etapas personalizáveis, READY→registro automático de entrega presumida, aviso ao salão, reconexão | Notificação e snapshot fiéis; sem perdida de itens ou status confundidos |
| **P5** | Impressão manual e fila auditável | Print jobs, layouts/ticket por setor, abertura manual, reimpressão, seleção de reserva e falhas | Sem depender de impressora física para KDS; sem impressão automática anunciada |
| **P6** | Caixa, rateio, pagamentos e BILL seguro | Ledger, rateio igual, cadeira, desconto/estorno somente caixa/gerente, pagamento parcial, fechamento; guards em BILL, liberações em lote/manual | Nenhum saldo perdido ou encerramento indevido; restaurante legado mantém encerramento anterior |
| **P7** | UX/empacotamento e prova de operação | Configurações por unidade, habilitação por plano, treinamento, dispositivos e modelo de impressão homologados, carga e E2E | Plano comercial técnico, testes remotos, segurança, backup e autorização de lançamento revalidados |

**Escopo formal da P2-UX:** somente a interface autenticada `/restaurante` do Vértice (e telas do próprio painel que venham a ser adicionadas por P2/P3). **Não redesenhar** Admin TOORU, página NFC do cliente, KDS independente, backend, schema, contratos de API ou comportamento. Preservar prioridade dos chamados de conta, status, ordenação, agrupamento, filtros, identificação opcional, histórico, sons e notificações, reconexão, chamados rápidos, liberar mesa e qualquer outra ação já existente; manter integrações e dados exatamente como estão. Referência aprovada no Revendas: [design system Blue Gray](https://github.com/KaueBrunoLopes/orquestrador_revenda_geladeiras/blob/main/docs/design/DESIGN_SYSTEM.md) e [Figma original](https://www.figma.com/design/ITcxbWxNIjNFrV1hUP3M3f/Task-Boards-Dashboards--Community-?node-id=5094-11688). Adaptar cores e marca do restaurante e manter os temas claro/escuro. É referência de linguagem e estrutura, **não autorização para copiar ativos sem licença**. Executar em branch isolada e em paralelo à automação do backup e ao P2-B; juntar após testes, sem impor um novo bloqueio às features funcionais. Status atual: **PLANEJADO, não implementado**.

**Observação sobre dependências:** embora P6 venha depois de P3, definir o contrato financeiro **antes de modelar itens de P3** para evitar migração de preços/tributação posterior. Em P4, o aviso do salão não deve exigir ticket impresso.

**Entrega posterior opcional, fora do compromisso inicial:** agente local + impressão automática homologada, com autenticação, ACK e failover; abertura de PR própria e avaliação de custo/suporte.

## 9. Critérios de aceite e testes de não regressão

**Regressões legadas obrigatórias (base):**
- NFC por tag permanente, abrir/fechar sessão e revogação; botões chamar garçom, pedir conta, catálogo rápido e link do cardápio externo no modo legado;
- sessões e MFA atuais, acesso admin, configuração por tenant, branding, Google Review, identificação de clientes e expurgo LGPD; sem alteração de retenção sem avaliação;
- dois restaurantes A/B isolados e operadores múltiplos, D1/outbox/WebSocket e reconsulta, logs sem PII/segredos;
- `BILL` legado conclui e libera mesa somente quando **não** há módulo financeiro; com comandas ativas, a mesma ação jamais libera ou fecha com saldo aberto, inclusive em conclusão simultânea;
- bloqueio também para `release-all`, `manual release`, suspensão e exclusão/arquivamento quando houver comanda ativa com saldo (salvo exceção auditada);
- flag OFF por default e ausência de efeitos colaterais ao instalar migration aditiva.

**Novos testes obrigatórios:**
- alteração de preço/esgotado no meio de um pedido; pedidos anteriores mantém valor e novos rejeitam preço/estado antigo;
- NFC coletivo nunca é reatribuído a cadeira; rateio entre 3 participantes de R$ 10,00 resulta em R$ 3,34 + R$ 3,33 + R$ 3,33, total exato;
- transferência de cadeira/mesa com consumo e pagamentos existentes; sem duplicar ou perder valores;
- 2 garçons enviando a mesma rodada simultaneamente; idempotência garante uma única comanda/lançamento;
- cancelamento simultâneo ao READY; autorização de gerente para **ajuste financeiro**, mas garçom pode cancelar operacionalmente;
- KDS desconectado, reconsulta, atualização parcial e duplicação de eventos; nenhuma nota some ou é marcada pronta duas vezes;
- fluxo de impressão manual sem impressora: job permanece e indica estado desconhecido, reimpressão auditada; não há envio automático;
- login PIN por funcionário e dispositivo revogado, bloqueio de tentativas, MFA da gerência; permissão de garçom nunca concede estorno, ainda que override indevido;
- pagamentos externos duplicados, reembolso/correção, centavos e saldo negativo; bloquear encerramento até total reconciliado.

**Bloqueios P0:** divergência financeira, exposição entre tenants, pedido confirmado perdido, abertura NFC indisponível para restaurante legado, impressão declarada sem evidência, sessão revogada ainda operante ou fechamento indevido de mesa. Nenhum CI verde local comprova produção segura.

## 10. Controles de arquitetura e processo de aprovação

- O projeto já mantém política `Free-first`, mas o aumento de tráfego por funcionário/KDS e registros de pedidos pode exigir Paid antes do lançamento; monitorar uso real em homologação e confirmar custos.
- Logs e métricas distinguem `PEDIDO_ACEITO`, `KDS_RECEBIDO`, `PRONTO`, `ENTREGA_PRESUMIDA`, `IMPRESSAO_SOLICITADA`, `TENTATIVA_IMPRESSAO`, `FECHAMENTO`; não prometer SLA nem prova física onde não existe.
- Entitlements e configurações são separados de papéis: TOORU define módulo contratado; gerente controla conteúdo e operação dentro do contrato.
- Migrar por etapas e com flags: **instalação de tabelas aditivas não ativa operação nova**. Rollback de Worker não reverte automaticamente D1; não bloquear convidados por falha do novo KDS.
- Infraestrutura de produção, `main` e regras Cloudflare atuais estão **fora deste PR**. Nenhum deploy ou uso de clientes reais está autorizado.

## 11. Decisões complementares aprovadas e dependências externas

**Três decisões aprovadas pelo proprietário em 24/11/2026:**
1. N participantes do rateio NFC **informado pelo caixa**, sem inferir cadeiras ou dispositivos; parcelas em centavos, diferença de arredondamento distribuída de modo estável.
2. Cancelamento operacional mantém cobrança **até ajuste autorizado** por caixa/gerente, registrando evento financeiro independente.
3. Gerente só encerra com pendência mediante **baixa/ajuste explícito e justificado**; nada é apagado silenciosamente.

**Entrega automática já aprovada:** `READY → DELIVERY_AUTO_RECORDED` com `deliveryEvidence=AUTO_ASSUMED` e alerta ao salão, sem afirmar comprovação física.

**Dependências de terceiros que não impedem P0/P1:** cadastro de dispositivos, tokens Cloudflare e políticas WAF/Access, aprovação de compra de impressora homologada, DNS/domínio de produção, eventual plano pago, tributação efetiva e preços de venda. Quando precisarem de ação do proprietário, pedir apenas configuração administrativa; nunca pedir segredos em chat.

**Limite desta autorização:** implementar e testar novos módulos em branches de desenvolvimento e, após revisão/testes e salvaguardas de D1, homologação. Produção/`main` continuam bloqueadas até go-live explícito.
