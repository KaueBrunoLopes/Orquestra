# ORQUESTRA — Auditoria transversal pré-Pacote 3
**Segurança · Otimização · Organização**  
**Data:** 20/11/2026  
**Base imutável avaliada:** \`chore/homolog-cloudflare\` em \`74fde5243ebb7e9b5c0b9ea5be72635ef238743b\`  
**Alvos:** Worker/API, D1/migrations, Durable Objects, React (cliente NFC, restaurante, TOORU), GitHub Actions e documentação.  
**Natureza:** revisão estática **somente leitura** e conferência de CI/deploy já executados. **Não** é pentest externo, inspeção de segredos/configurações privadas, medição de carga ou teste autenticado de navegador.

## 1. Prompts reutilizáveis aplicados

### P-S — Segurança e integridade (auditoria somente leitura)
> Você é revisor sênior de segurança de aplicações multitenant Cloudflare Workers/D1/DO com React. Examine o código EXATO da branch informada, sem supor que documentação antiga corresponde à implementação. **Não modifique arquivos, dados, domínios, tokens ou sessões.**  
> Verifique: (1) autenticação por papel — NFC anônimo, restaurante e administração TOORU/MFA/TOTP —, expiração, revogação, recuperação de credenciais e ausência de senhas em armazenamento, logs e respostas; (2) autorizações por \`restaurant_id\`/\`table_id\` em todas as escritas e leituras, inclusive streams; (3) anti-CSRF/Origin, cookies HttpOnly/Secure/SameSite, CSP, injeção HTML/SQL/CSV, parâmetros e limite **real** do corpo inclusive sem Content-Length; (4) rate limits, idempotência e concorrência dos chamados WAITER/BILL e fechamento de mesa; (5) proteção dos identificadores NFC permanentes e consequências da clonagem de links; (6) auditoria, retenção, backups, restauração, segredos, dependências e controles de CI/CD.  
> Para cada verificação, retorne **PASSA / ATENÇÃO / NÃO VERIFICÁVEL**, gravidade, arquivo + linha, comportamento observado, cenário de risco não destrutivo, correção mínima e teste de aceite. Separe claramente evidência do código, inferência e dependência externa. Não declarar "produção segura" sem E2E autenticado, backup restaurado e revisão de configuração Cloudflare.

### P-O — Otimização e escalabilidade sem regressões
> Você é engenheiro de performance Cloudflare Workers/D1/Durable Objects e React. Avalie EXATAMENTE o código da branch dada, preservando os contratos NFC, prioridades de conta, isolamento multitenant, frequência de atualização funcional e os estados das sessões. **Não altere endpoints, UX, SQL ou CI nesta auditoria.**  
> Mapeie por jornada a quantidade potencial de chamadas de rede/D1 e eventos DO: abertura NFC, checagem de pendências, garçom/conta, dashboard, heartbeat WebSocket, histórico mensal, auditoria e cron. Procure consultas repetidas, carga O(tabelas × solicitações), SELECT grandes, índices ausentes, paginação inadequada, queries executadas por dispositivo, eventos com fallback, re-renderizações e dependências/ativos.  
> Distinga **contagens deduzidas da fonte** de latências/custos não medidos. Proponha baseline e metas observáveis (p50/p95, leituras/escritas D1, CPU Worker, reconexões DO, payload, consumo por restaurante), melhorias pequenas e isoladas, comparação antes/depois, testes de concorrência e rollback. Priorize somente ações que reduzam custo ou falhas sem sacrificar resposta operacional.

### P-G — Organização, manutenção e governança
> Você é arquiteto de software responsável por continuidade do projeto ORQUESTRA. Faça inventário do repositório no SHA auditado e compare arquitetura real, documentação, testes, migrations, fluxos GitHub Actions, dependências e responsabilidades. **Não renomeie módulos nem mexa no design nesta avaliação.**  
> Verifique: estrutura e tamanho dos arquivos, acoplamentos de UI/API, contratos tipados, duplicação, padrões de erros e logs, scripts de teste, lockfile e instalação reproduzível, lint/formatter, segurança de secrets, regras de branch/PR, diferenciação desenvolvimento-homologação-produção, documentação contraditória, pendências e critérios de aceite.  
> Para cada achado, classifique impacto (crítico/alto/médio/baixo), cite arquivo/linha, proponha mudança mínima, dependências, teste, responsável funcional e próximo pacote adequado. Entregue um backlog único, priorizado e **sem criar refatorações cosméticas**. Diferencie documentos de especificação histórica de README operacional atualizado.

## 2. Execução da auditoria

- Inventário por GitHub Tree API, sem truncamento: **91 arquivos versionados**, **17 módulos de código aplicativo** (sob \`apps/web/src\` + \`services/api/src\`) e **19 arquivos de testes na pasta \`services/api/test\`**.
- Leitura direta da implementação atual de API, Durable Object, React NFC/Restaurante/Admin, configuração Cloudflare, schema/migrations, GitHub Actions, README, especificações e plano de Pacote 2.
- **16 verificações estáticas direcionadas**: 7 controles confirmados, 9 pontos de atenção. Resultado **não** equivale a uma pontuação de segurança global.
- Conferência GitHub Actions do **SHA exato**: [CI 44780976266](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/44780976266) e [deploy 44780975964](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/44780975964), ambos **success**. Etapas de typecheck, Node tests, SQLite/Python, tenant, concorrência, NFC, Pacote 2 e build concluídas com sucesso.
- Deploy validado por logs do Actions: \`orquestra-homolog\` / Worker version \`251a6b2d-5fcd-4dda-a45c-5a1fcc9ccbbd\`; não houve publicação feita por esta auditoria.
- Não inspecionados: configurações privadas Cloudflare Access/WAF, segredos, snapshots/backups fora do repo, alertas de dependências remotos, tráfego real, latência/carga e sessões de navegador autenticadas. Essas áreas permanecem **NÃO VERIFICADAS**, não reprovadas.

### Matriz de 16 verificações aplicadas

| ID | Área | Critério e evidência | Resultado |
|---|---|---|---|
| S01 | Segurança | \`services/api/src/index.ts:24\`: cookies HttpOnly, SameSite, Secure fora do desenvolvimento | **PASSA** (código) |
| S02 | Segurança | \`services/api/src/index.ts:27-32,133\`: valida Origin em mutações | **PASSA** (código) |
| S03 | Segurança | \`services/api/src/index.ts:81-87,448-449\`: MFA exigido nas rotas administrativas | **PASSA** (código) |
| S04 | Segurança | \`services/api/src/index.ts:259-268\`: revogação individual escopada por restaurante | **PASSA** (código) |
| S05 | Segurança | \`services/api/src/index.ts:17\`: limite 8 KiB depende de Content-Length; \`r.json()\` não impõe teto de bytes quando cabeçalho ausente/inadequado | **ATENÇÃO** |
| S06 | Segurança | \`.github/workflows/ci.yml:16\`: \`npm install --no-audit\`, sem etapa de análise automática de dependências/SAST | **ATENÇÃO** |
| O01 | Otimização | \`Restaurante.tsx:108\` + \`services/api/src/hub.ts\`: dashboard usa WebSocket com autorização por sessão | **PASSA** (código) |
| O02 | Otimização | \`apps/web/src/cliente/Cliente.tsx:144\`: cada cliente visível conectado consulta pendências a cada 10 s | **ATENÇÃO** (custo a medir) |
| O03 | Otimização | \`Restaurante.tsx:242\`, \`tableWaits.ts\`: varredura da lista de pendentes por cada card de mesa em cada render | **ATENÇÃO** (O(T×P)) |
| O04 | Otimização | \`services/api/src/index.ts:387\`: até 10.001 registros mensais carregados antes da exibição/exportação; falta paginação específica para a interface de histórico | **ATENÇÃO** |
| O05 | Otimização | \`database/migrations/0001_initial.sql:169\`: auditoria indexada por \`occurred_at\` apenas; filtros por restaurante/ação podem precisar de índice composto após EXPLAIN e telemetria | **ATENÇÃO** |
| O06 | Otimização | \`Restaurante.tsx:114\`: ping a cada 20 s; \`docs/EFICIENCIA.md\` afirma ausência de ping contínuo | **ATENÇÃO** (custo e documentação) |
| G01 | Organização | \`.github/workflows/ci.yml\`: typecheck, testes Node/SQL, NFC e build integrados | **PASSA** (CI) |
| G02 | Organização | \`README.md:88\`: afirma que nenhum repositório foi criado, apesar de branch e PRs publicados; outras instruções também são históricas | **ATENÇÃO** |
| G03 | Organização | \`services/api/src/index.ts\` ≈ 61,8 KB / 724 linhas, concentrando autenticação, NFC, negócio, auditoria, API e cron | **ATENÇÃO** (manutenção) |
| G04 | Organização | \`.github/workflows/deploy-homolog.yml\`: verifica configuração de homologação e SHA antes de publicar | **PASSA** (CI) |

## 3. Achados adicionais e prioridades

### ALTA — para **liberação de produção** (não necessariamente defeito da homologação)
**A01 — Backup e recuperação ainda sem evidência operacional.** \`docs/spec_v1_2/07_Operacao_Backup_Suporte.md\` prevê backup diário protegido, retenção e restauração; não há scripts/fluxos de backup na árvore GitHub atual. **Não é possível afirmar que Cloudflare/terceiros não tenham backups configurados**: confirmar na conta, executar restauração **em banco isolado**, validar integridade, retenção e RPO/RTO antes do piloto. **Estado: NÃO VERIFICADO / GATE DE PRODUÇÃO**.

**A02 — Supply chain e builds não reproduzíveis.** A árvore do SHA não contém \`package-lock.json\`, \`npm-shrinkwrap.json\`, \`pnpm-lock.yaml\` nem \`yarn.lock\`; dependências com \`^\` e CI usa \`npm install --no-audit\` (\`package.json\`, \`apps/web/package.json\`). Propor gerar lockfile revisado, migrar CI para \`npm ci\`, inserir verificação de dependências com política de severidade e controle de falsos positivos. Não afirmar que há CVE sem um scan efetivo.

### MÉDIA — robustez e custo
**M01 — Tamanho de payload não limitado no stream.** Ver S05. Preferir leitura de corpo com limite efetivo (mesmo sem Content-Length), retorno 413 e testes com stream/chunked, JSON válido/inválido e campos extensos.

**M02 — Frequência da API cliente NFC.** Cada página conectada/visível faz um GET a cada 10 s (\`Cliente.tsx:144\`) para refletir pendências compartilhadas. Aproximadamente **6 GET/minuto por página ativa**, sem contar atualização de metadados; o GET usa autenticação + consultas de solicitações e pendências. **Estimativa algorítmica, não métrica Cloudflare.** Medir número de clientes ativos, D1 rows read e latência antes de mudar intervalo/eventos.

**M03 — Histórico de mês e audit logs.** Não confundir CSV completo com listagem de UI: criar paginação apenas para listagem, preservar exportação sob controles, avaliar \`EXPLAIN QUERY PLAN\` e índice composto para auditoria \`restaurant_id,occurred_at\` após baseline. Migração somente com plano específico e reversibilidade.

**M04 — Custo do heartbeat.** Ping a cada 20 s por navegador visível (e código do DO responde pong). Rever necessidade de cadência e medir invocações DO para equilibrar detecção de desconexão × custo. Atualizar \`docs/EFICIENCIA.md\` para refletir a realidade.

### BAIXA / MELHORIA CONTROLADA — organização
**B01 — Renderização dos cards.** Construir mapa \`table_id → pending[]\` por snapshot (memoização), em vez de filtrar \`pendingRequests\` para toda mesa a cada tick. Preservar relógio com offset do servidor e independência WAITER/BILL.

**B02 — Monólitos e tipos.** Separar em etapas pequenas os handlers API e o painel Admin/Restaurante; criar testes de contrato antes, evitar refatoração transversal junto a novas features. \`Admin.tsx\` ≈ 27,5 KB, \`Restaurante.tsx\` ≈ 22,2 KB.

**B03 — Documentação e ferramentas.** Corrigir README operacional (hoje informa que CI/GitHub ainda não foram criados); separar especificações históricas v1.2 de estado presente; avaliar lint, formatação e regras de revisão. Verificar se as issues abertas #19, #21, #24 podem ser encerradas **após aceite registrado**, não automaticamente.

**B04 — Auditoria administrativa.** O usuário validou a presença dos eventos, mas a lista padrão é volumosa e usa códigos técnicos. Mapear ações para rótulos PT-BR e filtros úteis sem modificar registros ou expor \`metadata\`; manter como melhoria independente de UX.

## 4. Plano mínimo recomendado

| Ordem | Ação | Aceite objetivo | Restrição |
|---|---|---|---|
| P0 para produção | Confirmar proteção Cloudflare e executar backup/restore **isolado** | restore comprovado, integridade/FKs, retenção e runbook | não tocar em D1 ativo |
| P1 | Limite real de corpo na API | 413 sem Content-Length; operações normais e MFA sem regressão | branch de correção, somente homolog |
| P1 | Lockfile + \`npm ci\` + relatório de dependências | CI reproduzível e auditoria rastreável | nenhuma atualização automática sem review |
| P1 de escala | Baseline: NFC/pings/queries/histórico/auditoria | p50/p95, requisições, linhas lidas/escritas, reconexões | medir antes de otimizar |
| P2 | Otimizações direcionadas | mesmo comportamento funcional, custos/latência comparados | sem alterar idempotência/isolamento |
| P2 | Modularização e documentação | CI+contratos aprovados; README atual | sem redesign e sem alterações não relacionadas |

## 5. Decisão pré-Pacote 3

**Homologação:** CI e deploy aprovados, sem indicação de regressão nas provas automatizadas existentes.  
**Produção:** **NÃO declarar pronta**, porque backup/restauração e controles externos de Cloudflare não foram inspecionados; falta E2E autenticado e carga.  
**Pacote 3:** pode ser planejado depois de registrar/atribuir esses riscos; priorizar correções P1 de segurança antes de ampliar funcionalidades.  
**Nenhuma correção de código, alteração de D1 ou publicação é autorizada por este relatório.**

## 6. Prompts de reforço para aplicar após cada correção
- **Segurança:** “Rode novamente P-S no SHA final e prove que nenhuma sessão/tenant/NFC/MFA sofreu regressão; documente resultados não verificados.”
- **Otimização:** “Compare baseline antes/depois com mesma carga, p95, D1 e DO; rejeite economia estimada sem medição.”
- **Organização:** “Confira que arquivos, CI, documentação, testes e contrato de API refletem a implementação; não misturar ajustes de design ou outros projetos.”

**Trilha de referência:** [CI atual](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/44780976266) · [Deploy atual](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/44780975964) · [Pacote 2](https://github.com/KaueBrunoLopes/Orquestra/pull/20).
