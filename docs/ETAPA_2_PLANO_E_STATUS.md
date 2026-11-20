# ORQUESTRA — Etapa 2 | Segurança, estabilidade e preparação para piloto

**Início:** 20/11/2026  
**Linha de base verificada:** `chore/homolog-cloudflare`, commit `7ea302f160fafd86fa89fcb07002d4bbff0e86d3`  
**Ambiente:** `orquestra-homolog` + `orquestra-homolog-db`.  
**Escopo:** reforçar o MVP já implementado, sem redesenhar UI, criar serviços extras, alterar `main` ou implantar produção.

## Status objetivo inicial

| Controle | Evidência observada | Situação |
|---|---|---|
| Etapa 1 (testes 32, 46, 53, 65 e 67) | Aprovações manuais relatadas pelo proprietário | Aprovado em homologação |
| Typecheck, testes e build | GitHub Actions do commit base passou | Aprovado |
| Deploy de homologação | Workflow GitHub `44666985056`, sucesso | Aprovado |
| Cloudflare Access | Usuário confirmou exigência de autenticação em janela anônima | Verificado manualmente |
| Cookies HttpOnly/Secure/SameSite, verificação Origin, MFA e limites | Implementação visível em `services/api/src/index.ts` | Implementado; faltam testes adversariais |
| Tenant / SQL / WebSocket | Restrição por `restaurant_id`, FKs, testes unitários e revalidação em broadcast | Parcialmente testado |
| Segurança do HTML estático | Sem `apps/web/public/_headers` na base | Reforço proposto neste PR; testar resposta publicada |
| Backup externo e restauração isolada | Sem workflow/rotina de backup no repositório; Time Travel da conta não verificado | Bloqueador do piloto |
| Testes reais multi-dispositivo e E2E automatizados | Sem suíte Playwright/E2E encontrada | Pendente |
| Revisão jurídica LGPD, suporte e domínio NFC definitivo | Requisitos existentes em `docs/spec_v1_2`, sem aceite do piloto | Pendente |

**Atenção:** documentos `docs/spec_v1_2/*` são a base normativa, mas seus estados 'implementação não autorizada' são registros históricos anteriores às autorizações e aos deploys executados. Não reinterpretar esses estados como situação de execução atual.

## Portões e critérios de conclusão

### 2.1 — Autenticação, API, navegador e pipeline (P0)
**Verificar:** login errado/expirado, 4º operador, MFA obrigatório, códigos de recuperação, revogação, CSRF (Origin), cookies, WebSocket, segredos, permissões do token de deploy, dependências e headers de HTML/CSP.

**Reforçar somente mediante achado reproduzido:** política de cabeçalhos do frontend; testes HTTP 401/403/409/410; permissões mínimas e ações GitHub pinadas em SHA quando possível.

**Aprovação:** nenhuma vulnerabilidade crítica/alta sem mitigação documentada; testes cobrindo negativa de acesso, sessão revogada e ausência de vazamento de token NFC via Referer.

### 2.2 — Isolamento multi-restaurante (P0)
**Verificar:** dois restaurantes A/B, duas mesas e navegadores. Exercitar todas as rotas de restaurante, lista de sessões, chamados, histórico/CSV, edição de configurações, fechamento e stream WebSocket; cliente de A não vê chamados alheios nem dados de B.

**Aprovação:** zero leitura/escrita cruzada, incluindo chaves manipuladas e chamadas repetidas; evidência automatizada em integrações e inspeção do banco.

### 2.3 — Concorrência e integridade de dados (P0)
**Verificar:** abertura simultânea da mesma tag, 2–3 clientes chamando a mesma categoria, conta + garçom, dois funcionários concluindo um pedido, 4 logins paralelos, idempotência e eventos outbox com falhas.

**Aprovação:** uma ocupação por mesa; no máximo um pendente por tipo/ocupação; não perder pedidos gravados; operações críticas atômicas; nenhuma sessão operacional além de 3; sem replay inesperado.

### 2.4 — Recuperação, retenção e observabilidade (P0)
**Verificar:** estratégia de backup protegida e com janela definida, elegibilidade real de Time Travel, exportação segura e **restauração apenas em banco isolado**, integridade/FKs, revogações após restore, rollback do Worker sem migração destrutiva, alertas de falha e outbox atrasada.

**Verificar retenção:** mês-calendário da criação; eliminar chamados finalizados a partir do dia 5 do mês seguinte no fuso da unidade, nunca os pendentes; auditoria por 30 dias; backups não podem ressuscitar registros elegíveis sem reaplicação da política.

**Aprovação:** prova com logs sanitizados, verificações de contagem/invariantes e procedimento escrito de recuperação; RTO/RPO medidos, não prometidos.

### 2.5 — Desempenho, NFC e UX (P1)
**Verificar:** simulação de até 30 mesas, três operadores e clientes concorrentes; latência p95 (meta preliminar <=2s), desconexão/reconexão, alertas, uso do D1/DO e limites/custos reais. Testar toque NFC e fallback QR com mesma URL em Android e iOS; acessibilidade essencial.

**Aprovação:** relatório com carga, p95, erros, custo e aparelhos testados; sem duplicação de chamada nem perda de integridade. Não classificar a meta de p95 como comprovada antes da medição.

### 2.6 — Gate P: piloto (P0)
**Verificar:** documentação mínima de suporte/contingência, decisões de domínio HTTPS definitivo da NFC, papéis LGPD/termos revisados por responsável competente, situação de débitos técnicos e evidência consolidada das etapas 2.1–2.5.

**Aprovação:** aceite humano explícito antes de publicar em produção ou permitir um restaurante real.

## Regras operacionais
1. Apenas testes não destrutivos em homologação; novas provas de carga podem usar ambiente/banco de testes isolado.
2. Nunca rodar restore destrutivo no D1 de homologação ou produção; antes, criar banco isolado para recuperação.
3. Nunca expor segredos, dados de cliente ou tokens de sessão em logs, documentação, PR ou chats.
4. Implementar correções em branches e PRs pequenos; CI verde antes de merge; o merge na `chore/homolog-cloudflare` publica automaticamente.
5. Preservar as decisões DEC-045 (URL NFC permanente por tag) e DEC-046 (expurgo por mês calendário).
6. Alteração do código em homologação não equivale a autorização de produção.

## Padrão de evidência
Para cada teste usar `ID | Cenário | Preparação | Ação | Resultado esperado | Resultado real | Evidência sanitizada | Status | Commit`.
Estados permitidos: **PASSOU**, **FALHOU**, **BLOQUEADO**, **NÃO EXECUTADO**.

## Ordem proposta
**Agora:** 2.1 (API, navegador e pipeline) → 2.2 → 2.3 → 2.4 → 2.5 → 2.6.  
**Prioridades observadas no diagnóstico inicial:** testar isolamento; provar backup/restore; introduzir E2E; reforçar cabeçalhos da interface; avaliar menor privilégio do token de deploy.


## Plano de execução enxuto — decisão posterior do proprietário (20/11/2026)

**Este bloco prevalece sobre a ordem extensa acima para execução manual.** O planejamento detalhado continua como referência técnica, não como lista obrigatória de retestes.

### Não repetir
- Etapa 1: testes 32, 46, 53, 65, 67 — aprovados pelo proprietário em homologação.
- Etapa 2: 2.1.1 (as três interfaces abrem), 2.1.2 (logout revoga sessão), 2.1.3 (MFA bloqueia), 2.1.4 (Cloudflare Access exige autenticação) — aprovados pelo proprietário.
- Teste 2.1.5 (quarto dispositivo) — **não executado a pedido**. Existe prova SQLite sequencial para o limite de 3, mas isso **não comprova corrida simultânea**.
- Typecheck, testes Node e Python e build — aprovados no GitHub Actions `44669070875` do commit `877487e256042215435fb1ca40cb2144cb605453`. **Não apresentar CI como E2E do ambiente Cloudflare**.

### Somente três testes essenciais ainda abertos
| ID | Risco real | Prova mínima | Status |
|---|---|---|---|
| CR-01 | Vazamento ou alteração de dados de outro restaurante | Dois tenants fictícios A/B; tentativas de ler/alterar IDs válidos de B a partir de A; cliente não acessa chamados de outro participante; verificar restaurante, API e stream | **Parcial**: testes de FK/SQL e socket existentes; falta prova adversarial ponta a ponta |
| CR-02 | Duplicar/perder chamado em operações concorrentes | Executar concorrência controlada no banco/runtime de teste: abertura da mesma mesa, dois chamados do mesmo tipo, atendimento/liberação simultâneos e limite de sessões sob corrida. Confirmar invariantes e outbox | **Parcial**: SQL de deduplicação, fechamento e 3 sessões sequenciais aprovado; falta prova de concorrência real |
| CR-03 | Perda de dados ou restauro inseguro | Verificar disponibilidade de backup/Time Travel na conta, restaurar **somente em D1 descartável**, validar integridade, sessões revogadas e expurgo por mês | **Pendente/bloqueador**: restauração não evidenciada |

### Regra de esforço mínimo
1. Reaproveitar evidências já aprovadas; **não repetir testes manuais** sem regressão observável.
2. Priorizar testes automatizados determinísticos; solicitar ação humana apenas para credencial externa, aparelho físico ou aceite do piloto.
3. Registrar apenas **PASSOU / FALHOU / PARCIAL / NÃO EXECUTADO / BLOQUEADO**, acompanhado da prova. Nunca classificar teste de SQLite como teste real de concorrência Cloudflare.
4. Não publicar em produção, mexer em dados reais nem alterar `main`. Uma correção no GitHub deve ser isolada, revisável e ligada a falha real.
5. Após CR-01, CR-02 e CR-03, consolidar **um único parecer final**; outros testes só em caso de risco novo relevante.

### Atualização de execução — 20/11/2026 (substitui os estados parciais acima)

| Teste | Evidência automatizada | Evidência de deploy | Parecer |
|---|---|---|---|
| CR-01 isolamento multi-tenant | `services/api/test/tenant_isolation_test.py` — consulta SQL real extraída de `index.ts`, dois tenants, negando leitura e mutações cruzadas; CI `44670926259` verde | Commit `a53198cb85edb1635df0e98ec0123a7ad59a0dfe`; workflow `44671068951` sucesso | **PASSOU (SQLite/migrations reais)**; teste HTTP E2E com dois tenants na Cloudflare não realizado |
| CR-02 concorrência | `services/api/test/concurrency_critical_test.py` — 2 aberturas NFC, 3 pedidos WAITER, 2 conclusões e 4 logins simultâneos com SQL real e conexões SQLite independentes; CI `44671284712` verde | Commit `43590f85c93c0d2a99e906b0ce6a047cbd3b33f7`; workflow `44671419215` sucesso | **PASSOU (SQLite local concorrente)**; teste direto no runtime D1 não realizado |
| CR-03 backup/restore | Não há teste de restauração de backup D1 real no repo; confirmar Time Travel da conta e criar prova com **banco de destino isolado** | Não aplicável | **BLOQUEADO para aceite do piloto**, sem prova de restauração |

**Decisão de escopo:** os quatro logins simultâneos foram cobertos automaticamente no CR-02, sem solicitar repetição do teste manual dispensado. CI não equivale a prova contra carga concorrente no D1 real.

**Cloudflare D1 (documentação verificada em 20/11/2026):** Time Travel é automático em bancos do subsistema atual, com janela de 7 dias no Free ou 30 dias no Paid. Isto é informação geral, não comprovação da conta do Orquestra.
Documentação: https://developers.cloudflare.com/d1/reference/time-travel/ e https://developers.cloudflare.com/d1/platform/limits/.

**Regra crítica:** nunca executar `wrangler d1 time-travel restore` no `orquestra-homolog-db` existente para teste: esse comando alteraria o banco. Preparar exportação, banco descartável independente e importação/restauração segura, com revisão de credenciais e expurgo antes de qualquer retomada de serviço.
