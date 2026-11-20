# ORQUESTRA — Etapa 3 · Pacote 1 | Administração de Mesas e NFC

**Estado:** implementação isolada na branch \`feature/pacote1-mesas-nfc\`; não integrada à homologação/produção.
**Escopo:** API, regras operacionais, migração aditiva, ações nos controles existentes e testes específicos. **Proibido redesign.**
**Base:** \`chore/homolog-cloudflare\` (separada de \`main\`); PR #11 da Etapa 2 permanece independente.

## Entregas e aceite

| ID | Operação | Regra de funcionamento e aprovação |
|---|---|---|
| P1-01 | Renomear mesa | \`PATCH /api/v1/admin/tables/:id\`; identificador único no restaurante; preserva IDs, tags, URLs, ocupações e nome histórico de cada ocupação; conflito = HTTP 409 |
| P1-02 | Desativar/reativar mesa | \`POST /api/v1/admin/tables/:id/disable|enable\`; soft-disable com \`tables.disabled_at\`, sem DELETE; desativar fecha ocupação/pendências, revoga clientes e incrementa época; reativar não desbloqueia tags individuais |
| P1-03 | Bloquear/desbloquear/resetar **uma tag** | \`POST /api/v1/admin/tags/:id/block|unblock|reset-access\`; status/época aplicados apenas na tag indicada; sessões novas vinculadas ao ID/época da tag; outras tags e a ocupação da mesa permanecem intactas |
| P1-04 | Bloquear/desbloquear **mesa inteira** | \`POST /api/v1/admin/tables/:id/block|unblock\`; revogar acessos à mesa, fechar ocupação e pendências com auditoria; manter status individual de cada tag; impedir desbloqueio global de mesa desativada |
| P1-05 | Substituir NFC | \`POST /api/v1/admin/tags/:id/replace\`; tag anterior marcada retirada e nunca reativável; nova tag obtém ID/URL diferentes; \`replaced_by_tag_id\` impede emissão dupla em corridas; URLs já emitidas nunca são alteradas |
| P1-06 | Suspender/reativar restaurante | \`PATCH /api/v1/admin/restaurants/:id\` com \`status\`; ao suspender, fechar todas as ocupações/pendências e revogar todos os clientes e operadores do tenant em lote transacional; reativação não ressuscita sessões; demais tenants intactos |

Todas as ações administrativas exigem **sessão administrativa TOORU com MFA**, não são disponibilizadas ao restaurante como operador.

## Regras essenciais de estado

- Mesa: \`ACTIVE\` ou \`BLOCKED\`; \`disabled_at != NULL\` distingue **desativada** de **bloqueada**.
- Tag: \`ACTIVE\` ou \`BLOCKED\`; \`retired_at != NULL\` significa **retirada definitivamente**. Uma tag retirada preserva o \`public_tag_id\` para auditoria, mas nunca autentica.
- Bloqueio/reset de tag altera somente \`nfc_tags.access_epoch\`; bloqueio/desativação de mesa altera \`tables.access_epoch\`.
- Cliente novo vincula \`client_sessions.nfc_tag_id\` e \`tag_access_epoch\`; os controles server-side rejeitam tag suspensa, retirada ou com época diferente. Os clientes legados com \`nfc_tag_id IS NULL\` são tratados pela verificação de tag na URL pública, até suas sessões expirarem.
- Renomear mesa não altera \`table_sessions.table_label_snapshot\`, que alimenta o histórico CSV de ocupações abertas após implantação. Para dados históricos anteriores, a migração preserva o último nome conhecido (não há como recuperar automaticamente nomes pretéritos ausentes).
- Uma tag bloqueada não bloqueia outra tag da mesma mesa; bloquear mesa impede **todas** as tags; desbloquear mesa não desbloqueia tags individuais.
- Uma substituição física **não** regrava tag antiga; ela continua com URL antiga inutilizável e a nova recebe outra URL. Não gravar tags definitivas antes de decidir domínio canônico HTTPS.
- Suspensão de restaurante mantém cadastro, configurações, mesas, tags e histórico, mas revoga as sessões operacionais e do cliente; reativação demanda novo login/nova visita NFC.

## Migração e ordem segura na homologação

**ATENÇÃO:** a implantação automática de \`chore/homolog-cloudflare\` faz \`wrangler deploy\`, **não** aplica automaticamente as migrações. Publicar código P1 antes de aplicar \`0005_table_tag_management.sql\` quebra as consultas novas.

1. Revisar código e CI na branch isolada. Não mesclar em \`main\`.
2. Efetuar inspeção de esquema em D1 de teste e executar todas as migrações num banco fictício, inclusive \`0005\`.
3. Antes de aplicar na homologação, verificar a existência de backup seguro acessível, versão da migração, nome e ID de \`orquestra-homolog-db\` e janela sem tráfego crítico.
4. Aplicar **somente** \`database/migrations/0005_table_tag_management.sql\` na base D1 de homologação após inspeção das colunas e autorização de publicação. Os \`ALTER TABLE\` são aditivos, sem \`DROP\` nem exclusão; não reaplicar a migração.
5. Confirmar \`PRAGMA table_info(tables)\`, \`nfc_tags\`, \`client_sessions\` e \`table_sessions\`, integridade de FKs, contagens de dados e valores antigos preservados.
6. Só então mesclar PR P1 em \`chore/homolog-cloudflare\` (isso pode publicar o Worker automaticamente). Confirmar Actions verde, versão publicada e executá-lo com tags/restaurantes **fictícios**.
7. Executar os 6 testes focados previstos no prompt, registrar evidências sem segredos. Se houver falha do Worker, fazer rollback do Worker, **mantendo as colunas aditivas**; nunca tentar desfazer o esquema com \`DROP TABLE\`.
8. Homologação não é produção. Não alterar \`main\` nem aplicar migrações em produção sem aceite humano separado.

## Dependências e riscos

- **Dados históricos:** o nome histórico só pode ser congelado retroativamente no estado disponível durante a migração.
- **Tags antigas:** não há informação de qual tag originou cada sessão histórica; a verificação por URL e a expiração natural mitigam o intervalo. Não alegar revogação seletiva perfeita de sessões legadas.
- **Concorrência:** o SQLite local valida as regras, mas ainda falta teste HTTP adversarial no runtime Cloudflare para garantia de produção.
- **Bloqueio individual:** pedidos da mesa já persistidos continuam na fila, pois podem pertencer a clientes de outra tag; encerramento total é uma operação de mesa.
- **Credenciais:** o fluxo de suspensão invalida acesso operacional; não altera MFA dos administradores TOORU.
- **Segurança e custo:** manter rate limit, origem, cookies, isolamento por \`restaurant_id\` e ausência de envio de IDs/token de sessão em logs.
- **Interface:** botões e formulários aproveitam estilos existentes; nenhum redesign, CSS ou identidade visual neste pacote.

## Critério de aceite

- CI passa: TypeScript, testes Node, testes SQL preexistentes, novo \`mesa_nfc_pacote1_test.py\` e build.
- Todos os seis fluxos passam em ambiente de teste; não há duplicidade de tag substituta, vazamento entre tenants, alteração de URL ou renascimento de sessão encerrada.
- Evidência de migração aditiva antes do deploy Worker.
- Registrar **PASSOU / FALHOU / BLOQUEADO / NÃO EXECUTADO** com ID, resultado, commit, Actions e evidência sanitizada.
- **Sem merge automático** até que a dependência do esquema tenha sido executada com segurança.


---

## Execução comprovada na Cloudflare — 20/11/2026

- **CI com testes do Pacote 1:** GitHub Actions aprovado na branch `feature/pacote1-mesas-nfc` (inclusive TypeScript e build), após correções dos testes de concorrência existentes.
- **D1 descartável:** [workflow 44681523674](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/44681523674) — migrações 0001–0005, tag individual, substituição, snapshot, FKs e isolamento; **PASSOU**, banco temporário excluído.
- **D1 de homologação identificado pelo UUID:** [workflow 44681948696](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/44681948696) — conferência de esquema prévia, exportação de snapshot temporário no runner, aplicação exclusivamente da migração **0005**, comparação de contagens, conferência de histórico e FK; **PASSOU**. O snapshot foi removido ao final do job, não constituindo backup permanente.
- **Limpeza de infraestrutura de testes:** os dois workflows de uso único e seus arquivos gatilho foram removidos da branch após as evidências terem sido registradas. O CI normal permanece.
- **Worker de homologação:** aplicar deploy apenas após CI verde e merge da PR; o deploy é disparado por push em `chore/homolog-cloudflare` e exige `ORQUESTRA_HOMOLOG_DEPLOY_ENABLED`.
- **Ainda não comprovado:** E2E HTTP real com administrador MFA e clientes físicos (precisa de credenciais e aparelhos); nenhum teste do painel em navegador autentica automaticamente pelo CI. As provas de banco e TypeScript não equivalem a validação de ponta a ponta.
