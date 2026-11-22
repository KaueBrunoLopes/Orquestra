# VÉRTICE / ORQUESTRA — Etapa 3.9 | Identificação de clientes NFC e base por restaurante

**Planejamento:** 21/11/2026. **Situação:** requisitos e arquitetura propostos; ainda **não implementados**. **Prioridade:** pré-produção, após as funcionalidades 3.8 e antes do gate final 4.4. **Código e dados de produção:** não tocar. **Plano:** Cloudflare Free-first, sem contratar serviço adicional por antecipação.

## 1. Resultado esperado

Quando o restaurante **ativar** o recurso em seu painel, a abertura de uma tag NFC exibe um modal/bottom sheet de boas-vindas com **nome e telefone**. A informação identifica o visitante **durante a ocupação atual** e, mediante finalidade/base legal adequadamente informada, gera ou atualiza um **cadastro de cliente exclusivo daquele restaurante**.

**Dois registros de finalidades diferentes:**
1. **Vínculo da visita:** associa a sessão anônima deste dispositivo e a ocupação da mesa ao cliente autodeclarado. Validade operacional somente até encerramento/revogação da visita.
2. **Base do restaurante:** cadastro persistente de relacionamento com nome, telefone e marcadores mínimos de recorrência, sujeito à política própria de retenção, solicitação de eliminação e base legal validada. Não preservar sessão/token de visita como autenticação da base.

Não confundir **nome+telefone declarado** com telefone verificado. Não usar o telefone como credencial e jamais revelar dados/histórico de outro cliente a quem informar um número conhecido.

## 2. Comportamento funcional recomendado

### Configuração do restaurante
- Em `/restaurante` > **Configurações** > **Identificação de clientes**, chave **Ativar identificação no NFC** (padrão **DESATIVADA** por restaurante). Mudanças auditáveis, server-side e isoladas por tenant.
- Se DESATIVADA: nenhuma janela de identificação, nenhum POST de cliente, a experiência NFC segue como hoje.
- Se ATIVADA: mostrar a janela **na primeira abertura efetiva e visível de cada nova visita**, depois do `POST /public/tags/{publicTagId}/open` que estabelece sessão por cookie. Não mostrar em preview de GET, carregamento bloqueado, tag suspensa, tela pós-conta ou acesso já identificado na mesma visita.
- **Recomendação de UX para v1:** permitir **"Continuar sem identificar"**. Não transformar nome/telefone em requisito para ver o cardápio, pedir atendimento ou conta sem decisão explícita e avaliação LGPD separada. O restaurante decide se **exibe** a janela, não acessa dados de quem opta por não preenchê-la.
- Nome + celular com validação acessível (Brasil +55; opção internacional a definir antes de codificar); sem CPF, e-mail, nascimento, endereço ou mensagem livre. Mostrar finalidade, link de privacidade e como solicitar correção/eliminação **antes** do envio.
- O modal não deve surgir repetidamente ao atualizar, trocar de aba, desconectar/reconectar ou abrir informação/cardápio na mesma visita; se a visita acabar e outra começar, pode reaparecer.
- Após salvar, apresentar feedback simples **"Obrigado, [primeiro nome]!"**, fechar o modal e seguir o fluxo já existente; em erro, não travar ações essenciais.
- Abrir **mais de um celular na mesma mesa** = sessões/identificações separadas; não reatribuir o nome de uma pessoa a toda a mesa.

### Atendimento e encerramento
- A equipe continua visualizando a fila e a prioridade de pedido de conta. **Não colocar nome ou telefone nos eventos WebSocket/outbox, logs gerais ou CSV histórico de chamados**.
- A base de clientes não altera a identidade permanente das tags NFC, criação de ocupação, deduplicação de chamados, regras de bloqueio ou atendimento.
- Ao concluir a conta, liberar mesa, suspender/bloquear tag, redefinir acesso, arquivar mesa/restaurante, expirar/revogar sessão ou encerrar ocupação, desfazer o **vínculo operacional**; cadastro do restaurante continua sujeito apenas ao ciclo de vida próprio.
- Falhas parciais de cadastro nunca devem criar atendimento fantasma, alterar estado da ocupação, reabrir sessão encerrada ou impedir pedido de conta.
- Se o restaurante desligar o recurso, não mostrar o modal nem criar vínculos novos; definir e comprovar o tratamento dos vínculos ativos e cadastros antigos (desativar coleta **não** é comando de exclusão de dados).

## 3. Dados e API — proposta aditiva

**Fonte da verdade:** D1 existente, sem criar banco novo, sem mudar URL da tag e sem modificar tabelas de chamados. Migração aditiva versionada, apenas após especificação/testes de segurança.

- `restaurant_customer_settings` ou campo equivalente em `restaurant_settings`: `restaurant_id`, `identification_enabled DEFAULT 0`, `updated_at`; validação tenant e auditoria.
- `restaurant_customers`: `id`, `restaurant_id`, `name`, `phone_e164` **protegido**, `phone_lookup_digest` para deduplicação por tenant, `created_at`, `updated_at`, `last_seen_at`, `visit_count`, `deleted_at`/estado de privacidade. Buscar escopo sempre `restaurant_id`; não indexar/exibir telefone em texto puro em logs.
- `customer_visit_links` ou equivalente: `restaurant_id`, `client_session_id`, `table_session_id`, `customer_id`, `created_at`, `closed_at`. Índice de sessão ativa e integridade referencial/tenant; estado encerrado deve ser removido/anônimo no prazo aprovado. Não copiar token/cookie para cadastro duradouro.
- **Preferir:** telefone cifrado com chave gerenciada como segredo + índice HMAC de lookup específico por restaurante; especificar rotação das chaves, backups, campos e pesquisa antes de codificar. Se o desenho de busca exigir outra abordagem, documentar decisão e revisão de segurança. Nome e outros campos pessoais requerem proteção compatível.
- `GET /api/v1/public/tags/{tag}`: publica somente `identificationEnabled` e informações públicas de privacidade, **nunca dados de cliente**.
- `GET /api/v1/public/tags/{tag}/identification`: retorna exclusivamente `identified: boolean` ou estado resumido **da sessão autenticada pelo cookie e tag atual**; não consulta outros clientes por telefone.
- `POST /api/v1/public/tags/{tag}/identification`: CSRF/origem, cookie válido, tag ativa, sessão/ocupação aberta, feature on, validação de nome/telefone, idempotência, rate limit e operação D1 atômica de upsert + vínculo. Sem endpoint público de busca/listagem por telefone.
- `GET /api/v1/restaurant/customers`: listagem paginada/filtrada no tenant autenticado; limites, busca segura e mascaramento quando adequado; nunca listar via rota NFC.
- `PATCH /api/v1/restaurant/settings`: alterna o recurso com validação e auditoria.
- Direitos do titular (correção/remoção/exportação, quando aplicável) só por fluxo autenticado e auditável; v1 pode usar atendimento manual formal, **não** endpoint público que apague cadastro com mero número digitado.
- Não deixar `phone/name` entrar em WebSocket, outbox, D1 audit metadata, Cloudflare logs de request, URLs, analytics de página, links para Google/WhatsApp, query strings ou erros enviados ao navegador.

**Escopo comercial inicial da lista de clientes:** nome, celular, primeira visita, última visita e total de visitas, com busca e paginação. Não incluir automaticamente disparo de WhatsApp, mensagens em massa, CRM de campanhas, importação/exportação CSV ou identificação automática de retornos por telefone não verificado. Essas evoluções dependem de autorização e bases legais próprias.

## 4. LGPD — gate reaberto para nova finalidade

O aceite anterior da LGPD cobriu um sistema **sem** nome/telefone de consumidores. Portanto, **não cobre esta coleta nova**; 3.9 requer inventário, transparência, finalidade, identificação do controlador, política do fornecedor, decisão documentada da hipótese legal e procedimentos de direitos próprios.

- Identificação de atendimento e **marketing/relacionamento promocional** são finalidades distintas. **Nenhuma autorização para marketing está implícita na identificação.** Se futuramente houver promoções, consentimento/base legal e mecanismo de oposição/descadastro específicos deverão ser planejados antes de mensagens.
- O restaurante normalmente determina o uso comercial da base; a relação controlador/operador da TOORU e suboperadores depende de contrato e avaliação por operação, não de suposição automática.
- Definir **prazo limitado de inatividade para cadastros**, eventos de expurgo, solicitações de eliminação/correção e exceções legalmente justificadas. Proposta inicial para discussão: avaliar **12 meses desde a última visita**, **não** adotar sem aprovação jurídica e comercial.
- Encerramento da visita cancela a sessão operacional; **não significa exclusão automática do cadastro do restaurante**, que tem finalidade/prazo próprios. Distinção precisa aparecer na política e na UX.
- Planejar criptografia/segredos, controle de acesso, gestão de incidente, backups/snapshots, restauração sem ressuscitar exclusões, bloqueio de enumeração, número falsificado, dispositivos compartilhados, titular menor de idade e política de exclusão de restaurante.
- Conferir art. 6 e 7 da LGPD e orientações ANPD de legítimo interesse e segurança de pequenos agentes: https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm ; https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/guia_orientativo_hipoteses_legais_tratamento_de_dados_pessoais_legitimo_interesse

## 5. Sequência de implementação e critérios de aceite

| Pacote | Entregas | Gate |
|---|---|---|
| **3.9-A** — Contrato UX e privacidade | Ajustar modal NFC mobile/responsivo, texto breve, estados ativado/desativado/identificado, regra de pular e finalidade da coleta; definir aceites legais e de produto | UX validada, nenhuma coleta sem aviso; comportamento de acesso público decidido |
| **3.9-B** — D1/API segura | Migração aditiva, feature flag OFF, customer + vínculo de sessão, endpoints públicos mínimos, idempotência/rate limit, proteção dos campos e chaves; testes SQL/FKs | Tenant A não lê B; mesmo celular não duplica cadastro/visita; sessão inválida 401/410; NFC imutável |
| **3.9-C** — Interface NFC/Restaurante | Modal de primeira visita, validação, estados de rede, controle nas configurações e seção **Clientes** no painel para lista restrita | Fluxo sem cadastro continua igual; múltiplos clientes por mesa sem confusão; sem dados em WS/logs |
| **3.9-D** — Ciclo de vida e LGPD | Encerramento em todos os caminhos; retenção/expurgo limitado de vínculos, direitos, auditoria segura, política e contratos revisados, backups/restore | Vínculo termina após conta e liberação, cadastro segue regra aprovada; ausência de vazamento e retenção indefinida |
| **3.9-E** — Homologação e aceite | CI, testes SQL isolados, duas unidades fictícias, NFC real iOS/Android, dispositivos diferentes, rede lenta/offline e reconexão; medir custo/capacidade e verificar configuração OFF/ON | Evidência real, revisão jurídica do novo tratamento, aceite do responsável; **sem publicar em produção** |

**Casos críticos:** feature OFF (zero coleta); feature ON com cadastro/pulo; reabertura sem modal repetido; mesmo telefone em duas sessões no mesmo tenant; mesmo telefone em restaurantes diferentes isolados; tabela arquivada; BILL concluído; clientes simultâneos na mesma mesa; outro tenant não lista cliente; POST malicioso sem cookie/tag; phone spoofing não dá acesso à base; cliente solicita exclusão; pessoa com telefone compartilhado; falha ao gravar; logs sem PII; backup/restore; limites Free-first.

## 6. Sequência geral revisada

1. **3.8 e correções atuais:** manter funcionalidades já entregues e estáveis em homologação, não reabrir layout indiscriminadamente.
2. **3.9-A → 3.9-E:** concluir identificação e base de clientes, pois muda finalidade de tratamento, persistência e experiência inicial NFC.
3. **4.1:** revalidar segurança, privacidade, MFA, Access/WAF, segregação de dados e LGPD **também para 3.9**, preservando controles anteriores já provados.
4. **4.2:** validar backup externo/restore isolado, rollback, retenção, Cron e monitoramento de volumes/segredos da nova base.
5. **4.3:** ensaios físicos e remotos autenticados HTTP/WS, mobile, acessibilidade, p95/cotas e NFC real incluindo pop-up.
6. **4.4:** documentação jurídica, contratos, suporte, onboarding, domínio, placas NFC, faturamento, custo e **aceite formal de publicação**. **Sem piloto em restaurante real:** primeiro cliente só entra após esse gate.

**Regra decisória:** não marcar LGPD como definitivamente liberada com base em aceite anterior ao tratamento de nome/telefone; manter `ops/launch-evidence42d.json` com `releaseApproved:false` até documentação e evidência formal. Não alterar gates existentes automaticamente.

## 7. Limites e decisões de produto para refinamento

- **Definido pelo pedido:** restaurante ativa/desativa; tela de identificação na abertura; nome + número; identificação até fim do atendimento; cadastro do restaurante mantido com política própria.
- **Recomendação para aprovação:** identificação voluntária para o cliente ("Continuar sem identificar"), cardápio/atendimento sem barreiras; impedir exigência generalizada até avaliação legal. Se for decidido cadastro obrigatório para solicitar serviços, abrir requisito e análise específica de abandono, acessibilidade e necessidade.
- **A decidir na especificação 3.9-A:** texto do modal, número internacional, anonimização/exclusão de cadastros, prazo de retenção, destino após restaurante ser arquivado, níveis de visibilidade da lista, política de tratamento quando a feature for desligada, confirmação de número (OTP) em fase futura e titular menor de idade.
- **Não autorizado ainda:** implementação, migração, gravação real, cobrança por módulo, divulgação/comercialização, disparos de WhatsApp ou liberação de produção.

**Documento complementar:** `docs/ROADMAP_CONSOLIDADO_POS_DESIGN_2026-11-20.md`. A partir deste adendo, a regra histórica "NFC sem nome/telefone" passa a valer **somente quando a funcionalidade 3.9 está desativada**.

## 8. Implementação inicial em homologação — lote de código 3.9-A/B/C (pré-aceite)

**Implementado no branch de feature para revisão:**
- Migração aditiva `0015_customer_identification.sql`: flag OFF por padrão, cadastros por tenant cifrados, dedup HMAC, visitas agregadas sem ID de ocupação em texto e vínculo de sessão exclusivo.
- Criptografia AES-GCM + HMAC com HKDF e domínio de tenant, chave separada `CUSTOMER_DATA_KEY` em segredo do Worker; nunca no Git. Falha fechada sem chave, inclusive na resposta de metadados NFC. A TOORU precisa configurar a chave em homologação antes de testar cadastro — **não automatizar** esse segredo sem autorização.
- Novas rotas de identificação por cookie/tag, configuração versionada por restaurante e listagem privada paginada; sem PII em outbox, WebSocket, logs intencionais ou histórico CSV.
- Modal de identificação com `Continuar sem identificar`, gestão em aba `Clientes` do restaurante, limpeza incremental do vínculo após encerramento de sessão/ocupação, informação pública de privacidade.
- Regressões e testes da migração, criptografia, isolamento, telas e 4.2 adicionados ao CI.

**NÃO aprovado / NÃO implementado neste lote:** chave provisionada remotamente, testes remotos autenticados, verificação visual iOS/Android, processo formal de correção/eliminação/exportação por titular, política de retenção de cadastro inativo e limpeza automática de cadastro (prazo sujeito a parecer), importação/campanhas/WhatsApp, confirmação de telefone por OTP, proteção de acesso em diferentes perfis operacionais, revisão contratual e lançamento. O texto jurídico é ainda informativo de homologação; a ativação para dados reais depende de aprovação.

**Gate formal:** manter `releaseApproved:false`; foram acrescentados `customer_identity_privacy_signoff` e `customer_identity_e2e_homolog_acceptance` como P0 distintos, ambos **não aprovados**. Os dois aceites anteriores do proprietário permanecem registrados e não foram retroativamente apagados. O lançamento só será liberado com **15 gates** integralmente evidenciados.

**Manual seguro para ensaio real posterior:** em homologação, configurar `CUSTOMER_DATA_KEY` como segredo de 32 bytes aleatórios base64url (método `wrangler secret put CUSTOMER_DATA_KEY --config services/api/wrangler.homolog.toml`) sem divulgar chave. Testar apenas com nome/telefone fictícios, duas unidades, múltiplos aparelhos, opt-out, revogação e demais casos da seção 5. Nenhuma gravação com clientes reais enquanto privacidade, retenção e contratos não estiverem aprovados.

## 9. Etapa 3.9-D — direitos e ciclo de vida do cadastro (segunda entrega)

**Desenvolvimento técnico:** novo painel de gestão de cadastro em `/restaurante` > **Clientes** permite **corrigir nome e telefone** ou **excluir um cadastro** após confirmação exata do nome. A API usa a sessão autenticada do próprio restaurante; não há rota NFC de edição/exclusão de cadastro, nem acesso público por telefone. Todas as alterações são auditadas com identificadores técnicos e **sem** nome, celular ou conteúdo em claro.

- Correção usa atualização condicional (`name_cipher` e `phone_cipher` anteriores), com conflito por alteração concorrente ou telefone duplicado no mesmo restaurante. O registro permanece com o mesmo identificador; número digitado não passa a ser verificado automaticamente.
- Exclusão exige `intent=DELETE_CUSTOMER` e `confirmName` igual ao nome armazenado. As associações pessoais em `customer_identifications` mudam para `SKIPPED`; `restaurant_customers` é eliminado e `customer_visits` removido pela FK em cascata. **O registro da sessão NFC, os pedidos rápidos, a conta e os eventos de atendimento não são apagados nem interrompidos.**
- O Cron agora executa `cleanupInactiveCustomers` após a limpeza operacional. **Teto técnico preliminar de 365 dias desde a última visita** para a base, com expurgo de até 100 cadastros por execução; a escolha jurídica do prazo, backups, procedimento de direitos e encerramento de contrato continuam **pendentes de aprovação** e não podem ser declarados concluídos apenas porque o código existe.
- **Fail closed independente do segredo:** `CUSTOMER_DATA_KEY` válida **e** `CUSTOMER_IDENTITY_LEGAL_APPROVED='true'` são necessárias para coletar via NFC ou ativar o recurso pelo restaurante. Em homologação a segunda configuração permanece ausente, deliberadamente. Não ativar automaticamente; a aprovação é ato formal do responsável, não inferível de testes. Desabilitar a chave ou a aprovação bloqueia nova coleta, mas **não impede** o operador de corrigir/eliminar cadastros existentes caso a chave de criptografia continue disponível.
- O aviso público de privacidade continua marcado como **informativo de homologação**. Corrigir/excluir por operador não comprova titularidade sozinho: atender solicitação de titular exige procedimento verificável, registro mínimo e revisão contratual/LGPD.

**Requisitos para encerrar 3.9-D em termos de negócio:** responsável aprovar finalidade, política de retenção efetiva, prazos de backup/restore, mecanismo de contato e verificação de titulares, evidência de segurança de secrets e revisão do procedimento de exclusão de restaurante. Sem isso, marcar implementação técnica pronta mas aceite jurídico **PENDENTE**.

**Testes:** `customer_identification.test.ts`, `customer_lifecycle.test.ts`, `customer_identification_sql_test.py`, `customer_lifecycle_sql_test.py`, regressões existentes de QR/NFC, conta, solicitações rápidas, Google, WebSocket, auth e privacidade. Faltam execução real com celular, Cloudflare Access/WAF, secret em homolog, cliente sintético, teste remoto multi-tenant, carga e formalização de política (pacote 3.9-E). `main` e produção não são alteradas.

## 10. Atualização do aceite jurídico informado — 21/11/2026

**Declaração recebida do responsável pela TOORU:** “Aprovação jurídica aprovada”, especificamente para a nova funcionalidade de identificação voluntária de clientes por nome e telefone (3.9). O projeto registra o aceite do responsável como `owner_attestation` no gate `customer_identity_privacy_signoff`, com evidência rastreável no [comentário do PR #95](https://github.com/KaueBrunoLopes/Orquestra/pull/95#issuecomment-7072392926).

**Limite da evidência:** essa declaração não foi acompanhada de parecer ou documentação jurídica independente verificada nesta execução. A aprovação informada não substitui os gates separados de contratos/retenção/backups, políticas finais, segurança ou validação E2E com equipamentos reais. Os prazos técnicos de 365 dias ainda devem constar da política de retenção efetiva.

**Próximos passos preservados:** `customer_identity_e2e_homolog_acceptance` continua não aprovado; verificar secret `CUSTOMER_DATA_KEY` sem exibir seu valor, e somente então programar `CUSTOMER_IDENTITY_LEGAL_APPROVED='true'` na configuração restrita de homologação mediante revisão operacional e controle de acesso. **Não ligar a coleta ou alterar `main` automaticamente** por causa deste registro. Cada restaurante ainda mantém a identificação **OFF** por padrão, com acionamento opcional.

**Lançamento continua bloqueado:** `releaseApproved=false`; aprovação jurídica declarada é apenas um dos gates exigidos.

## 11. Visibilidade operacional dos nomes — ajuste 3.9-F

**Motivação:** teste manual com NFC confirmou que o formulário abriu e registrou nome/telefone, porém o painel operacional não mostrava o cliente no card da mesa nem no chamado.

**Entrega:** `GET /api/v1/restaurant/dashboard` autenticado agora traz somente **nomes** (sem telefone) de visitantes identificados da **ocupação atual** e de participantes específicos dos chamados pendentes. A interface apresenta o nome em três lugares: card de mesa (inclusive modo compacto), lista de chamados e detalhe da mesa. Dois celulares na mesma mesa são tratados como pessoas distintas; chamadas únicas/deduplicadas podem ter múltiplos participantes identificados. O nome da pessoa não é adivinhado a partir do primeiro ocupante. Se ninguém se identificar, o atendimento mantém o mesmo aspecto e funcionamento.

**Privacidade/escopo:** a informação é resolvida após `restaurantAuth`, com joins por `restaurant_id`, sessões e ocupação ativa; a chave criptográfica decifra **só o nome** no Worker. O telefone nunca aparece na resposta do dashboard, no card, no chamado, no WebSocket ou na outbox. O HTTP tem `cache-control: no-store`. Ao desligar a identificação, fechar a mesa, revogar a sessão ou apagar o cadastro, os nomes não ficam expostos em snapshots novos.

**Tempo real:** a identidade recém-registrada, corrigida ou eliminada gera `sync.required` com motivo técnico genérico, **sem dados pessoais**. O painel busca a fonte de verdade D1 usando a sessão autenticada. Um `request.created` continua aparecendo imediatamente via delta e tocando som; em seguida, uma atualização HTTP acrescenta o nome sem disparar novo alerta. A recuperação por reconexão/HTTP segue preservada.

**Validação:** testes de funções com criptografia real, 2 restaurantes, 2 celulares, chamados padrão/rápidos, opt-out, cifragem inválida e sem segredo; testes SQLite reais da query, fechamento, desativação, sessão e isolamento; regressões de dashboard, UI, WS, conta, som e quick requests. Falta revisão visual e teste manual final no celular/painel após deploy de homologação. `main` não deve ser alterada.

**Importante:** a feature é sempre opcional por restaurante, e o cliente pode dispensar a identificação. Nomes de visitantes não viram identidade legal verificada nem autorização de marketing.
