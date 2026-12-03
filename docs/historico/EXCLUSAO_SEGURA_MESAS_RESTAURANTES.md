# VÉRTICE — Exclusão segura de mesas e restaurantes (Admin TOORU)

**Área:** `/admin` → selecionar restaurante → **Mesas e NFC** ou **Configurações**.
**Implementação:** migração 0014 + métodos `DELETE` autenticados com MFA.
**Escopo:** branch `chore/homolog-cloudflare`, produção `main` preservada.

## Por que arquivar, em vez de apagar fisicamente?

Mesas estão ligadas a tags NFC permanentes, ocupações, solicitações,
eventos, relatórios e auditoria. Apagar as chaves em cascata pode quebrar
históricos e permitir reutilização de URLs NFC perigosamente. Portanto,
as ações exibidas como **Excluir** fazem uma **exclusão administrativa
lógica, irreversível pelo painel**. O item some das listas ativas, mas os
registros permanecem para rastreabilidade e retenção LGPD existente.

### Excluir mesa

1. No tab **Mesas e NFC**, usar o botão discreto **Excluir mesa**.
2. Digitar exatamente a identificação apresentada e confirmar o resumo.
3. A API (`DELETE /api/v1/admin/tables/{id}`) exige MFA, Origin válido,
   `intent=ARCHIVE_TABLE` e `confirmLabel` exato.
4. A transação marca `deleted_at`, bloqueia a mesa, incrementa sua época
   de acesso, encerra ocupação e solicitações pendentes, revoga clientes
   associados e retira definitivamente as tags NFC da mesa.
5. A mesa não reaparece na lista, e a tag antiga não pode gerar atendimento
   ou ser atribuída a outra mesa. Histórico, auditoria e referências ficam
   intactos.

### Excluir restaurante

1. Abrir **Configurações** do estabelecimento e a **Zona de exclusão**.
2. Digitar o identificador de acesso `slug` exato e confirmar.
3. A API (`DELETE /api/v1/admin/restaurants/{id}`) exige MFA, Origin válido,
   `intent=ARCHIVE_RESTAURANT` e `confirmSlug`.
4. A transação suspende e arquiva o restaurante, encerra ocupações e
   solicitações, revoga todas as sessões operacionais e de clientes, arquiva
   mesas e retira todas as tags NFC. O restaurante não aparece mais no
   catálogo, na sidebar nem nas contagens de estabelecimentos ativos.
5. URLs NFC antigas deixam de funcionar. O histórico do restaurante ainda
   existe para auditoria e retenção técnica.

**Importante:** para evitar reciclar identificadores que já fizeram parte
de NFC/histórico, o **slug do restaurante e o rótulo de uma mesa arquivada
permanecem reservados**. A exclusão **não é destruição integral de dados
pessoais**; solicitações de eliminação LGPD seguem o fluxo específico de
retenção/privacidade, com análise da obrigação de conservação.

## Garantias de segurança

- Somente administrador TOORU com MFA; operadores do restaurante não
  podem excluir mesas nem restaurantes.
- Verificação de `Origin` em qualquer método `DELETE`.
- Dupla confirmação no UI + confirmação exata também no servidor.
- `db.batch` do D1 executa a alteração como transação; conflitos não
  transformam repetição em nova exclusão.
- Triggers no SQLite/D1 impedem limpar `deleted_at` para reativar.
- Rotas existentes de edição, criação de tag ou reativação não podem
  modificar mesa/restaurante arquivado.
- A auditoria registra `TABLE_ARCHIVED` e `RESTAURANT_ARCHIVED`.
- Migração aditiva `0014_safe_admin_archiving.sql` não elimina tabelas,
  relacionamentos, tags ou históricos.

## Validação

O CI inclui:
- Testes Node do Worker real compilado com D1 sintético para MFA,
  confirmação, Origin, idempotência e isolamento entre dois tenants.
- Testes Python SQLite com **todas** as migrações do projeto, executando
  SQL extraído do Worker, confirmando fechamento, revogação, isolamento,
  integridade referencial e triggers.
- Typecheck, frontend build, validação de segurança, carga e recuperação.
- O deploy de homologação aplica a migration **antes** de publicar o Worker,
  evitando consultas a colunas não existentes.

Nenhuma exclusão de restaurante ou mesa de verdade foi realizada
automaticamente durante a entrega. O fluxo exige interação administrativa
expressa, no painel da homologação.
