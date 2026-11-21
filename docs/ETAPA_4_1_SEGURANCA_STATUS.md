# ORQUESTRA — Etapa 4.1 | Segurança, isolamento e LGPD

**Situação em 21/11/2026:** 4.1-A automatizada e aprovada em CI na branch `test/4-1-a-http-ws-isolamento`; 4.1 completa **NÃO aprovada**. A produção `main` não será alterada sem autorização expressa.

## 4.1-A — HTTP, WebSocket e autorização por restaurante

**Novo arquivo:** `services/api/test/security41_http_ws.test.ts`.

O teste empacota a versão real TypeScript do Worker com esbuild e executa seu método `fetch` dentro do processo Node (sem conexão com a Cloudflare). A interface D1 é substituída por um simulador de duas identidades, restaurantes, tags e sessões separados; os testes SQL de migrations/tenants já existentes permanecem no CI como prova complementar.

| Gate | Evidência | Situação |
|---|---|---|
| API HTTP: dashboard e filas A/B | Cookies distintos, tentativa de forjar cabeçalhos `x-restaurant-id`, verificação de dados devolvidos | **PASSOU** |
| API HTTP: não atender ID de outro restaurante | POST do operador A para `req_` e `qreq_` de B e vice-versa; 404 sem gravar | **PASSOU** |
| WS HTTP: origem e sessão | `GET /restaurant/stream`: sem cookie 401, sem upgrade 426, origem externa 403 | **PASSOU** |
| WS HTTP: sala derivada de autenticação | Mesmo com `x-restaurant-id` e `x-session-id` forjados, proxy interno recebe apenas os valores da sessão D1 | **PASSOU** |
| WS broadcast: ACL e revogação | `hub.test.ts`: envia apenas para sockets do tenant, verifica sessão no D1 em cada evento e deixa de enviar após revogação | **PASSOU** |
| NFC: tag de outro restaurante | Cookie de A usando tag de B retorna `CLIENT_TABLE_MISMATCH` antes de consultar participantes | **PASSOU** |
| Administração | Rota Admin protegida: sem sessão 401; operador sem acesso 401; MFA ausente 403 | **PASSOU** |
| Sessões e origem POST | Expiração, revogação e requisição de origem não autorizada negadas sem gravações | **PASSOU** |

Execução CI `44927031282`: **149 testes Node aprovados, 0 falhas**, além dos testes SQL/Python e build TypeScript/React. Não há alterações na lógica do produto ou na API; a entrega amplia a cobertura automatizada.

**Limitações explícitas:** o D1 nos testes HTTP é um mock. O endpoint WS do Worker é testado até o repasse ao objeto de sala; o teste do `RestaurantHub` simula sockets e a validação D1. Não houve handshake WebSocket real, Cloudflare remota, criação de restaurantes na homologação ou prova de proteção da infraestrutura externa. Portanto, **não é homologação de segurança completa**.

## Continuação planejada

### 4.1-B — Segurança em runtime (P0, pendente)

- Executar teste E2E autenticado e autorizado usando **dois restaurantes fictícios em homologação**, nunca credenciais de cliente comercial.
- Verificar tentativa cruzada nos endpoints reais: painel, histórico, solicitações rápidas, finalizar conta, configurações, URLs de tags e sessões.
- Validar WebSocket real, origem, isolamento por sala e bloqueio após revogar uma sessão, sem interferir nos demais restaurantes.
- Registrar somente status, códigos HTTP e resultado; nunca copiar para evidência cookies, senhas, tokens, tags permanentes ou códigos MFA.
- Exige ambiente controlado com duas contas de teste. **Não executar contra dados de restaurantes reais.**

### 4.1-C — Controles de autenticação e abuso (P0, testes automatizados concluídos; infraestrutura pendente)

- Revisar MFA do Admin, códigos de recuperação, expiração e troca de senhas, limite de dispositivos e invalidação de sessões.
- Revisar CSRF/origem, `SameSite`, `HttpOnly`, `Secure`, `CSP`, `frame-ancestors`, `Referrer-Policy` e uso de URLs externas.
- Verificar rate limits de aberturas NFC, solicitações rápidas, logins, MFA e endpoints administrativos; exercitar falhas seguras.
- Conferir escopo e rotação de credenciais de infraestrutura; sem exibir nem copiar secrets.


**Atualização 21/11/2026:** adicionados `services/api/test/security41c_auth_http.test.ts` e `services/api/test/security41c_auth_sql_test.py` ao CI. Identificador de limite por IP agora **ignora** `X-Forwarded-For` sem `CF-Connecting-IP` e usa bucket conservador `unknown` quando necessário. Cobertos: 8/6/8 tentativas, hash de senha, validade de cookies e logout, MFA TOTP monotônico, recuperação de uso único. Ver `docs/ETAPA_4_1_C_AUTENTICACAO_ABUSO.md`.

**Pendente antes de produção:** comprovar infraestrutura Cloudflare real, Access/WAF, TLS/cabeçalhos na borda, inventário e rotação de secrets. Testes HTTP utilizam D1 simulado; SQL usa SQLite descartável.

### 4.1-D — Privacidade, LGPD e retenção (controles técnicos em validação; revisão jurídica P0 pendente)

- Inventariar o que o produto coleta por cliente, sessão, operador e restaurante e a finalidade de cada campo.
- **Atualização 21/11/2026:** implementado expurgo incremental após chamados, com limpeza de sessões expirada/revogadas, códigos MFA consumidos e ocupações fechadas sem dependências. Criada rota pública `/privacidade` e link no rodapé NFC. Inventário, procedimentos de direitos e incidentes em `docs/ETAPA_4_1_D_LGPD_PRIVACIDADE_RETENCAO.md`. Testes SQLite e Node na suíte de CI.
- Validar política de retenção/expurgo e backups, auditoria, exportação, exclusão ou anonimização quando aplicável.
- Preparar documentos operacionais de privacidade, papéis de controlador/operador, incidentes e processos de atendimento a solicitações de titulares; obter revisão jurídica antes de declarar conformidade.

### Gates para a próxima fase

1. CI e testes de privacidade/retencao automatizados verdes **não** autorizam lançamento comercial ou publicação de produção.
2. 4.1-B, 4.1-C e 4.1-D continuam pendentes; abrir PRs separados para qualquer falha real identificada.
3. `main` permanece preservada e alterações pagas de proteção do GitHub continuam adiadas por decisão do proprietário.
4. Sem piloto comercial. A primeira implantação será produção oficial somente após os gates P0 e autorização expressa.
