> **TOORU — MVP Atendimento para Restaurantes | Versão documental 1.2 | 17/11/2026**  
> **Situação:** especificação para revisão; **não** autoriza programação, criação de repositório, configuração de Cloudflare ou publicação.  
> **Legenda:** **[A]** aprovado nas rodadas; **[P]** proposta técnica aprovada conceitualmente, dependente de detalhamento/testes; **[V]** requer verificação externa ou prova; **[J]** requer validação jurídica.

# 04 — Dados, APIs e eventos

## 1. Modelo lógico [P]
`restaurants`, `restaurant_accounts`, `auth_sessions`, `admin_accounts`, `admin_mfa_credentials`, `tables`, `table_sessions`, `client_sessions`, `service_requests`, `request_participants`, `request_events`, `restaurant_settings`, `event_outbox`, `audit_logs`.

Chaves principais opacas; timestamps UTC; `restaurant_id` onde aplicável; FK e restrições tenant; identificadores públicos de tags NFC são permanentes e não devem ser registrados indiscriminadamente; credenciais de sessão são digests e nunca aparecem em logs. Histórico de chamados por mês calendário, com expurgo a partir do dia 5 do mês seguinte [A]; auditoria de segurança com retenção independente de 30 dias [A].

## 2. Invariantes
- No máximo uma `table_session` ativa por mesa (índice único parcial).
- No máximo um `service_request` PENDING por (`table_session_id`,`type`) (índice único parcial).
- Participante único por (`request_id`,`client_session_id`).
- Sessões de cliente referem-se à geração/ocupação atual; liberação revoga acesso.
- Conta atendida, pendências encerradas e mesa liberada na mesma transação.
- Liberação manual e bloqueio/renovação encerram pendências com motivo, não como atendimento concluído.
- Registros de outbox inseridos na mesma transação das mudanças de negócio.

## 3. API pública proposta (v1)
`GET /api/v1/public/tags/:publicTagId` identifica sem ocupar; `POST /api/v1/public/tags/:publicTagId/open` cria/reutiliza ocupação e emite sessão anônima; `GET /api/v1/public/sessions/current`; `POST /api/v1/public/requests` (`type=WAITER|BILL`, idempotency key); `GET /api/v1/public/requests/:id` apenas participantes autorizados.

## 4. API restaurante proposta
`POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/restaurant/dashboard`, `GET /api/v1/restaurant/tables`, `GET /api/v1/restaurant/requests`, `POST /api/v1/restaurant/requests/:id/complete`, `POST /api/v1/restaurant/tables/:id/release`, `GET /api/v1/restaurant/history`, `GET /api/v1/restaurant/history/export.csv`, `GET/PATCH /api/v1/restaurant/settings`, `GET/DELETE /api/v1/restaurant/sessions` [P].

## 5. API admin proposta
`POST/GET /api/v1/admin/restaurants`, `PATCH /api/v1/admin/restaurants/:id`, `POST /api/v1/admin/restaurants/:id/tables`, `POST /api/v1/admin/tags/:id/reset-access`, `POST /api/v1/admin/tags/:id/block`, `POST /api/v1/admin/restaurants/:id/credentials/reset`, `GET /api/v1/admin/audit-logs` [P].

## 6. HTTP e idempotência
200/201 sucesso; 400/422 inválido; 401 não autenticado; 403 não autorizado; 404 inexistente/não revelado; 409 conflito; 429 rate-limit; 5xx falha. Escritas com chave de idempotência e persistência do resultado conforme janela definida. Em disputa de chamado pendente, associar participante ao mesmo chamado autorizado, não criar outro [P].

## 7. Eventos WebSocket [P]
`table.occupied`, `table.released`, `request.created`, `request.completed`, `request.closed`, `restaurant.status_changed`, `sync.required`. Envelope: `eventId`, `restaurantId`, `type`, `version`, `occurredAt`, `payload`. Autorização no handshake, validação da sessão ativa, reconexão com snapshot e deduplicação por ID/versão. Não transmitir fluxo operacional a clientes anônimos.

## 8. Pontos que exigem formalização [V]
OpenAPI 3.x completo (schemas, erros, exemplos), DDL/migrações, matriz de transações e sequenciamento outbox, política de expiração/idempotência, payloads de eventos, versão e paginação, modelo de autenticação de WebSocket e CSV. **Nenhum destes arquivos de implementação foi criado.**


---
**Atualização v1.2:** consultar o documento `14_NFC_URL_Fixa_Retencao_Mensal.md`, que prevalece sobre referências anteriores a QR rotativo e histórico móvel de 30 dias. Permanecem vigentes DEC-001–DEC-044 nos demais aspectos; DEC-045 e DEC-046 detalham e substituem as regras de identificação física e retenção operacional.


## Atualização v1.2 — modelo normalizado [A/PA]
Adicionar `nfc_tags` (`id`, `restaurant_id`, `table_id`, `public_tag_id UNIQUE`, `status`, `created_at`, `disabled_at`), uma URL fixa para cada tag. `tables` mantém `access_epoch` ou equivalente e geração de ocupação. `client_sessions` é ligada à geração/epoch e invalidada após liberação, bloqueio ou redefinição. Tags diferentes podem apontar à mesma mesa se cadastradas pela TOORU, sem duplicar a ocupação.
`service_requests` terá `created_at` UTC e `retention_month` correspondente ao calendário local do restaurante (por exemplo `2027-01`). A limpeza elegível ocorre a partir do dia 5 do mês posterior. `PENDING` é exceção obrigatória; após encerrar chamada antiga, será excluída em varredura posterior se seu mês de criação já venceu. `request_events` e `request_participants` seguem a mesma eliminação com integridade referencial.
A exportação CSV deve filtrar o **mês de abertura do chamado** e não oferecer dados de mês já expurgado. Logs administrativos mantêm sua própria janela móvel de 30 dias.
