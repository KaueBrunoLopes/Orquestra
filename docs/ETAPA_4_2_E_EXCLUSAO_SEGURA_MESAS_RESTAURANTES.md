# VÉRTICE / ORQUESTRA — exclusão segura de mesas e restaurantes
Data: 21/11/2026 • Escopo: somente homologação \`chore/homolog-cloudflare\` • Política Free-first.

## Objetivo
Atender à solicitação de "apagar mesas" e "apagar restaurantes" no painel administrativo, sem quebrar referências, reutilizar tags físicas ou apagar auditoria/histórico.

## Semântica escolhida
**Excluir = arquivar, não destruir dados fisicamente**.
- Mesa: exige administrador TOORU com sessão MFA, confirmação digitada da identificação da mesa e segunda confirmação. Fecha ocupação, chamados pendentes, revoga sessões de clientes, bloqueia/retira tags NFC, oculta a mesa dos painéis e preserva o rótulo original para auditoria. O nome antigo pode ser cadastrado em outra mesa; a URL NFC antiga não pode ser reciclada.
- Restaurante: exige administrador TOORU com MFA, **suspensão prévia**, confirmação digitada do slug e segunda confirmação. Revoga sessões, fecha pendências residuais, bloqueia as tags e retira o restaurante das listas e estatísticas de cadastros atuais. Histórico, configurações e slug ficam reservados. **Não existe reativação automática de restaurante arquivado.**
- Desativar mesa / suspender restaurante continuam disponíveis como operações **reversíveis**, separadas de Excluir.
- Retenção e limpeza automática seguem a política LGPD existente. A operação de arquivamento por si só **não é um pedido de eliminação de dados pessoais**. Solicitações LGPD exigem fluxo próprio, avaliação de base legal e retenções obrigatórias.

## Implementação
- Migração 0014 aditiva: \`restaurants.archived_at\`, \`tables.archived_at\`, \`tables.archived_label\` e índices; sem comandos DELETE/DROP.
- API: \`POST /api/v1/admin/tables/:id/archive\` e \`POST /api/v1/admin/restaurants/:id/archive\`, dentro de \`adminAuth\` com MFA. Confirmações obrigatórias \`confirmLabel\` e \`confirmSlug\`, controle de concorrência, limite de tentativas e auditoria.
- Consultas do catálogo TOORU, lista lateral, resumo executivo, dashboard operacional e listagem de mesas passam a excluir arquivados.
- Ações de edição/credenciais/ativação de tags não alcançam cadastros arquivados.
- UI: "Excluir mesa" na aba Mesas e NFC; "Excluir restaurante" na seção Configurações, desabilitado enquanto ativo, com explicações e duas confirmações.

## Verificação
- \`services/api/test/safe_archive_sql_test.py\`: SQLite isolado com todas as migrações, isolamento entre restaurantes, FK íntegra, sessões/solicitações, indisponibilidade NFC, proibição de reuso de slug, preservação do histórico e reuso do nome da mesa.
- \`services/api/test/safe_archive.test.ts\`: contratos de rota protegida, validação de confirmação, filtros e UI.
- Integrados ao \`ci.yml\` e \`deploy-homolog.yml\`. **Nenhuma exclusão automática de dados reais ou sintéticos do ambiente remoto**.
- Deploy da branch de homologação aplica as migrações aditivas no D1 de homologação antes de publicar o Worker. Nunca roda em \`main\` ou no banco de produção.

## Limites / aceite
- A exclusão permanente em cascata não foi oferecida, pois quebraria URLs NFC e histórico de atendimento.
- Dados históricos podem permanecer até o prazo da política de retenção; um fluxo LGPD de apagamento dirigido é assunto independente.
- Exige aceite por teste manual autenticado no Admin antes da liberação comercial. Não realizar o clique de exclusão em restaurante real.
