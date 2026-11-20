# ORQUESTRA — Etapa 3.6-A | Redesign criterioso do Admin

**Referência visual:** imagem de dashboard administrativo TOORU fornecida pelo proprietário em 20/11/2026. **Direção aprovada para iniciar:** estética SaaS premium com sidebar branca, vermelho-bordô como foco, topo claro, cartões com elevação discreta, ícones consistentes, boa hierarquia e responsividade.

**Política de execução:** uma entrega de cada vez; PR + CI + publicação somente em `chore/homolog-cloudflare` e **aceite visual do proprietário** antes de avançar. Nunca alterar `main`, produção, NFC, D1, sessões, MFA, fluxos de garçom/conta, prioridades, WebSocket ou domínio para trabalhar no design.

## Decomposição em cinco entregas

| ID | Entrega | Conteúdo visual/funcional | Portão de aceite |
|---|---|---|---|
| **3.6-A1** | **Shell: navegação + cabeçalho** | Sidebar com marca TOORU e subtítulo, item **Início** com destaque bordô, restaurantes reais e link operacional preservado; bloco institucional; cabeçalho branco com título/subtítulo e indicação verdadeira de MFA. Layout desktop/tablet/mobile. | Navegar do Início a restaurante e voltar, link do portal operacional abre nova aba, MFA/logout intactos, mobile sem corte/rotação, feedback visual aprovado. |
| **3.6-A2** | **KPIs e resumo inicial** | Cards executivos usando somente dados reais já disponíveis; identificar claramente métricas por período e escopo. Onde necessitar novo backend, avaliar uma API mínima em PR próprio antes de renderizar os valores. | Contagens reconciliadas com os registros reais e consultas limitadas por tenant/permissão; nenhuma métrica ilustrativa com aparência de dado real. |
| **3.6-A3** | **Listagem e filtros de restaurantes** | Tabela visual da referência, com nomes, status, quantidade de mesas *se dados disponíveis*, busca e filtros reais; ação de cadastrar; adequação mobile. | Filtros funcionam, paginação/limites respeitados, dados correspondem à API e botões conduzem a ações existentes. |
| **3.6-A4** | **Painel lateral e auditoria/status** | Módulos de status com *fontes comprováveis* e ações já presentes; organizar auditoria e operações de suporte reais. Não usar selos “LGPD conforme”, “WAF ativo” ou “100% operacional” sem verificação de verdade. | Cada status possui fonte conhecida e texto preciso; ações sem backend são omitidas, sem botões falsos. |
| **3.6-A5** | **Detalhes do restaurante, mesas e NFC** | Área selecionada com cabeçalho do restaurante, abas funcionais para marca, mesas/tags, acessos, configuração e auditoria pertinente, sem esconder ações atuais nem perder dados digitados. | Cadastro, edição, bloqueio/desbloqueio, substituição de tag, senha e MFA preservados; ID/URL NFC imutáveis, mobile e teclado aprovados. |

## 3.6-A1 — O que muda neste PR

- Modifica **somente o Portal do Administrador**: arquivo React do shell e CSS **escopado em `.admin-portal`**. Os componentes operacionais e a página NFC continuam com seus estilos atuais.
- Marca: reaproveitar `/tooru-mark.svg`, sem inventar logo extra; lettering TOORU e “SOLUÇÕES EMPRESARIAIS” são texto na interface.
- Sidebar branca de ~270 px no desktop, ativo em bordô, lista verdadeira de estabelecimentos; no mobile reorganiza o cabeçalho e mantém os estabelecimentos acessíveis em rolagem horizontal.
- Cabeçalho com “Painel Administrativo” e subtítulo “Gestão da Plataforma de Atendimento”. No lugar de sino e avatar logado falsos, usar avatar de **papel administrativo** e selo coerente `MFA ativo` somente na tela após autenticação.
- Respeitar o botão **Início**, os links e rotas existentes, a seleção de restaurante, a recuperação MFA e a sessão operacional independente.
- **Nenhuma busca, filtro, badge de chamado, notificação, plano, vencimento, cota, taxa de atendimento ou status de LGPD inventados.** Esses itens dependem de funcionalidades/dados e ficam sujeitos aos portões A2–A4.

## Critérios de qualidade

1. Responsivo em 320, 390, 768 e 1366 px; o menu de restaurantes deve permanecer utilizável.
2. Contraste adequado para labels e ações (meta WCAG AA), foco por teclado, nomes acessíveis e redução de movimento.
3. Nenhuma mudança nas chamadas de API; conferir que o Admin só aparece após MFA e que `/restaurante` abre em nova aba, sem compartilhar a autenticação.
4. Typecheck + testes Node/SQLite preexistentes + novo teste do shell + build Vite pelo GitHub Actions. Teste automatizado não substitui inspeção visual do navegador.
5. Aceite humano para avançar **somente depois de visualizar A1 na homologação**, sem juntar A2–A5 no mesmo PR.

**Observação:** a referência mostra QR Codes com vencimento e planos de assinatura; a versão do ORQUESTRA utiliza **tags NFC com URL permanente**, e planos/vencimentos/quota **não estão implementados**. A estética serve de referência; essas funções não devem ser apresentadas como existentes.


## 3.6-A2 — Cards executivos da plataforma (aceitos visualmente em 20/11/2026)

**Referência:** quatro indicadores no topo, com ícones bordô sobre fundo rosado, números fortes e cards brancos de raio suave. Sem percentuais de evolução inventados.

| Card | Definição exata / fonte |
|---|---|
| **Restaurantes** | COUNT de todos os cadastros na tabela restaurants, inclusive os suspensos. |
| **Mesas ativas** | COUNT de mesas ACTIVE e não desativadas, vinculadas a restaurantes ACTIVE. Não se confunde com mesas ocupadas. |
| **Chamados hoje** | COUNT de chamados com created_at dentro do dia civil America/Sao_Paulo, abrangendo todas as unidades e status. Janela semiaberta em UTC calculada pelo fuso IANA. |
| **Taxa de atendimento** | (Chamados criados hoje cujo status atual é ATTENDED) / (Todos os chamados criados hoje) × 100, uma casa decimal. Pendentes e fechados sem atendimento continuam no denominador. Zero chamados: indicar **—** em vez de uma taxa falsa. |

- **Escopo:** visão global administrativa TOORU. Não é relatório de restaurante individual. O fuso aparece no subtítulo.
- **Consulta:** apenas um GET /api/v1/admin/overview protegido por adminAuth com MFA, uma única consulta D1 com subconsultas COUNT e somente agregados. Sem migrations.
- **Atualização:** ao autenticar, manualmente com Atualizar e após criar/alterar estabelecimentos e mesas. Sem polling novo. Um erro de KPI não impede a administração.
- **Responsividade:** quatro cards no desktop largo, dois no tablet e cartões compactos no mobile, com foco visível por teclado.
- **Fora de escopo:** tendências percentuais, planos/vencimento, filtros, busca global, notificações, indicadores de proteção não verificados e quotas comerciais.

**Aceite:** conferir contagens em dados de teste, mesas bloqueadas/desativadas, virada do dia no fuso, denominador zero, erro de rede, MFA obrigatório e atualização. Os testes Node + SQLite não substituem aceite visual em navegador antes de A3.

## 3.6-A3 — Catálogo de restaurantes (aceito visualmente em 20/11/2026)

**Gatilho:** A2 aceita visualmente pelo proprietário em 20/11/2026, com quatro verificações aprovadas. Prosseguir somente A3.

**Novo endpoint:** `GET /api/v1/admin/restaurants/catalog?query=&status=ALL&page=0`, sempre dentro do bloco `adminAuth` com MFA. Retorna apenas campos já autorizados ao Admin, contagem de mesas cadastradas e totais da paginação. Duas consultas SQL parametrizadas, tamanho fixo de 10 registros/página, busca por nome ou slug com escape de curingas `LIKE`, filtro exato `ALL / ACTIVE / SUSPENDED`, ordenação estável por nome e ID; filtros inválidos retornam 422. Sem migrations. A API antiga de 200 itens é preservada para a sidebar (a linha de catálogo também permite abrir um restaurante fora dos 200 registros iniciais).

**Interface:** tabela real abaixo dos KPIs somente no Início, status de acordo com `restaurants.status`, contagem explicitamente rotulada de **mesas cadastradas** (inclui bloqueadas/desativadas), botão **Gerenciar** com navegação existente, link **Cadastrar restaurante** para o formulário já existente, busca/filtro e paginador acessíveis. Mobile mantém tabela navegável horizontalmente, sem inventar planos, notificações, vencimentos ou dados de produção.

**Limites:** nenhum CSS fora de `.admin-portal`, alterações em rotas /restaurante ou /t/, MFA, D1 schema, senhas, sessões, identificadores NFC, histórico, `main`, produção ou `TOORU_LP`. Nenhuma migração de banco.

**Provas automatizadas:** Node para validação de filtros, paginação, escape de busca, MFA, integração visual; Python SQLite com migrations reais, 213 restaurantes, busca literal, status, contagem de mesas e integridade/FKs. Rodar no CI e pré-deploy antes de merge.

**Aceite manual (mínimo, sem repetir 70 testes):**
1. Início do Admin autenticado: cards A2 preservados, tabela A3 visível, busca por nome, filtro Ativos/Suspensos, contagens e paginação; botão Atualizar.
2. Botão Gerenciar abre o restaurante correto; cadastro existente permanece funcional; navegação lateral, MFA, logout preservados.
3. Mobile: tabela rolável, controles acessíveis e sem cortar ações. Não confundir resultado CI com aprovação visual.

**Gate:** merge somente em `chore/homolog-cloudflare` após CI verde; conferir publicação do Worker, pedir aceite visual do proprietário antes de iniciar A4.

## 3.6-A4 — Painel de suporte e auditoria real (homologação)

**Gatilho:** A3 recebeu aceite visual explícito do proprietário em 20/11/2026, com as três verificações aprovadas. A4 não deve modificar ou redesenhar A2/A3, /restaurante, /t/, fluxo NFC, credenciais, MFA, D1, `main`, produção, DNS ou `TOORU_LP`.

**O que foi implementado:**
- Novo painel de duas colunas na página **Início** após o catálogo A3: à esquerda `Atividade recente` e à direita `Acessos e ferramentas`, com comportamento responsivo.
- Atividade vem **somente** de `GET /api/v1/admin/audit-logs?page=0` (rota existente, sob `adminAuth` com MFA). A resposta do backend já ordena por `occurred_at DESC,id DESC` e omite `metadata`; exibem-se até 5 registros. O botão Atualizar consulta novamente sem polling automático. Falha, ausência de registros e carregamento aparecem explicitamente.
- Links operacionais reais: **Abrir consulta detalhada** leva ao `<details>` existente de auditoria com seus filtros; **Recuperação da conta** abre o `<details>` existente e exige novo TOTP para renovar os códigos; **Portal do Restaurante** abre a rota existente `/restaurante` em outra aba.
- Status exibido: somente `MFA confirmado no login desta sessão administrativa`, pois o shell só monta após autenticação `ready`. O painel não afirma disponibilidade da infraestrutura, conformidade LGPD, backup protegido ou WAF ativo sem telemetria e auditoria externas.
- Sem novos endpoints, migrations, consultas de saúde artificiais, notificações falsas ou operações que alteram dados; estilo totalmente escopado em `.admin-portal`.

**Evidência automatizada:** novo teste Node `services/api/test/design36_admin_support.test.ts` confere fonte real e ordem dos logs, ausência de metadata, MFA, asserções de escopo, links/atalhos, textos honestos, responsividade e preservação do painel. Suite de regressão preexistente, typecheck, build, auditoria de dependências e deploy gate do Workflow continuam.

**Aceite visual após deploy exclusivamente de homologação (3 ações):**
1. No **Início**, conferir atividade recente, horário e nome do restaurante; testar Atualizar e estados sem eventos. Não confundir a lista com disponibilidade do sistema.
2. Abrir **Auditoria detalhada**, testar um filtro existente e abrir **Recuperação da conta** sem rotacionar códigos; confirmar que o Portal do Restaurante abre nova aba.
3. Conferir layout desktop e mobile, A2/A3 intactas e MFA/logout funcionando. **A5 depende de aprovação explícita da A4.**

**Critério de implantação:** novo PR com CI verde, merge **apenas** em `chore/homolog-cloudflare`, workflow Wrangler concluído e `main` preservada. Sem migrações.
