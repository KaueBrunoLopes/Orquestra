# ORQUESTRA — Parecer de fechamento da Etapa 2 (três testes essenciais)

**Data de execução:** 20/11/2026.  
**Escopo:** encerramento do *ciclo enxuto de três testes críticos* definido pelo proprietário, **não** certificação integral de segurança, contingência ou autorização de produção.  
**Referência de código:** `chore/homolog-cloudflare` e branches de teste `test/cr03-recuperacao-isolada` / `test/cr03-d1-remote-isolado`.

## 1. Resultado consolidado

| ID | Escopo efetivamente comprovado | Evidência | Status |
|---|---|---|---|
| CR-01 — Isolamento | Dois tenants fictícios; consultas e mutações negadas entre restaurantes, dados de clientes, histórico, configurações, sessões e FKs, usando SQL extraído do Worker em SQLite local | `services/api/test/tenant_isolation_test.py`; CI `44671419250`; PR #9 integrado na homologação | **PASSOU no escopo SQLite local** |
| CR-02 — Concorrência | Abertura simultânea da mesma mesa, três pedidos WAITER, duas conclusões concorrentes e quatro logins com limite de três sessões, via SQLite multiconexão | `services/api/test/concurrency_critical_test.py`; CI `44671419250`; PR #10 integrado na homologação | **PASSOU no escopo SQLite local** |
| CR-03 — Recuperação | Backup/exportação **real** de D1 remoto fictício, importação em segundo banco remoto independente; comparação de contagens; verificação FK; preservação de pendentes; expurgo elegível com cascatas; revogação de sessões no destino; origem inalterada; exclusão dos dois bancos temporários | `services/api/test/backup_recovery_test.py`; `.github/workflows/cr03-d1-remote.yml`; workflow remoto `44677488392` | **PASSOU no escopo D1 remoto descartável** |

**Decisão de fechamento:** os três testes essenciais passaram dentro dos limites especificados acima. A Etapa 2 na versão *reduzida a três provas* fica **tecnicamente concluída em termos de evidências de testes**, condicionada ao registro e revisão deste PR. Isso **não libera** o piloto nem o deploy em produção.

## 2. Evidência detalhada do CR-03 remoto

Workflow: https://github.com/KaueBrunoLopes/Orquestra/actions/runs/44677488392

- O primeiro ensaio remoto (`44675868591`) falhou antes da criação por falta de permissão D1 no token antigo (HTTP 10000). A proprietária configurou um token de teste separado `CLOUDFLARE_D1_TEST_TOKEN`; **seu valor nunca foi inserido no repositório, logs ou conversas**.
- O ensaio de sucesso executou `wrangler d1 list`, criou **duas bases exclusivas**, com nomes gerados pelo ID da execução:
  - origem: `orquestra-cr03-44677488392-1-src`
  - destino: `orquestra-cr03-44677488392-1-dst`
- Aplicou as migrações **0001 a 0004** somente na origem fictícia; alimentou dois restaurantes, duas mesas, duas tags, duas ocupações, sessões, três chamados, participantes, eventos e auditoria.
- Validou a origem com contagens e `PRAGMA foreign_key_check`.
- Exportou SQL **da origem fictícia**; importou em destino separado, comparou os totais antes da recuperação e checou chaves estrangeiras.
- Tempo registrado para **exportar + importar** o conjunto fictício: **4 segundos**. **Não é RTO nem benchmark de produção.**
- Executou **somente no destino** reconciliação simulada pós-recuperação: 1 chamado antigo e encerrado removido; 1 chamado antigo `PENDING` mantido; 1 chamado do mês corrente preservado; vínculos dependentes removidos em cascata; auditoria expirada removida; sessões ativas revogadas; epochs de mesa incrementados.
- Confirmação pós-recuperação: dois restaurantes, duas mesas e duas tags; dois chamados restantes, incluindo um pendente; zero sessões ativas de cliente/operador; nenhuma violação de FK.
- Reconsultou a origem e constatou os mesmos totais anteriores (sem mutações da recuperação).
- `cleanup` excluiu as **duas bases CR03**; log termina com `CR03 LIMPEZA: concluiu exclusao dos bancos criados` e `CR03 RESULTADO: PASSOU - D1 remoto`.

**Isolamento:** nenhuma etapa referenciou o banco existente `orquestra-homolog-db` para leitura/escrita/restore; nenhum deploy ou migração foi executado na `main` ou produção. O cenário usa exclusivamente registros fictícios.

## 3. Limitações que continuam abertas antes do piloto real

1. **CR-01 e CR-02 não são E2E HTTP/D1 real**: faltam provas adversariais no runtime Cloudflare e concorrência com vários dispositivos reais. Não confundir testes locais com certificação de isolamento sob tráfego.
2. **CR-03 é um ensaio de exportação/importação pontual**, não uma política operacional contínua de backup. Agendamento, retenção protegida, criptografia, controle de acesso, restore com dados grandes, monitoramento, RPO/RTO reais e teste periódico continuam pendentes.
3. Revogação de sessões e `access_epoch` foram **simulados no destino de teste**. Uma restauração real exigirá procedimento aprovado, controle da sequência dos eventos e verificação de credenciais revogadas *depois* do checkpoint para que acessos antigos não reapareçam.
4. Suporte, LGPD, domínio HTTPS definitivo das tags NFC e aprovação humana para piloto permanecem pendentes.
5. Não executar restauração Time Travel diretamente sobre um banco existente para fins de teste; esse recurso altera a instância restaurada.

## 4. Próximo estágio recomendado — Etapa 3

Evoluir a gestão de mesas e tags com tratamento independente de tags múltiplas, edição/desativação de mesas e operações seguras; depois melhorar sinais de uso e UX, incluindo estado de visualização do cardápio e tempo de espera quando aprovados. Trabalhar em PRs pequenos, CI verde e homologação; **não alterar produção sem autorização específica**.

O roadmap de piloto deve incluir fechamento dos controles do item 3 e nova evidência com Cloudflare runtime real, sem repetir os 70 testes manuais já registrados.

## 5. Controle de mudança

Este parecer é incorporado primeiro na **branch de teste**. O PR #11 continua como proposta de integração em `chore/homolog-cloudflare`. Essa branch tem automação de deploy ligada a push: **não realizar merge sem revisão explícita do efeito de publicação**. A conclusão do ciclo de testes não é autorização de publicar.
