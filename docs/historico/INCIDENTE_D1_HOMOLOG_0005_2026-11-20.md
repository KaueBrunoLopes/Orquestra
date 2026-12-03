# Incidente — D1 homologação: migração 0005 marcada como pendente

**20/11/2026.** A publicação da Etapa 3.7-A2 falhou na execução
https://github.com/KaueBrunoLopes/Orquestra/actions/runs/44831770925
por `duplicate column name: disabled_at: SQLITE_ERROR [code: 7500]`.

## Diagnóstico comprovado nos logs
- O Wrangler alcança o D1 remoto de homologação `orquestra-homolog-db` (ID `eb3fafcf-c853-40a1-8acb-38b5e9210284`).
- O histórico D1 considera pendentes `0005_table_tag_management.sql` e `0006_nfc_welcome_subtitle.sql`.
- A `0005` tenta criar `tables.disabled_at`, que já existe. A `0006` não chegou a ser aplicada.
- Não há evidência suficiente, só pelo erro, de que **todas** as outras instruções da `0005` tenham sido aplicadas.

## Recuperação controlada — homologação exclusivamente

Antes de rodar `wrangler d1 migrations apply`, o workflow executa
`scripts/reconcile-homolog-0005.mjs` com o mesmo token e destino explícito.

1. Confirma o nome do Worker, do D1, seu UUID e `ENVIRONMENT = homologation`.
2. Confirma que o arquivo `0005` não mudou em relação ao conjunto de operações esperado.
3. Lê **somente metadados e contagens agregadas** do banco: registros de migração
   0001–0006, tipos de sete colunas, índice exato de três campos, FK da tag e
   quantidade de sessões antigas sem snapshot.
4. Se qualquer verificação falhar, aborta o deploy sem tocar em `d1_migrations` ou
   no schema. **Não é uma migração idempotente por omissão de erros.**
5. Se o schema da `0005` está integralmente presente, e somente o registro da
   `0005` falta, insere **exclusivamente o nome desse arquivo** na tabela de
   histórico `d1_migrations`, com condições de schema também no SQL.
6. Consulta novamente e exige que a `0005` conste no histórico; só então o
   Wrangler original aplica a `0006` e publica o Worker da homologação.
7. Em deploys subsequentes, a reconciliação é inerte se a 0005 já estiver
   registrada e o schema continuar íntegro.

Nenhuma coluna é removida, recriada ou atualizada; nada é aplicado em `main`,
produção, `TOORU_LP` ou banco de terceiros. A rotina não divulga nomes de
restaurantes, tokens ou URLs de tags. Todas as ações são registradas no log do
GitHub Actions.

## Critério de conclusão
- CI Node + verificação de SQL em SQLite local, revisão de PR.
- Log do job pós-merge deve mostrar reconciliação aprovada, `0006` aplicada,
  deploy Wrangler concluído e sucesso da workflow.
- Sem acesso visual ao navegador autenticado, o aceite manual da A2 permanece
  pendente até validação de skeleton, glassmorphism, rodapé e texto personalizado.

**Se a checagem encontrar estrutura incompleta, não se deve marcar 0005 como
aplicada manualmente.** Interromper e inspecionar a divergência sinalizada para
recuperação com um pacote específico e auditável.
