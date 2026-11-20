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


---

## Fechamento do ciclo essencial de três testes — 20/11/2026

**Evidência atualizada:** [Parecer final da Etapa 2](ETAPA_2_PARECER_FINAL_2026-11-20.md).

- **CR-01:** PASSOU no SQLite local com SQL efetivo do Worker; E2E Cloudflare não executado.
- **CR-02:** PASSOU no SQLite local multiconexão; concorrência real Cloudflare D1 não executada.
- **CR-03:** PASSOU em D1 remoto com **duas bases descartáveis de dados fictícios**: origem/exportação, destino/restauração, conferência de FKs, chamados, sessões e retenção, seguida de exclusão das bases. Execução https://github.com/KaueBrunoLopes/Orquestra/actions/runs/44677488392.

**Decisão:** encerrado o conjunto enxuto de validações CR-01 a CR-03 aprovado pelo proprietário. **Ainda não aprovado para piloto/produção:** política de backup contínuo, RTO/RPO real, E2E adversarial no Cloudflare, domínio NFC definitivo, acessibilidade/carga, LGPD e suporte. Este fechamento não autoriza merge nem deploy. A documentação vive primeiro na branch de testes até revisão de PR.
