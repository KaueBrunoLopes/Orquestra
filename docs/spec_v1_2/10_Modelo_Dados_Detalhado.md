# 10 — Modelo de dados detalhado (especificação declarativa)

**Estado:** [PA] arquitetura relacional; [PR] nomes de campos, índices e tabelas suplementares; [V] validação de DDL e concorrência durante implementação. **Este documento não contém SQL executável.**

## 1. Regras gerais

- Um banco lógico D1 multi-tenant para o piloto, com `restaurant_id` em todas as entidades operacionais. Uma unidade por restaurante [A].
- Identificadores internos opacos, não sequenciais expostos; datas persistidas em UTC, exibidas no fuso do restaurante [PR].
- `restaurant_id` **sempre derivado da autenticação**, nunca aceito como autoridade do payload da equipe. Administrador TOORU pode indicar restaurante-alvo apenas após autorização.
- FKs reais, integridade de tenant e índices por restaurante/mesa/estado [PR]. Os identificadores estrangeiros devem ser vinculados à mesma unidade, e não simplesmente existir globalmente.
- Tokens de sessão nunca registrados em texto puro nos logs; sessão armazenada como digest. Cada tag NFC tem identificador público opaco e **imutável**, que não é credencial secreta [A/PR].
- Não excluir chamado pendente. Chamados finalizados elegíveis ao expurgo **a partir do dia 5 do mês seguinte ao mês de criação local** [A/PR]; auditoria de segurança permanece por 30 dias desde o evento [A].

## 2. Dicionário de entidades

| Entidade | Campos centrais propostos | Restrições / relação |
|---|---|---|
| `restaurants` | id, name, status, branding, menu_url, created_at | Um registro por restaurante e unidade; status ACTIVE/SUSPENDED. |
| `restaurant_accounts` | id, restaurant_id, password_hash, credentials_version, updated_at | Conta operacional compartilhada por restaurante. |
| `auth_sessions` | id, restaurant_id, account_id, token_digest, expires_at, revoked_at, created_at, last_seen_at | Máximo 3 sessões operacionais ativas, admitidas atomicamente; expiração absoluta 24 h. |
| `admin_accounts` | id, email_normalized, password_hash, status, created_at | Conta individual TOORU; unicidade de login. |
| `admin_mfa_credentials` | id, admin_id, totp_secret_encrypted, recovery_codes_digest, updated_at | MFA e recuperação; segredos protegidos. |
| `tables` | id, restaurant_id, label, status, access_epoch, created_at | Etiqueta única por restaurante; bloqueio separado de ocupação; `access_epoch` revoga sessões sem trocar URL. |
| `nfc_tags` | id, restaurant_id, table_id, public_tag_id, status, created_at, disabled_at | Um identificador público imutável e único por **tag física**. Uma mesa pode possuir várias tags; somente TOORU administra. |
| `table_sessions` | id, restaurant_id, table_id, opened_at, closed_at, close_reason, generation | No máximo uma sessão ativa por mesa; geração diferente após liberação/renovação. |
| `client_sessions` | id, restaurant_id, table_session_id, token_digest, access_epoch, created_at, revoked_at | Identidade do navegador, vinculada à geração e epoch atuais, não ao URL público. |
| `service_requests` | id, restaurant_id, table_session_id, type, status, created_at, retention_month, completed_at, closed_at, close_reason, completed_by_session_id | `type`: WAITER/BILL; `status`: PENDING/ATTENDED/CLOSED; parcial único por ocupação+tipo quando PENDING. |
| `request_participants` | restaurant_id, request_id, client_session_id, joined_at | Um vínculo por chamado/dispositivo; autorização de visibilidade do cliente. |
| `request_events` | id, restaurant_id, request_id, action, actor_type, actor_session_id?, occurred_at, metadata_min | Linha de tempo do chamado, sem dados sensíveis desnecessários. |
| `restaurant_settings` | restaurant_id, sound_enabled, sound_id, updated_at | Apenas preferências operacionais; marca/menu restritos à TOORU. |
| `event_outbox` | id, restaurant_id, aggregate_id, event_type, event_version, payload_min, created_at, delivered_at, attempts, claim_expires_at | Evento e alteração do negócio na **mesma transação**; reprocessamento idempotente. |
| `audit_logs` | id, actor_type, actor_ref?, restaurant_id?, action, target_type, target_id, occurred_at, metadata_redacted | Segurança/admin; expurgo após 30 dias salvo obrigação específica validada. |
| `idempotency_records` | scope, key_digest, payload_fingerprint, result_ref, response_kind, created_at, expires_at | **Tabela complementar [PR]**; mesmo pedido repetido retorna o resultado original. |
| `restaurant_event_counters` | restaurant_id, last_version | **Tabela complementar [PR]**; versão crescente para deduplicação e deteção de lacunas. |

### Cardinalidades

`restaurants` 1:N `tables`; `tables` 1:N `nfc_tags`; `tables` 1:N `table_sessions` no histórico (até 1 ativa); `table_sessions` 1:N `client_sessions`; `table_sessions` 1:N `service_requests`; `service_requests` N:M `client_sessions` via `request_participants`; `restaurants` 1:N `auth_sessions`; `restaurants` 1:N `event_outbox`.

## 3. Índices e integridade obrigatórios

| ID | Restrição declarativa |
|---|---|
| DB-01 | Somente uma ocupação `closed_at IS NULL` por mesa, usando índice único parcial. |
| DB-02 | Somente um chamado `status=PENDING` por `table_session_id` e `type`, via índice único parcial. |
| DB-03 | Um vínculo participante por par `request_id`+`client_session_id`; não cruzar restaurantes ou ocupações. |
| DB-04 | `public_tag_id` único, opaco e imutável por tag; redefinição de acesso apenas incrementa `access_epoch`, sem alterar URL. |
| DB-05 | Sessão de cliente inválida se revogada, ocupação encerrada, mesa bloqueada ou access_epoch incompatível. |
| DB-06 | Sessão de equipe inválida se expirada/revogada ou conta/restaurante suspensos. |
| DB-07 | Quarto login recusado de modo atômico; simples `COUNT` fora da operação de admissão não basta. |
| DB-08 | Para toda mudança persistida que afeta painel, evento outbox criado na mesma transação. |
| DB-09 | Chave de idempotência vinculada ao autor, ação e hash do corpo; reuso com payload diferente retorna erro. |
| DB-10 | Nenhuma FK pode permitir associação de registros de dois restaurantes distintos. |

## 4. Operações transacionais críticas

| Operação | Na mesma transação D1 | Emissão posterior |
|---|---|---|
| Abrir URL NFC | Resolver tag→mesa/restaurante, validar estado/epoch interno, criar ou reutilizar ocupação e criar sessão de navegador | `table.occupied` somente na transição de livre→ocupada |
| Criar/juntar chamado | Verificar sessão/ocupação, localizar ou criar PENDING com restrição única, associar participante, fixar idempotência | `request.created` só se novo chamado; não emitir duplicata por participante |
| Atender chamado WAITER | Transição PENDING→ATTENDED uma vez, auditoria/registro, outbox | `request.completed` |
| Atender BILL | PENDING→ATTENDED conta, fechar demais PENDING com motivo `BILL_COMPLETED`, encerrar ocupação, revogar sessões, registrar eventos | `request.completed`, `request.closed`, `table.released` |
| Liberar manualmente | Encerrar ocupação, marcar todos pendentes CLOSED com `TABLE_MANUALLY_RELEASED`, revogar sessões, ator auditado | `request.closed`, `table.released` |
| Bloquear mesa TOORU | Marcar bloqueada, encerrar ocupação e pendências com `TABLE_BLOCKED`, revogar sessões | `table.released`, evento de bloqueio interno autorizado |
| Redefinir acesso NFC | Preservar URL e `public_tag_id`, avançar `access_epoch`, encerrar ocupação com `ACCESS_RESET`, revogar sessões | `table.released`, evento administrativo |
| Abrir login equipe | Validar senha, admitir sessão **somente se slots ativos < 3**, sem corrida | Não é necessário publicar em todos os clientes |

**Nota transacional:** D1 possui `batch()` com rollback dos statements se um falhar, mas o desenho final precisa testar condições dependentes de leitura e escrita e a integridade das decisões concorrentes. Uso de `batch()` não substitui todas as verificações de invariantes.

## 5. Erros de concorrência / reexecução

- Se duas solicitações criam PENDING ao mesmo tempo, apenas uma pode vencer. A segunda recupera o PENDING real e registra sua participação; nunca supor sucesso sem confirmar a associação.
- Se o chamado for concluído durante o segundo pedido, a aplicação não deverá associar participação a um chamado já encerrado. Retentativa segura resolve o estado atual sem gerar chamado indevido por repetição automática.
- Idempotência de chamada: proposta **24 h** de retenção da chave ou duração da ocupação, o que for maior, respeitando limites de retenção. Reutilização da mesma chave retorna referência anterior mesmo após chamada atendida.
- `event_outbox`: publicação **pelo menos uma vez**, consumidores deduplicam `eventId`; versão crescente por restaurante; se houver lacuna, enviar `sync.required` e obter snapshot.

## 6. Lifecycle e limpeza

- `service_requests`, `request_events` e `request_participants`: mês calendário calculado pelo `created_at` no fuso local do restaurante; expurgar fechados elegíveis a partir do dia 5 do mês seguinte; pendentes permanecem, inclusive após o dia 5, até um ciclo de expurgo posterior.
- `audit_logs`: 30 dias do evento [A], salvo obrigação de preservação individual e validada [J].
- `event_outbox`: preservar não entregues até reconciliação; entregues são removidos após pequena janela operacional, sem tratar outbox como auditoria.
- Sessões revogadas: limpar periodicamente; conservar metadados mínimos quando necessários para evitar ressurgimento de credenciais após restauração.
- Backup: sete cópias diárias iniciais; restauração isolada, saneamento de retenção e verificação de revogação; não reativar credenciais revogadas nem identificadores de tags desabilitados automaticamente.

## 7. Critérios de validação

Demonstrar, sob concorrência: DB-01 a DB-10; operação de conta e liberação atômica; idempotência após timeout; recuperação de outbox; isolamento por tenant; redefinição do acesso NFC; 3 logins simultâneos e 4º recusado. Não há testes executados.


## 8. Modelo de preservação de URL e integridade [A/PA]
- `nfc_tags.public_tag_id` é gerado uma vez, na emissão física, e não pode ser alterado por atualização de sessão, encerramento de mesa ou renovação administrativa. A URL canônica HTTPS é derivada deste ID e do domínio do produto.
- `nfc_tags.status` permite bloquear um identificador individual. A equipe não pode editar nem associar livremente tags a outras mesas; mudanças da associação pela TOORU devem ser auditadas e proibidas durante ocupação ativa, salvo procedimento de recuperação.
- O controle de sessões e credenciais permanece em `table_sessions`, `client_sessions` e `tables.access_epoch`, sempre no backend. Redefinir acesso encerra todas as ocupações e chamados da mesa afetada e incrementa a versão de acesso da mesa; **não** muda URL de nenhuma tag dessa mesa.
- `service_requests.retention_month` contém `YYYY-MM` do **início do chamado** no fuso local IANA do restaurante, persistido para consultas estáveis mesmo com migração de servidores. Paginação/CSV são por esse valor.
- Limpeza mensal deve selecionar registros `status != PENDING`, cujo `retention_month` esteja vencido; excluir dependências em ordem segura e em lotes. Um chamado iniciado em janeiro e ainda pendente em 05/02 permanece; concluído em 06/02, torna-se elegível à próxima execução de varredura.
- `audit_logs` continua sujeito a prazo distinto de 30 dias do evento. Para preservar consistência e verificar remoção, os dados operacionais podem ser contados em métricas **agregadas e sem identificadores pessoais** somente se a política de privacidade permitir.
- Testar mudanças de horário/fuso, calendário bissexto, falha parcial da rotina, duplicidade de agendamento e restauração de backup, antes do piloto.
