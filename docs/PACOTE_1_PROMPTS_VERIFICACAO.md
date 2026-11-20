# ORQUESTRA — Pacote 1 | Prompt de verificação focado

Atue como revisor técnico de um sistema SaaS multi-restaurante em Cloudflare Workers + D1 + Durable Objects + React. Confira o código implementado no PR do **Pacote 1 — Mesas e NFC** e valide suas regras funcionais. Não redesenhe interface, não amplie escopo e não repita os 70 testes de homologação anteriores.

**Primeiro:** confirme commit/branch, execução completa do CI e disponibilidade da migração \`database/migrations/0005_table_tag_management.sql\`. Não faça deploy nem mutações no D1 existente antes de conferir que as novas colunas foram aplicadas na base escolhida. Nunca use dados reais para um teste destrutivo.

## Cenários mínimos (6)

**P1-01 — Edição de mesa:** criar duas mesas no mesmo restaurante; tentar renomear a primeira com nome da segunda (deve retornar 409), depois renomear corretamente. Confirmar estabilidade de \`table.id\`, tag IDs, URLs e histórico CSV por snapshot da ocupação. Verificar também um restaurante B sem alteração.

**P1-02 — Desativação e reativação:** com ocupação e chamado pendente, desativar mesa A; verificar \`disabled_at\`, bloqueio dos acessos, encerramento da ocupação e pendência, revogação dos clientes e preservação dos dados. Reativar; confirmar que tags individuais bloqueadas/retiradas continuam inativas e que sessões encerradas não renascem. Tentar desbloquear diretamente uma mesa desativada: esperar 409.

**P1-03 — Tags independentes:** vincular tags A1 e A2 à MESMA mesa; abrir um cliente por tag. Bloquear A1; A1 deve falhar e A2 deve permanecer funcional, sem encerrar a mesa nem seus chamados existentes. Desbloquear A1; verificar que a sessão antiga permanece inválida pelo \`access_epoch\` e exige nova abertura. Redefinir A2 sem alterar a URL e sem invalidar A1.

**P1-04 — Bloqueio global:** com duas tags ativas e um chamado, bloquear a mesa; ambas as URLs devem impedir novos acessos, a ocupação e pendências encerram, as sessões tornam-se inválidas. Desbloquear; confirmar que o status individual de cada tag foi preservado e não houve restauração automática de sessão.

**P1-05 — Substituição definitiva:** substituir A1; conferir que a URL antiga permanece gravada porém inutilizável, e que A3 tem token e URL diferentes. Tentar reativar a antiga (409). Acionar substituição simultaneamente com duas chamadas: **no máximo um** \`replaced_by_tag_id\` pode vencer, e não deve haver duas tags novas emitidas por uma única substituição. Confirmar A2 inalterada.

**P1-06 — Suspensão de restaurante:** preparar restaurantes A e B, com sessões e solicitações abertas; suspender A. Conferir que A não permite login nem NFC, que operadores e clientes de A foram revogados, ocupações e pendências foram encerradas, cadastros/tags/histórico continuam. B deve permanecer integralmente funcional. Reativar A: novas sessões devem ser exigidas, sem reabrir ocupações antigas.

## Verificações transversais

- Comandos administrativos disponíveis apenas após MFA da TOORU.
- Isolamento por \`restaurant_id\`; falha em IDs inexistentes e manipulação de IDs de outro tenant.
- Transações \`db.batch\`, índices únicos, FKs e histórico sem regressão.
- \`public_tag_id\` imutável; nenhum código gera URL nova em bloqueio/desbloqueio/reset.
- Erros 401/403/404/409/410 adequados; operações inválidas não podem registrar sucesso falso.
- Corridas, reconexão e duas abas; validar limites da associação de cookie ao domínio.
- Sem disparar migrações no D1 principal, sem tokens em logs, sem alterações de design.
- Registrar o que foi **testado em SQLite local** separado do que foi **testado no runtime Cloudflare**.

## Resultado esperado

Entregue uma tabela: \`ID | Cenário | Resultado esperado | Resultado real | Evidência | Status | Commit\`.

Ao final, indique:
1. P1-01 a P1-06: PASSOU / FALHOU / BLOQUEADO / NÃO EXECUTADO.
2. Regressões observadas, com linha/arquivo e severidade.
3. Estado da migração D1 e do deploy; nunca confundir CI verde com homologação real.
4. Plano mínimo de correção apenas para falhas comprovadas.
5. Parecer "Apto para integração na homologação" **somente** se migração/validação estiverem completas; caso contrário, "Aguardando migração ou teste".

Não marcar produção como pronta sem aceite humano.
