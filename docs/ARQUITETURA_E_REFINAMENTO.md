# Auditoria de arquitetura e plano de refinamento — Orquestra Restaurante

Checkpoint factual de 08/12/2026, SHA `ee24175ffc0639d701a8fe7c1c3d74e50361e1ad`, antes deste PR de documentação. Inventário GitHub da árvore recursiva (não truncado), leitura dos manifests, configs, workflows, fontes selecionadas, contexto e comparação de PRs. Não é auditoria exaustiva de cada linha, teste físico, scan de segredos nem acesso direto ao Cloudflare. Referências são relativas ao commit auditado.

## 1. Situação e medidas

- Main e homolog estavam idênticas na UX21. Deploy homolog [48070226415](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/48070226415), produção [48070942760](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/48070942760), CI pós-main [48070942842](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/48070942842) success; build/deploy, smoke e rotas protegidas passaram. D1 produção sem migração pendente (etapas 0037/backup pré-migração skipped porque não necessárias). Homolog backup real [48070054701](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/48070054701), restore local e artefato 16171367137 verificados.
- Inventário: 492 arquivos versionados, 74 Markdown em docs (incluindo 48 em historico e 14 em spec_v1_2), 37 migrations, 8 workflows, 125 arquivos em apps/web, 177 em services/api. 26 branches, 3 PRs abertos antes deste PR. Tamanho em bytes Git blob, não tamanho de bundle nem complexidade medida:
  - `services/api/src/index.ts` 141.719 B (~138 KiB; 1.618 linhas), roteador + autenticação + SQL + eventos + regras.
  - `apps/web/src/style.css` 139.675 B (~136 KiB), estilos globais e vários domínios.
  - `services/api/src/routes/verticeClubRoutes.ts` 57.391 B; `verticeStaffRoutes.ts` 33.948 B.
  - `apps/web/src/restaurante/Restaurante.tsx` 57.415 B; `admin/Admin.tsx` 56.300 B; `cliente/Cliente.tsx` 42.883 B.
  - Contexto anterior: 52.497 B no tree, mistura tabela antiga de deploy/migrations e apêndices recentes. README dizia homolog-only, 30 migrations e nome público Vértice; prompt de retomada também usava nome antigo. Corrigido neste PR de documentação.
- Frontend React 19/TypeScript/Vite 7 + lucide-react; Node 22/TypeScript 5.9; Worker TypeScript, D1, DO RestaurantHub, Cron horário, rate limits edge com fallback D1, assets SPA, Workers AI. Apenas duas workspaces. Não há justificativa demonstrada para migrar framework ou microserviços. R2 não aparece nos TOMLs auditados; não assumir que existe binding ativo.
- Budget existente `scripts/vertice_client_bundle_budget.mjs`: <180.000 B JS gzip e <65.000 B CSS gzip na entrada pública; teste exclui main dos imports iniciais. UX18 medição anterior em build, não medida UX21 em aparelho. Recolher resultados do build atual e p50/p95 em rede/aparelho; não inferir desempenho a partir de tamanho de fonte.

## 2. Mapa lógico

```text
NFC/QR -> bootstrap -> ClientEntry -> Cliente -> sheets públicos
Admin / Restaurante / Equipe / Fila -> main -> features por rota
                         | shared/api.ts (same-origin, no-store)
                         v
Worker index.ts -> auth / validações / roteamento -> routes + domain
                 |                                 |
                 |------------------------------- D1 (fonte da verdade)
                 +-> outbox -> RestaurantHub (DO/WS) -> snapshot de painel
                 +-> Cron (limpeza, manutenção, eventos)
                 +-> Workers AI (tema, opções validadas)
CI/PR -> backup autorizado -> homolog -> produção aprovada
```

| Área | Entradas e responsabilidades | Dependências/contratos a preservar |
|---|---|---|
| Cliente | bootstrap.ts, ClientEntry, Cliente, ClientStartupGate, QuickRequestSheet, VerticePublicMenu, ClubSheet, GuestInfo/Wifi | metadata, open, status, rápidos, identificação, campanhas; UX20/UX21; IDs de tag fixos |
| Administração | Admin.tsx, AdminRestaurantCatalog, Modules, Manager, SetupGuide, ThemeSuggestions, CapacityUsage/SystemStatus | MFA, tenant alvo autorizado, alteração de módulos, provisionamento, auditoria |
| Restaurante | Restaurante, CentralOperacoes, QuickCatalogEditor, MenuEditor, Indicators, Waitlist, Customer/Club | sessão compartilhada, eventos, snapshot, permissões, settings |
| Equipe | VerticeStaff, StaffFloor/Orders/Kitchen/Finance/Print/Transfers, StaffClub | aparelho pareado, PIN, permissões, módulos, snapshot e guardas financeiras |
| API | index.ts, auth/, routes/, domain/, customerRoutes, verticeStaffRoutes, hub.ts | contratos /api/v1, status/cookies/CSRF, SQL por tenant, idempotência, eventos |
| Dados | 0001–0037, D1 e DO; migrações e schema em database/migrations | histórico, FK, tenant, auditoria, dinheiro em centavos, retenção, compatibilidade de rollback |
| Infra | 3 TOMLs, ops, 8 workflows, scripts de validação, backup, simulação e provisionamento | alvos isolados, Free-first, gates, sem secrets no git |

## 3. Backlog priorizado

| ID | Prioridade | Ação / evidência | Aceite |
|---|---|---|---|
| REF-00 | P1 | Contexto canônico, README e retomada; arquivar snapshot histórico | PR documental, referências verificáveis, nenhuma alteração operacional |
| REF-01 | P1 alta | SEC01 publicada pelo #181; configuração informada pelo proprietário | Confirmar novo login independente, guarda e contagem dos códigos; sem enfraquecer MFA |
| REF-02 | P1 | Publicada; auditoria homolog realizada, Access/WAF/WS autenticado/DR independente pendentes | Evidência escopada e riscos aceitos, sem restore na base ativa |
| REF-03 | P1 | [Inventário documental](REF03_INVENTARIO_ARQUITETURA.md) da baseline REF-02, rotas agrupadas, matriz de papéis, migrations e candidatos; nenhuma limpeza | Detalhar contratos e dependências da fatia antes de refatorar |
| REF-04 | P1 | [Medidor e baseline](REF04_DESEMPENHO.md) implementados em candidato; CI/artefato, físico e remoto pendentes | p50/p95 por cenário, custo e paridade; não reduzir controles nem declarar ganho sem comparação |
| REF-05 | P2 | Extrair fatias coesas de index.ts e rotas grandes; manter Worker único | Paridade de rotas/status/efeitos, testes HTTP reais + SQL + tenant e ordenação |
| REF-06 | P2 | Extrair hooks/componentes de Admin, Restaurante, Cliente sem refazer UX | Menos responsabilidades por arquivo, lifecycle e foco estáveis; testes de quatro perfis |
| REF-07 | P2 | Modularizar style.css, revisar duplicação de estilos/tokens/imports | Visual claro/escuro e preview preservados, nenhuma cascata quebrada, bundle não aumenta |
| REF-08 | P2 | Avaliar paginação onde há limites 500/750; EXPLAIN QUERY PLAN e índices com carga representativa | Sem perda silenciosa de registros, consultas tenant-scoped, custo medido |
| REF-09 | P2 | Mapear testes de contrato/textuais e repetição CI/deploy; avaliar runner comum | Mesma cobertura/gates, logs claros, nenhuma redução de segurança; não reduzir só por tempo |
| REF-10 | P2 | Limpeza dependências/branches/rotas antigas; revisar scripts de execução única | Classificação + prova + rollback, nenhum dado/migração apagado |
| REF-11 | P2 | E2E real local incremental a partir de #162 (1 commit exclusivo, 65 atrás), reconciliar com suite atual | Cobertura nova demonstrada; não copiar baseline antiga ou duplicar suíte |
| REF-12 | P3 | Organizar nomenclatura pública/interna e índice de documentos, processo de manutenção | Uma entrada, decisões versionadas e histórico separado, sem renomear recursos |

Prioridades não são prova de vulnerabilidade. P0 reservado a falha demonstrada grave de segurança/dados/financeiro/acesso; não houve varredura suficiente para afirmar ausência de P0. Começar REF-01 e REF-02 antes de refatoração grande; REF-03/04 dão dados para REF-05–10. Um candidato operacional por vez. REF-00 e REF-01 foram publicados no #181; REF-02 publicada; REF-03 documental elaborada.

## 4. Limpeza: o que é candidato, não autorização

| Candidato | Diagnóstico | Tratamento |
|---|---|---|
| PR #176 UX19 | Superado por UX20; branch aberta, não publicada | Não promover; fechar com registro e autorização de limpeza |
| PR #177 SEC01 | Integrado e publicado pelo #181, estado do checkpoint anterior superado | Preservar histórico; conferir ancestralidade antes de limpeza |
| PR #162 fullstack | Testes antigos com scripts/fullstack, piloto modificado | Comparar cobertura atual; incorporar somente lacunas |
| 26 branches | Muitos nomes de releases/UX/threads/snapshots; não provada ancestralidade de cada uma | Inventário merged/unmerged, proteger main/homolog/snapshot, autorização antes de apagar |
| MFA da equipe `auth/staffMfa*` | Contexto anterior registra rotas legadas sem efeito na permissão desde 05/12 | Auditar contratos, dados antigos e usos; deprecar se necessário; nunca remover MFA admin/colunas/migrations aplicadas |
| Variáveis `VERTICE_HOMOLOG_APPROVED_DEPLOY_SHA`, `VERTICE_HOMOLOG_BACKUP_RUN_ID` | Contexto anterior informa substituição pela etiqueta; workflow atual confirma nova trilha | Buscar todas as refs e confirmar configuração com proprietário antes de retirar, não apagar secrets |
| Scripts de importação Tomschef, bootstrap, reset homolog, reconcile 0005, backup/restore | Utilidade operacional/eventual; não são mortos por serem pouco chamados | Etiquetar escopo e risco, manter gates; nunca reexecutar automaticamente |
| CSS e componentes redundantes | Tamanho e múltiplos estilos sugerem dívida; órfãos não comprovados | Análise estática/dinâmica + visual antes de mover/excluir |
| 74 docs | Histórico relevante, estado vivo contraditório | Contexto único enxuto, arquivo histórico intacto, índice; não apagar decisões |
| Dependências | Manifests enxutos; sem evidência de dependência npm não usada | Auditar imports/lock e build; não atualizar tudo sem necessidade |

## 5. Verificação e critérios

Sem acesso autenticado à conta Cloudflare, aparelho físico, cofre ou dump remoto neste diagnóstico. A prova é GitHub e revisão selecionada de código/config. Não foram medidos latência, queries SQL de produção, tráfego, RPO/RTO, uso real de módulo por restaurante, efetividade WAF/Access, valores de secrets nem ausência de código morto. Não foram executadas exclusões ou refatoração. Release atual foi confirmado; não declarar validação de todas as jornadas pelo smoke anônimo.

Para iniciar execução use [PROMPT_MESTRE_REFINAMENTO.md](PROMPT_MESTRE_REFINAMENTO.md). Toda alteração deve seguir gates do [contexto vigente](CONTEXTO_ATUAL_VERTICE.md) e [runbook](RUNBOOK_OPERACAO_RECUPERACAO_VERTICE.md).
