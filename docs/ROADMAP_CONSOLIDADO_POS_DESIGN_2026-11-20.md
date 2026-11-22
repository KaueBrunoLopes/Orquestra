# ORQUESTRA — Roadmap consolidado após conclusão provisória do design (20/11/2026)

**Projeto:** SaaS multi-restaurante TOORU por tag NFC, URL HTTPS permanente por tag.  
**Branch de referência e integração:** `chore/homolog-cloudflare`, baseada no commit `34d6937249b4bd1edc5376f66d04f931a1b70a1c`.  
**Status deste documento:** planejamento de produto **proposto**, atualizado com a decisão de 21/11/2026: **não haverá piloto em restaurante real; o primeiro restaurante será implantado diretamente em produção, somente após todos os gates técnicos, operacionais, jurídicos e comerciais de liberação**. Este plano não autoriza automaticamente novas funções, migrações nem publicação.  
**Ambientes protegidos:** `main` / produção e `TOORU_LP` continuam intocados.  
**Fontes:** código e docs de homologação, decisões DEC-001–DEC-046, issue #27 e demais issues ainda abertas. Os documentos `docs/spec_v1_2/` são a base de regras históricas; suas declarações de "não autorizado" não refletem as implementações posteriormente autorizadas em homologação.

> **Atualização de planejamento 21/11/2026 — pré-produção:** a linha de base e a sequência 3.8 abaixo são um retrato histórico de 20/11. Os recursos 3.8-A/B/C/D/E e melhorias do painel foram implementados depois, em homologação. A solicitação mais recente adiciona a **Etapa 3.9 — Identificação de clientes NFC e Base por Restaurante**, antes de iniciar os gates finais de produção. Ver [especificação 3.9](ETAPA_3_9_IDENTIFICACAO_CLIENTES_NFC.md). **A nova etapa está apenas planejada**, não implementada; nenhuma migração/API foi executada. `main` segue intocada, implantação comercial bloqueada. A antiga descrição "sem coleta de nome/telefone" passa a valer quando a identificação estiver **desativada**. O aceite jurídico anterior não cobre automaticamente essa nova finalidade.

## 1. Linha de base: o que já existe em homologação

| Área | Implementado (evidências recentes) | Pendente |
|---|---|---|
| Cliente NFC | `/t/{publicTagId}`, marca e capa do restaurante, cardápio, garçom/conta, feedback, skeleton/glass, bloqueio de duplicidades | Aceite funcional e acessibilidade real em dispositivos; novas opções abaixo |
| Operação restaurante | `/restaurante`, fila priorizada BILL, WebSocket, ações por mesa, mesa liberada após conta, 3 sessões/24 h, som, histórico mensal/CSV, modos Auto/Confortável/Compacto salvos no D1 | Testes de operação com pessoas/dispositivos reais, escala, mobile e recuperações excepcionais |
| Admin TOORU | Cadastro, logo/capa/cores/mensagem, mesas/tags, credenciais, MFA/recuperação, auditoria, KPIs, diagnóstico limitado | Revisão de segurança, tratamento formal de chamados de suporte, conformidade, governança e futuras configurações |
| Infraestrutura | Worker, D1, Durable Objects/WS, outbox, Cron, CI e deploy homologação; migrações até `0007` | Backup externo comprovado, restore isolado repetível, observabilidade e alertas 24 h, domínio canônico e liberação de produção |

**Aceite do design:** proprietário declarou o design finalizado *por enquanto*; não equivale a testes de uso real, QA funcional ou liberação comercial.  
**Regras inalteráveis:** URL física de cada tag NFC não muda; apenas 1 pendente por tipo/ocupação no modelo atual; BILL priorizada; concluir conta encerra pendências e revoga a ocupação/sessões; até 3 sessões operacionais; histórico por mês calendário, expurgo a partir do dia 5, auditoria por 30 dias; TOORU administra marca/cardápio.

## 2. Quatro propostas e melhor momento de implantação

### 3.8-A — Conteúdo complementar autogerenciável pelo restaurante (primeira entrega)
**Consolidar informações úteis e redes sociais em um mesmo conjunto de configurações e experiência mobile.** Menor risco operacional; cria base para os links de avaliação mais tarde.

- Configuração por restaurante no próprio painel `/restaurante` para textos públicos de **Wi-Fi de visitantes (SSID ou instrução), horários, recursos de acessibilidade, orientações úteis**, com opção de ativar/desativar cada campo.
- Links opcionais de Instagram, Facebook, TikTok, WhatsApp e site; validar somente formatos seguros, impedir esquemas de URL inseguros, abrir destinos externos sem compartilhar token/sessão via Referer. Não inventar link quando campo vazio.
- UX NFC: um acesso secundário discreto **Informações** que abre painel/bottom sheet; redes sociais são agrupadas ali, sem adicionar muitos cartões à home imersiva.
- Segurança: a URL pública NFC é permanente e pode ser copiada. **Não publicar senha de Wi-Fi interno**; permitir apenas Wi-Fi de convidados e informação explicitamente designada pública, com aviso claro ao administrador que os dados serão visíveis pelo link.
- Autoridade: restaurante poderá gerenciar **somente informações úteis, perfis e opções de atendimento**, não logo, cores e cardápio (DEC-027 permanece: TOORU gerencia identidade e cardápio).
- Testar fallback ausente, edição de duas unidades simultâneas sem leitura cruzada, responsividade, contraste, teclado e links externos. Evitar tabelas redundantes quando uma estrutura de configurações limitada for suficiente.
- **Não exige atualização de chamadas WAITER/BILL, WS ou modelo de fila.**

### 3.8-B — Solicitações rápidas configuráveis (maior impacto operacional)
**Evolução do domínio de chamados; deve ser um pacote separado e protegido por testes de segurança/integridade antes da migração.**

- Restaurante ativa/desativa itens de catálogo como **Água, Guardanapos, Talheres, Gelo**, podendo escolher rótulos controlados e reordenar a lista; opções desativadas não aparecem ao cliente.
- Tela NFC: ação **Solicitações rápidas** com bottom sheet ou lista discreta; envio não requer cadastro ou dados pessoais; confirmação real somente após persistência pela API. Não reintroduzir o bloco de histórico "Suas solicitações" rejeitado pelo proprietário.
- Painel da equipe: mesma fila lateral à direita, com item, mesa, espera e ação `Atender chamado`; mesma atualização WS/outbox, histórico e CSV. Solicitações de **conta permanecem prioridade máxima**, chamadas de garçom não perdem a semântica atual; estabelecer ordem exata dos rápidos antes do desenvolvimento.
- Regras: evitar spam e duplicação **por item habilitado/ocupação** enquanto pendente, inclusive duas tags na mesma mesa; idempotência, limites por sessão/mesa, estado conhecido no cliente; qualquer cancelamento/encerramento de conta fecha também esses rápidos. Não criar pagamento, pedidos de cozinha ou cardápio transacional.
- **Alerta técnico identificado:** `service_requests.type` usa `CHECK(type IN ('WAITER','BILL'))` em SQLite/D1; o índice atual de deduplicação considera `(table_session_id,type)`. Não basta adicionar um terceiro botão ou inserir qualquer item no campo `type`. Antes do PR de D1, comparar explicitamente extensão com migração controlada versus tabela vinculada ao chamado para evitar reconstrução arriscada; manter consistência dos históricos, retenção, request_events, request_participants, outbox e mensagens WS. Testar em SQLite descartável e D1 homolog isolado com backup/rollback documentado.
- Limites da primeira implantação: quantidade máxima configurável de opções e de pendências, códigos/ícones permitidos, política de "outros" sem texto livre na v1 e auditoria das alterações devem ser definidos no refinamento inicial.

### 3.8-C — Convite opcional para avaliação no Google
**Depois de B e próximo da simulação do fluxo completo de atendimento.** Dependência funcional: estado de encerramento da conta e link Google por restaurante.

- Cada restaurante cadastra o **link direto de avaliação** do próprio Perfil da Empresa no Google, com opção de ocultar a funcionalidade. O convite só aparece no **pós-atendimento**, não deve impedir solicitar/fechar conta.
- A conclusão de BILL **encerra a ocupação e revoga sessões NFC** hoje; planejar transição de tela de agradecimento para o aparelho que permaneceu com a página aberta sem conceder novamente acesso para pedir serviços, e sem deixar estados antigos reutilizáveis por cópias do link.
- Abrir a avaliação no Google externamente, por clique voluntário do cliente. **Não** coletar estrelas Google em nossa API, publicar automaticamente, preencher texto, exigir login TOORU, fazer pesquisa seletiva de satisfação para direcionar só positivos, oferecer prêmios ou pressionar cliente a avaliar dentro do estabelecimento.
- Referências oficiais verificadas em 20/11/2026: https://support.google.com/business/answer/16816815 e https://support.google.com/contributionpolicy/answer/7400114.
- Testes: conta concluída vs solicitada mas ainda pendente; cliente fora da página quando equipe finaliza; link inválido/não configurado; bloqueio/remoção de sessão; proteção multi-restaurante; carregamento da página NFC posterior deve iniciar nova ocupação sem reutilizar o convite antigo.

### 3.8-D — Integração e aceite funcional
- Jornadas em homolog: NFC -> informações/links -> rápido -> chamado de garçom -> conta -> finalização -> convite Google.
- Casos concorrentes: duas tags da mesa, dois funcionários, WAITER+BILL+rápidos, liberação excepcional, suspensões, WebSocket desconectado, mobile e telas pequenas.
- Conferir auditabilidade sem dados pessoais e fallback de cardápio, links inválidos, solicitação desativada após abertura, cabeçalhos/CSP e consumo por operação.
- Evidência sanitizada `ID | cenário | esperado | resultado | commit | status` e aceite manual; nenhum QR/NFC físico precisa mudar.

## 2-A. Nova etapa pré-produção — 3.9 Identificação e relacionamento de clientes

**Solicitação nova, autorizada para inclusão no plano, ainda sem ordem de codificação:** cada restaurante poderá **ativar/desativar** a solicitação de identificação via modal na abertura efetiva de uma tag NFC, coletando **nome e telefone**. O vínculo com a sessão/ocupação termina ao encerrar atendimento; o cadastro de clientes do restaurante é separado e mantido com retenção e finalidade legal própria.

**Risco que muda o cronograma:** a versão anterior foi pensada **sem cadastro nominal** de consumidores. Agora haverá dado pessoal, nova migração, gestão de acesso aos registros, fluxo de correção/exclusão e nova verificação de LGPD antes do lançamento. **Não transformar a autorização geral anterior de LGPD em aprovação dessa coleta.**

**Ordem técnica aprovada como proposta:** 3.9-A fluxo e regras UX/privacidade → 3.9-B migração aditiva + API protegida e isolamento → 3.9-C modal NFC, chave no restaurante e seção de clientes → 3.9-D encerramento/retenção/LGPD → 3.9-E testes integrados, NFC físico e aceite. Sem afetar URLs de tags, fila WebSocket, prioridades ou o `main`. O modo desativado reproduz integralmente a experiência atual.

**Recomendação comercial/UX:** exibir a identificação na entrada, mas permitir `Continuar sem identificar` até existir justificativa e decisão expressa para restrição; o cadastro não autoriza marketing automático. O telefone é autodeclarado, não credencial. Não compartilhar clientes entre restaurantes.

**Escopo, APIs, segurança, regras de dados e critérios de teste:** consultar [ETAPA_3_9_IDENTIFICACAO_CLIENTES_NFC.md](ETAPA_3_9_IDENTIFICACAO_CLIENTES_NFC.md).

## 3. Pendências anteriores que NÃO podem desaparecer

### 3.7-C — Encerramento do ciclo visual
- Design declarado aprovado; restam testes reais dos modos de cartões (12/13 mesas; preferência em segundo dispositivo), navegação mobile/tablet/desktop, contraste, foco, leitor de tela, skeleton, fila, modal e sons.
- Revisar issues #14, #15, #16, #19, #21, #24, #32 e #33: ainda abertas no GitHub, mas parte já pode estar implementada em PRs posteriores. **Não reimplementar às cegas**; reproduzir cenários, anexar evidência e fechar/ajustar somente o que se comprovar pendente.

### 4.1 — Segurança e privacidade (P0)
- Testes adversariais de MFA/recovery, sessões revogadas/expiradas, limite de 3 operadores, WebSocket e isolamento multi-restaurante; origem/CSRF, cookies, CSP, Referer de NFC e token de deploy de menor privilégio.
- Verificar Cloudflare Access/WAF efetivamente configurados para as interfaces corretas, sem bloquear a rota pública NFC; segurança do link NFC estático copiado e rate limiting real.
- LGPD: mapear dados coletados pelas novas funções, prazos de retenção e bases legais com revisão jurídica; o cartão Admin "Não avaliada" só muda com evidência formal.

### 4.2 — Integridade, backup e operação (P0)
- Estratégia comprovada de **backup externo diário protegido** e restauração mensal em D1 isolado; Time Travel não substitui backup externo; runbook de contingência e revogação após restauração, com RPO/RTO medidos.
- Validar concorrência real, idempotência, transações, outbox, rotinas de expurgo mensal e auditoria 30 dias, inclusive novos rápidos.
- Observabilidade contínua real: alertas de falha do Worker/D1/DO, atrasos de outbox, logs sanitizados e operação em incidentes. O status mostrado no Admin hoje é checagem sob demanda/5 min, **não** monitoramento 24 h.

### 4.3 — NFC físico, performance e custo (P0/P1)
- Testes físicos iPhone/Android, QR alternativo com **mesma URL NFC**, links permanentes, redes lentas/offline e múltiplos aparelhos.
- Carga real com ~30 mesas, 3 operadores, clientes concorrentes e novas solicitações; latência p95, reconexão, custo e limites Cloudflare Workers/D1/Durable Objects/WS.
- Suíte E2E Playwright e testes de acessibilidade, matrizes Chrome/Firefox/Edge/Safari; reduzir polling só com medição.
- Contrato formal OpenAPI e modularização gradual dos grandes componentes/endpoints após avaliação de risco/benefício.

### 4.4 — Gate de publicação em produção (P0)
- Definir domínio canônico HTTPS definitivo por tag NFC, cookies/CORS/origens, procedimentos e documentação, suporte/SLA, treinamento, backup/restore, política de privacidade/termos e responsabilidades entre TOORU e restaurante.
- **Não haverá piloto em restaurante real.** A primeira implantação comercial ocorrerá **diretamente em produção**, após simulação operacional completa em homologação, evidências das etapas anteriores, ensaio de implantação/rollback, validação da infraestrutura definitiva e aceite explícito do proprietário. Até esse aceite, nenhum restaurante real deve receber uma versão não aprovada.
- Revisar e preparar **antes da publicação** o pacote comercial: cadastro/onboarding, valores de implantação, placas NFC, planos/mensalidades, contratos, faturamento/cobrança, limites/quotas e política de suporte. Separar o que é obrigação operacional para o lançamento do que poderá ser automatizado posteriormente; não pressupor que um módulo de cobrança já exista.
- No primeiro restaurante em produção, iniciar com checklist de ativação, monitoramento reforçado, responsável por incidentes e procedimento de reversão; trata-se de operação oficial, **não** de piloto ou ambiente experimental. Não anunciar LGPD, disponibilidade ou suporte 24 h como comprovados sem evidência.

## 4. Ordenação proposta (sem iniciar código automaticamente)

| Momento | Sequência | Gate para avançar |
|---|---|---|
| Agora | Registrar roadmap e encerrar inspeção do design 3.7-C com poucas provas essenciais | Layout preservado, sem nova função implementada ainda |
| 3.8-A | Info úteis + redes sociais + configurações controladas do restaurante | UX NFC, links seguros, isolamento e campos vazios |
| 3.8-B | Catálogo/configuração -> API/transação -> fila/WS/histórico -> NFC/testes | Migração comprovada, prioridade conta, concorrência e retenção |
| 3.8-C | Link Google + tela opcional pós-encerramento | Revogação de sessão mantida, política Google e acessibilidade |
| 3.8-D/E | Jornadas integradas e contatos institucionais: implementados em homologação após a versão original deste documento | Preservar regressões; não confundir CI com validação remota |
| **3.9-A/B/C/D/E — novo P0 de produto** | **Identificação NFC configurável, cadastro isolado, vínculo por visita, ciclo de vida e revisão LGPD** | **Testes e aceite próprios antes dos gates finais; nenhum dado novo em produção** |
| **4.1–4.3 (revalidados para 3.9)** | Segurança e privacidade, backup/restore, Access/WAF, NFC físico, HTTP/WS, desempenho, custos e suporte | Provas existentes preservadas; cobrir novas rotas e PII; pendências anteriores continuam P0 |
| **4.4** | Gate final jurídico/comercial/técnico de publicação | Sem publicar até todos os P0, revisão da nova coleta e aceite formal |
| Pré-publicação comercial | Precificação, contratos, material NFC, onboarding, suporte, cobrança/faturamento e treinamento | Condições comerciais e capacidade operacional validadas |
| Publicação oficial | Implantar o primeiro restaurante **diretamente em produção**, com monitoramento reforçado e rollback | Autorização explícita, checklist final concluído e contingência testada |
| Pós-publicação | Melhorias não essenciais e automatização de assinaturas conforme demanda | Decisão baseada na operação real em produção |

## 5. Política de execução e decisões em aberto

- **Padrão:** branch derivada da `chore/homolog-cloudflare`, PR pequeno, CI + migração somente D1 homolog quando necessária, deploy Worker e aceite. `main`, produção e site TOORU intocados.
- **Não inventar escopo aprovado:** este documento consolida ideias e propõe soluções; texto de CTA, limite de opções rápidas, prioridade exata entre WAITER e rápidos, campos de Wi-Fi e gatilho exato pós-conta deverão ser confirmados no refinamento funcional antes de cada implementação.
- **Catálogo configurável:** cliente do restaurante pode editar opções de serviço, redes sociais e informações úteis; TOORU mantém a administração de logo, cores, capa, cardápio, mesas e tags; nenhuma expansão de permissão administrativa sem autorização.
- **Coleta mínima e condicionada:** com o recurso 3.9 **desativado**, não exigir nome/telefone nem alterar NFC. Se ativado, coletar exclusivamente dados autorizados e justificados, jamais supor consentimento para marketing, proteger por restaurante e respeitar direitos/retenção. Nenhuma gravação de avaliações Google em D1, nenhum link arbitrário não validado, nenhuma senha de Wi-Fi interno em resposta pública.
- **Status de homologação != produção aprovada.** A aprovação visual do design não equivale a testes de segurança, documentação comercial ou disponibilidade contínua.

## 6. Referências de pendências rastreáveis

- [Issue #27 — Segurança, otimização e organização](https://github.com/KaueBrunoLopes/Orquestra/issues/27) contém controles P0 de backup/Access/WAF, medições e modularização. Alguns subtarefas já estão marcadas implementadas.
- [Issues abertas #14, #15, #16, #19, #21, #24, #32, #33](https://github.com/KaueBrunoLopes/Orquestra/issues) devem ser triadas contra a versão atual, não tomadas automaticamente como bugs ativos.
- `docs/ETAPA_2_PLANO_E_STATUS.md` contém portões históricos 2.1–2.6 de segurança e preparação; eles permanecem obrigatórios na Etapa 4, mas a referência a **piloto em restaurante real** foi substituída pela decisão de **primeira implantação diretamente em produção**, sem dispensar validação prévia em homologação.
- `docs/spec_v1_2/08_Roadmap_Decisoes_Pendencias.md` e `13_Checklist_Aprovacao.md`: regras históricas, decisões NFC permanentes e gates de produção, ainda aplicáveis nas partes não substituídas por decisões posteriores.
