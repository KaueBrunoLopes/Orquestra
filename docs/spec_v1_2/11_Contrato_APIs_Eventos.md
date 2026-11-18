# 11 — Contratos das APIs, eventos e CSV (especificação declarativa)

**Escopo:** especificação de interface, **não** implementação. Rotas são propostas [PA], detalhes de campos/erros são recomendações [PR], pendentes de revisão OpenAPI formal [V]. Versão pública planejada `/api/v1`.

## 1. Convenções

- JSON/UTF-8 em entrada e saída, HTTPS obrigatório. Datas UTC ISO 8601, IDs opacos, erros com códigos estáveis. Todo comando é autorizado no servidor, não apenas pela interface.
- `GET` jamais cria ocupações, solicitações ou altera estado; navegação por URL HTTPS lida da tag NFC usa `POST /open` depois de inicialização real da página visível.
- Clientes não fornecem um `restaurantId` confiável; o tenant é derivado do identificador NFC público resolvido e da sessão autenticada. Equipe deriva tenant da sessão; admin autentica-se individualmente.
- Credenciais de cliente, restaurante e admin são independentes e nunca armazenadas em localStorage. Cookie HttpOnly, Secure e SameSite configurado para a topologia de domínio aprovada. Proteção CSRF em mutações e validação Origin; rate limit.
- Operações de escrita que podem ser repetidas usam `Idempotency-Key` no cabeçalho; combina-se ator/escopo, método, rota e hash do payload. Chave repetida+payload diferente é `409 IDEMPOTENCY_CONFLICT`.
- Evitar revelar informações de outro restaurante; em consulta por IDs não autorizados, retornar `404` genérico quando adequado.
- Respostas de erro contêm no mínimo `error.code`, `error.message` seguro, `requestId` e, se pertinente, `retryAfterSeconds`. Nunca expor SQL, rastros internos, hashes ou existência de outro tenant.
- Proposta de paginação: `limit` máximo 100, cursor opaco, ordenação estável por `created_at` e ID como desempate. CSV filtrado por `month=YYYY-MM` ainda retido e limite de tamanho/volume medido.

## 2. Matriz de autorização

| Ator | Visualização | Mutação | Proibido |
|---|---|---|---|
| Cliente anônimo | Restaurante/mesa pública e **chamados próprios** | Abrir ocupação e solicitar WAITER/BILL | Ver outros clientes ou operar painel |
| Funcionário | Mesas, chamados e histórico **do seu restaurante** | Atender chamados, liberar mesa, gerenciar sessão e som | Criar mesas/QR ou editar branding/cardápio |
| Admin TOORU com MFA | Restaurantes, mesas, tags NFC, credenciais e auditoria | Cadastrar, suspender, bloquear tag e redefinir acesso sem mudar URL, configurar marca | Ignorar auditoria ou executar sem autorização adequada |

## 3. API pública — cliente

| Rota | Entrada / pré-condição | Retorno de sucesso | Falhas esperadas |
|---|---|---|---|
| `GET /public/tags/{publicTagId}` | Identificador NFC permanente na URL; não é segredo. Apenas consulta. | `restaurantName`, `logoUrl`, `tableLabel`, `menuUrl`, `tableAvailability` pública mínima | 404 identificador desconhecido, 403 bloqueada (mensagem segura) |
| `POST /public/tags/{publicTagId}/open` | Navegação real, anti-CSRF/Origin, rate limit, idempotência; tag habilitada, mesa desbloqueada | `tableLabel`, `occupancyId`, `occupancyVersion`, `sessionStatus=ACTIVE` + cookie anônimo; 201 nova ocupação ou 200 reutilizada | 403 bloqueado, 409 mudança de geração/epoch, 429 abuso, 503 indisponível |
| `GET /public/sessions/current` | Cookie anônimo válido e ocupação ativa | `tableLabel`, `sessionStatus`, lista resumida de chamados **participados** ou link para listagem própria | 401 expirada, 410 ocupação encerrada |
| `POST /public/tags/{publicTagId}/requests` | Cookie ativo, `type=WAITER` ou `BILL`, `Idempotency-Key` | `requestId`, `type`, `status=PENDING`, `createdAt`, `sharedOperationalRequest:boolean` **sem identidade de terceiros** | 401/410 sessão inválida, 409 conflito de idempotência/estado, 429 |
| `GET /public/requests/{id}` | Cookie do participante; vínculo direto em `request_participants` | `requestId`, `type`, `status` (`PENDING`,`ATTENDED`,`CLOSED`), sem cronômetro | 404 não pertence ao cliente, 410 sessão encerrada |
| `GET /public/tags/{publicTagId}/requests` **[Sprint 02]** | Cookie válido, paginação; somente participantes | Página de chamados próprios | 401/410, 429 |

**Nota sobre POST `/open`:** pré-carregadores que apenas fazem `GET` não ocupam mesa. `POST` deve ocorrer automaticamente após inicialização real, sem pedir confirmação ao cliente [A]. O `publicTagId`/URL **não muda** e não autentica presença física. Isso reduz pré-visualizações, mas não impede abuso por automação JS ou por cópia da URL.

### Exemplo de contrato conceitual para solicitar atendimento

**Requisição:** cabeçalho `Idempotency-Key` aleatório e corpo `{ "type": "WAITER" }`. A autorização é pelo cookie de cliente, não pelo campo `tableId` enviado.  
**Resposta:** `{ "requestId": "req_x", "type": "WAITER", "status": "PENDING", "sharedOperationalRequest": false }`.  
Se dois dispositivos solicitarem o mesmo tipo, o segundo pode receber `sharedOperationalRequest=true`, mas não receberá identificadores dos outros participantes.

## 4. API operacional — restaurante

| Rota | Autorização, entrada e semântica | Resultado / erro |
|---|---|---|
| `POST /auth/login` | Credenciais compartilhadas, proteção antibruteforce. Admitir somente se <3 sessões não expiradas. | Cookie de sessão absoluta 24h, `expiresAt`; 429 tentativas; 409 `DEVICE_LIMIT_REACHED` no 4º acesso. |
| `POST /auth/logout` | Sessão atual; CSRF | Revoga atual; 204. |
| `GET /restaurant/sessions` | Operador autenticado | Sessões ativas do **próprio** restaurante, IDs de dispositivo opacos, último uso e expiração. |
| `DELETE /restaurant/sessions/{id}` **[PR]** | Operador do restaurante, CSRF, confirmação; nunca outra unidade | Revoga sessão escolhida; 204/404. |
| `GET /restaurant/dashboard` | Autenticação | `tables`, `pendingRequests`, `counts`, `serverTime`, `snapshotVersion`; fila BILL primeiro e FIFO por tipo. |
| `GET /restaurant/tables` | Autenticação + filtro/paginação | Mesas com estado livre/ocupada, badge de pendência; cores acessíveis. |
| `GET /restaurant/tables/{id}` **[PR]** | Autenticação e tenant | Detalhes, ocupação e chamados. |
| `GET /restaurant/requests` | Filtros tipo/status, paginação | Pendentes e histórico recente autorizado; sem dados entre tenants. |
| `POST /restaurant/requests/{id}/complete` | PENDING do tenant; idempotência | `status=ATTENDED` e, para BILL, `tableReleased=true`, `closedPendingCount`; 409 se já transicionado com ação diferente. |
| `POST /restaurant/tables/{id}/release` | Mesa ocupada, confirmação na interface, `reason` categorizado + campo observação opcional limitado | `tableReleased=true`, `closedPendingCount`; auditar motivo/ator; 409 se já liberada. |
| `GET /restaurant/history` | `month=YYYY-MM`, `limit`, `cursor`, mês disponível antes do expurgo a partir do dia 5 seguinte | Chamados encerrados e estado final, com tempo de atendimento; não incluir antigos apagados. |
| `GET /restaurant/history/export.csv` | Mesmo `month`, limites, cabeçalhos de download, controle de acesso | CSV UTF-8, cabeçalho e linhas autorizadas; 413/422 se seleção exceder limites. |
| `GET /restaurant/settings` | Autenticação | `soundEnabled`, `soundId`, sons disponíveis. |
| `PATCH /restaurant/settings` | Só `soundEnabled`, `soundId`; CSRF, validação lista fixa | Configurações salvas. Sem alterar menu/logo. |

**Aviso 15 min antes da expiração:** o frontend compara `expiresAt` assinado/obtido do servidor com relógio de referência e atualiza ao recuperar conexão; backend continua aplicando prazo absoluto, independentemente do aviso.

## 5. API administrativa — TOORU

| Rota | Operação e confirmação | Observações |
|---|---|---|
| `POST /admin/auth/login` **[PR]** | Login individual admin, primeiro fator | Sessão provisória sem acesso privilegiado antes do MFA. |
| `POST /admin/auth/mfa/verify` **[PR]** | TOTP ou código reserva | Gera sessão privilegiada; rate limit, não reusar recovery code. |
| `POST /admin/auth/logout` **[PR]** | Revogar sessão | Auditar. |
| `GET /admin/restaurants` | Buscar/listar restaurantes | Paginado, papel admin. |
| `POST /admin/restaurants` | Criar restaurante | `name`, dados mínimos e status; auditar. |
| `PATCH /admin/restaurants/{id}` | Alterar marca, menu e status | Suspensão impede operações conforme política; auditar. |
| `POST /admin/restaurants/{id}/tables` | Criar mesa | Só TOORU; limite de quantidade e etiqueta única. |
| `POST /admin/tables/{id}/tags` **[PR]** | Registrar nova tag física e URL imutável | Somente TOORU, registrar provisão; não mudar URLs de tags já cadastradas. |
| `GET /admin/restaurants/{id}/tables` **[PR]** | Consultar mesas | Status, etiquetas, epoch QR, bloqueios. |
| `POST /admin/tags/{id}/reset-access` | Confirmação de encerramento da ocupação; URL NFC imutável | Revoga sessões da mesa, encerra pendências e libera ocupação atomicamente; **não emite link novo**. |
| `POST /admin/tags/{id}/block` | Exigir confirmação de impacto | Encerra pendências/sessões e impede novas aberturas. |
| `POST /admin/tables/{id}/unblock` **[PR]** | Reativar mesa após revisão | Não reabre ocupações nem sessões antigas. |
| `POST /admin/restaurants/{id}/credentials/reset` | Redefinir credencial operacional | Rotacionar versão de credencial; revogar sessões antigas. |
| `GET /admin/audit-logs` | Filtros, paginação, mínimo necessário | 30 dias, sem exposição de tokens. |

As rotas **[PR]** são complementos para fechar fluxos já aprovados; formato final exige OpenAPI e validação de segurança.

## 6. Eventos — apenas canal operacional autenticado

**Canal proposto:** `GET /api/v1/restaurant/stream` com upgrade para WebSocket [PR]. Requer sessão restaurante ativa, Origin confiável, verificação do tenant e revalidação após revogação. Nunca permitir assinatura baseada somente em `restaurantId` informado pelo cliente.

Envelope: `eventId`, `restaurantId`, `type`, `version` (crescente por restaurante), `occurredAt`, `payload` mínimo. Eventos: `table.occupied`, `table.released`, `request.created`, `request.completed`, `request.closed`, `restaurant.status_changed`, `sync.required`.

- Eventos podem chegar repetidos ou fora de ordem; painel deduplica `eventId`, valida versão e sincroniza snapshot após lacuna ou reconexão.
- **Confirmação de comando HTTP** só após persistência; WebSocket nunca substitui transação no D1.
- Outbox é persistido com a alteração. Publicador retenta com janela de claim/lease; evento pode ser publicado mais de uma vez; ordenação deve ser reconciliada por versão.
- Eventos destinados a restaurante não são encaminhados a clientes anônimos; cliente consulta os próprios estados autorizados por HTTP, com atualização por foco/consulta periódica leve [PR, medir custo].
- O aviso sonoro depende de configuração do restaurante e da permissão de reprodução efetivamente liberada no navegador; alerta visual é obrigatório.

## 7. CSV — contrato mínimo [PR]

Colunas propostas: `mesa`, `tipo`, `criado_em`, `status`, `encerrado_em`, `duracao_segundos`, `motivo_encerramento`, `id_chamado`. Filtro obrigatório `month=YYYY-MM` definido pela data local de **criação do chamado**; expurgo desde o dia 5 seguinte. Arquivo UTF-8, com cabeçalho e separador documentado, data/hora conforme fuso escolhido. Proteger valores iniciados por `=`, `+`, `-`, `@`, tabulações ou quebras de linha perigosas; escapar aspas e delimitadores. Não incluir tokens, IPs ou identidades pessoais de clientes. Limitar período e volume; operações de exportação auditadas quando justificável. CSV não deve ser considerado anonimizado apenas por não incluir nome.

## 8. Catálogo de códigos de erro estáveis [PR]

`QR_INVALID`, `TABLE_BLOCKED`, `TABLE_SESSION_CLOSED`, `CLIENT_SESSION_REVOKED`, `DEVICE_LIMIT_REACHED`, `AUTH_EXPIRED`, `MFA_REQUIRED`, `REQUEST_STATE_CONFLICT`, `IDEMPOTENCY_CONFLICT`, `RATE_LIMITED`, `CONNECTION_UNAVAILABLE`, `TENANT_NOT_FOUND` (não revelado para não autorizados), `SERVICE_UNAVAILABLE`.

## 9. Verificação / aceite antes de implementação

- Revisar nomes/campos, estados e mensagens de erro com produto e segurança.
- Produzir e validar contrato OpenAPI 3.x formal que espelhe essas tabelas (ainda não criado).
- Definir estratégia de CSRF/cookies/domínios e autenticação WebSocket.
- Validar escala de polling de cliente e orçamento D1/Workers.
- Validar agendamento e comportamento idempotente da limpeza mensal, inclusive reexecução após falha.
- Ensaiar idempotência após timeout e corrida entre conclusão e nova solicitação.


## 9. URLs físicas permanentes / redefinição lógica [A]
**URL canônica ilustrativa:** `https://<dominio-publico>/t/<publicTagId>` — gravada **uma vez** na tag NFC. O domínio definitivo é uma verificação pendente; alterar domínio quebraria a regra de permanência sem redirecionamentos mantidos. A API recebe esse ID, resolve `nfc_tags` e responde conforme estado da mesa. Um eventual QR visual contém essa mesma URL.
**Redefinição (POST admin):** preserva tag, `publicTagId` e URL; incrementa versão interna, encerra sessões/chamados da mesa e registra auditoria. O link público continua abrindo a mesa após a redefinição. Se houver suspeita de clonagem, **não** afirmar que redefinição neutralizou a cópia; bloqueio do ID bloqueia também a tag original.
**Histórico:** `GET /api/v1/restaurant/history?month=YYYY-MM` e `/export.csv?month=YYYY-MM`. Um mês permanece consultável até o dia 4 do seguinte. A partir do dia 5 fica sujeito à remoção, com resposta vazia/documentada e status de retenção coerente. Jamais usar log de auditoria (30 dias móveis) como substituto para histórico apagado. Para sessões pendentes que atravessam o mês, cliente e restaurante continuam consultando o estado operacional atual independentemente do histórico.
**Operação administrativa de expurgo:** não expor exclusão arbitrária a usuários comuns; execução agendada e auditada tecnicamente, com retentativas seguras.
