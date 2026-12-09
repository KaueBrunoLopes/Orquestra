# REF-03 — Inventário de arquitetura e contratos

08/12/2026 | Baseline REF-02 publicada em homologação e produção: `1d9333bdf61e42fd17bb80a8b7c1b14893b62e85`. Deploy homolog [48083875477](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/48083875477), produção [48085300569](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/48085300569), CI main 48085300787: success. Esta etapa é exclusivamente documental. Nenhuma exclusão, mudança de runtime, schema, permissão, credencial, configuração ou deploy autorizado.

## 1. Inventário da baseline

Árvore Git recursiva não truncada: 499 blobs versionados, 60 arquivos em services/api/src, 120 em apps/web/src, 114 em services/api/test, 37 migrations e 8 workflows. Contagem por caminho, não número de testes ou arquivos do build.

| Arquivo | Bytes |
|---|---:|
| services/api/src/index.ts | 149898 |
| apps/web/src/style.css | 139675 |
| apps/web/src/restaurante/Restaurante.tsx | 57415 |
| services/api/src/routes/verticeClubRoutes.ts | 57391 |
| apps/web/src/admin/Admin.tsx | 54843 |
| apps/web/src/cliente/Cliente.tsx | 42883 |
| services/api/src/verticeStaffRoutes.ts | 34250 |

Tamanho não prova redundância ou lentidão. Não reescrever arquivos integralmente.

## 2. Dependências e fronteiras

```mermaid
flowchart TD
 NFC["NFC/QR /t/"] --> BOOT["bootstrap.ts"]
 OTHER["/admin /restaurante /equipe /fila"] --> BOOT
 BOOT -->|"NFC import dinâmico"| ENTRY["ClientEntry / Cliente"]
 BOOT --> MAIN["main.tsx"]
 ENTRY --> API["shared/api.ts"]
 MAIN --> API
 API --> WORKER["Worker único index.ts"]
 WORKER --> ROUTES["Rotas por domínio"]
 WORKER --> AUTH["Auth / origem / CSRF / crypto"]
 ROUTES --> DOMAIN["Regras / transações"]
 DOMAIN --> D1["D1 por ambiente"]
 AUTH --> D1
 WORKER --> D1
 D1 --> OUTBOX["event_outbox + versão"]
 OUTBOX --> HUB["RestaurantHub por restaurante"]
 HUB --> D1
 HUB --> MAIN
 WORKER --> AI["Workers AI opcional"]
```

Preservar lazy boot NFC, UX20/21, fontes opcionais e ordem da cascata CSS. ClientEntry e main importam style.css, blueGray.css e publicBlueGray.css: import repetido não comprova bytes duplicados. shared/api.ts prefixa /api/v1, same-origin e no-store. Não dividir Worker/D1. Homolog e produção possuem DB e DO próprios, ASSETS, AI, rate limits e cron horário. CUSTOMER_IDENTITY_LEGAL_APPROVED=true consta como var nos TOMLs, não secret; ausência na listagem de secrets não demonstra ausência da flag. Frontend VerticeStaff importa regras de verticeOperationAreas.ts da API; dependência compartilhada explícita, avaliar extração futura sem mudar contrato.

Manifests: React, React DOM e lucide-react no web; Vite/plugin React/tipos; TypeScript/Wrangler na raiz, workers-types na API. API sem dependências npm runtime declaradas; esbuild usado por testes via árvore transitiva, Playwright instalado isoladamente no workflow. Nenhuma dependência comprovadamente inútil.

## 3. Mapa de contratos agrupados

Prefixo /api/v1 omitido. Agrupamento de rotas e guardas por domínio a partir da leitura do código, não OpenAPI exaustiva. A ordem de dispatch em index.ts importa, especialmente clube antes de staff. Antes de extrair cada fatia, congelar método/path, corpo/status/error code, efeito SQL, tenant, revisão, idempotência, evento, permissões e testes.

| Superfície | Dono de código | Guardas e efeitos |
|---|---|---|
| /health | index.ts | Pública, sem PII |
| /public/tags/:tag, open, menu-view, requests, quick, after-visit, fila pública | index.ts + quickCatalog, guestContent, campaigns, waitlist, googleReview, publicMenuMode | Tag válida e/ou clientAuth, vínculo de tag/mesa/ocupação, rate limit; abertura/chamado têm efeitos |
| /restaurant/customer-identification, customers, identificação pública | customerRoutes, customerIdentity, customerLifecycle | clientAuth/restaurantAuth, flag legal, criptografia, retenção |
| /auth/login/logout, /restaurant/sessions e password | index.ts, operatorPassword, crypto | 3 sessões, revogação e senha condicional; REF-02 notifica Hub |
| /restaurant/dashboard, requests e quick-requests complete, tables release/release-all, stream, history/export.csv | index.ts, domain | restaurantAuth, estados/tenant/outbox, comanda protege fechamento |
| /restaurant/nfc-button-order, quick-catalog, guest-content, campaigns, indicators, satisfaction, waitlist, google-review, settings | index.ts + helpers | restaurantAuth, configurações e indicadores por tenant |
| /admin/auth/login, mfa/verify, logout | index.ts, crypto | Identidade admin separada; gestão exige MFA |
| /admin/auth/security, setup, rotate, revoke-others, recovery-codes | index.ts, adminMfaSetup, AdminAccountSecurity | SEC01 senha+prova fator, rotação atômica, códigos únicos; preservar rota anterior |
| /admin/restaurants, catalog, credenciais, mesas, tags, audit-logs, tooru-contact, overview, system-status, capacity-usage | index.ts, adminOverview, adminCatalog, adminSystemStatus, platformCapacity | admin MFA, tenant alvo explícito, IDs NFC imutáveis, arquivamento seguro |
| /admin/restaurants/:id/client-theme e suggestions | routes/clientThemeAdmin, clientTheme, clientThemeAi | admin MFA e CSRF específico, IA opcional |
| /admin/restaurants/:id/vertice/modules | routes/verticeAdminModules | MFA+CSRF, revisão, dependências de módulos, ocupação/comanda |
| /restaurant/vertice/modules, menu/categories/products, /public/tags/:tag/vertice/menu | verticeCatalogRoutes, verticeCatalog | Operador/cliente, CSRF de catálogo, módulo/tag |
| /vertice/devices/pair, /vertice/staff/roster/login/me/floor/logout/team/pairings/devices, /restaurant/vertice/staff e devices, /admin/restaurants/:id/vertice/team e pairings | verticeStaffRoutes | PIN+aparelho, portal ou admin MFA conforme fluxo; gerente gerencia equipe; Admin somente gerência |
| /vertice/staff/mfa/status,enroll,verify,recover,rotate-start,rotate-confirm | auth/staffMfaRoutes, staffMfa | Legado ainda montado; não controla permissões desde 05/12; preservar até auditoria de compatibilidade |
| /vertice/stream | index.ts, Hub | staffAuth, VIEW_TABLES ou VIEW_KDS, origem, invalidação somente; REF-02 |
| /vertice/calls/:id/attend | routes/verticeStaffCalls | VIEW_TABLES + write guard, só garçom/rápido; nunca BILL/liberação |
| /vertice/orders (bootstrap, settings, transfers, actions/queue, rounds/:id/approve, items/:id/cancel, pedidos por mesa/cliente) | routes/verticeOrderRoutes, domain/verticeOrders/OrderRepository/OrderActions/Transfers | CREATE_ORDER, CONFIGURE_OPERATION, TRANSFER_ITEMS, APPROVE_NFC, CANCEL_PREPARATION; NFC condicionado ao modo; idempotência |
| /vertice/kitchen/{queue,salon,settings,items/:id/advance} | routes/verticeKitchenRoutes, domain/verticeKitchen/KitchenConfig | VIEW_KDS, VIEW_TABLES, CONFIGURE_OPERATION, UPDATE_KDS; staff+orders+kds |
| /vertice/finance (basic/queue, basic/settle, basic/adjust, indicators, recent, queue, checks, entries, close) | routes/verticeFinanceRoutes, domain/verticeFinance/BasicSettlement | VIEW_BILL e permissionFor(kind)/REGISTER_PAYMENT; billing/orders, fechamento e livro |
| /vertice/print (jobs, jobs/sync, settings, refresh, attempts, events) | routes/verticePrintRoutes, domain/verticePrint | PRINT_ORDER, REPRINT_ORDER, CONFIGURE_OPERATION; manualPrint+kds+orders; tentativas |
| /vertice/operation/{permissions,seats,seats/:id} | routes/verticeOperationControls, staffWriteGuard | MANAGE_STAFF/CONFIGURE_OPERATION, revisão, transação, REF-02 |
| /public/tags/:tag/club, /restaurant/club, /vertice/staff/club | routes/verticeClubRoutes, domain/verticeClub | Cliente/operador/staff conforme ação; CSRF, livro, expiração, caixa |
| DO /connect, /broadcast, /revalidate; cron | hub, index, operationalHealth, privacyRetention | Binding interno, sessão/tenant/módulo, outbox, retenção por lotes |

## 4. Matriz de papéis

Fonte verticeStaffSeats.ts, DEFAULTS e canStaffPerform. P = permitido por padrão; – = não por padrão, não implica proibição absoluta de override. Gerente tem todas por padrão, sujeito a overrides e estado. Servidor é autoridade.

| Permissão | Garçom | Cozinha | Caixa | Gerente |
|---|:---:|:---:|:---:|:---:|
| VIEW_TABLES | P | – | P | P |
| CREATE_ORDER | P | – | – | P |
| APPROVE_NFC | P | – | – | P |
| CANCEL_PREPARATION | P | – | – | P |
| VIEW_KDS | – | P | – | P |
| UPDATE_KDS | – | P | – | P |
| TRANSFER_ITEMS | – | – | – | P |
| VIEW_BILL | P | – | P | P |
| REGISTER_PAYMENT | – | – | P | P |
| APPLY_DISCOUNT | – | – | P | P |
| APPLY_REFUND | – | – | P | P |
| PRINT_ORDER | – | P | – | P |
| REPRINT_ORDER | – | – | – | P |
| EDIT_MENU | – | – | – | P |
| MANAGE_STAFF | – | – | – | P |
| CONFIGURE_OPERATION | – | – | – | P |

Restrições rígidas: financeiro (REGISTER_PAYMENT/APPLY_DISCOUNT/APPLY_REFUND) só caixa/gerente; gestão/configuração só gerente; CANCEL_PREPARATION do garçom obrigatório. Sessão e aparelho ativos, módulo habilitado, overrides e write guard. MFA TOORU não é MFA legado gerente. Escopos CSRF: restaurant-staff-management, restaurant-club, staff-session, client-order, restaurant-catalog, admin-vertice-modules, admin-vertice-team, admin-client-theme. Origem validada globalmente em mutações; não inferir CSRF adicional em toda rota legada. Dependências: orders exige menu/staff/kds, kds exige orders, billing exige orders, manualPrint exige kds, loyalty exige staff.

## 5. Inventário D1 por grupos

37 migrations versionadas; agrupamento pela árvore Git, não esquema efetivo após replay. Core 0001–0005 (inicial, segurança, recuperação, marca, gestão tag/mesa); 0006–0012 (subtítulo, visão de mesas, conteúdo, rápidos, ordem NFC, reviews, contato); 0013–0015 (saúde, arquivamento, identificação); 0016–0019 (catálogo, staff/cadeiras, auth, MFA legado); 0020–0024 (checks, eventos de pedidos, controles, transferências, KDS); 0025–0030 (impressão, finanças, fechamento básico, guarda ocupação, rotação MFA staff, reconciliação transferências); 0031–0037 (clube, tema, campanhas, satisfação, fila, quantidade rápidos, modo menu).

Tabelas de referência vistas nas rotas: restaurants, tables, nfc_tags, table_sessions, client_sessions, auth_sessions, admin_accounts, admin_sessions, admin_recovery_codes, service_requests, quick_requests, request_events, quick_request_events, event_outbox, audit_logs, restaurant_customers, customer_identifications, customer_visits, restaurant_customer_settings, vertice_restaurant_modules, vertice_menu_categories, vertice_menu_products, vertice_staff_members, vertice_staff_devices, vertice_device_pairings, vertice_staff_sessions, vertice_staff_audit, vertice_role_grants, vertice_staff_overrides, vertice_table_seat_settings, vertice_table_seat_events, vertice_permission_events, vertice_checks, vertice_order_items, vertice_order_settings, vertice_kds_configs, vertice_print_configs, vertice_financial_entries, vertice_financial_closures, vertice_club_members, vertice_club_ledger, vertice_club_rewards, vertice_club_settings. Lista indicativa, não completa.

Preservar FK/unique, estados, guardas de revisão/concorrência, tenant, audit, outbox, idempotência e histórico financeiro; nenhuma migration aplicada removível. As 37 migrations foram lidas em lotes menores; [inventário estático de tabelas criadas/alteradas, índices e triggers](REF03_MIGRATIONS.md) concluído. Inventário de colunas, índices efetivos, FK, estados e EXPLAIN após replay ainda não concluído. Fazer replay SQLite local descartável e extrair schema na REF-08/antes da fatia pertinente; nunca consultar dados reais para isso.

## 6. Candidatos a simplificação

| Candidato | Evidência | Decisão |
|---|---|---|
| index.ts | 149898 bytes; mistura auth, SQL, API e cron | REF-05 extrair fatias de leitura pura primeiro; não reescrever |
| Admin/Restaurante/Cliente | Arquivos grandes com estados e componentes | REF-06 extrair hooks/componentes; preservar lifecycle/foco/UX |
| style.css e temas | 139675 bytes, múltiplos CSS | REF-07 mapear cascata, snapshots claro/escuro; sem apagar por grep |
| MFA legado gerente | managerMfaVerified obsoleto, canStaffPerform ignora; rotas montadas, migrations 0019/0029; UI principal sem chamada direta | REF-10 candidato a depreciação, não removível agora; provar callers/API/dados/rollback; nunca tocar MFA admin |
| recovery-codes admin antiga | Rota registrada; SEC01 usa rotate | Preservar compatibilidade até prova |
| Helpers/guardas | Tipos repetidos entre rotas | Consolidar tipos sem semântica; write guard NÃO é duplicação inútil do auth |
| CI/deploy | 8 workflows e checagens repetidas | REF-09 runner comum se cobertura idêntica; não reduzir gates |
| Branches/PRs antigos | #176 superado, #177/#180 incorporados #181, #162 testes exclusivos a verificar | REF-10 conferir ancestralidade e uso antes de arquivar |
| Scripts excepcionais | Backup, restore, reconcile 0005, Tomschef, bootstrap | Manter; frequência baixa não é obsolescência |
| npm/lock | Manifestos enxutos | Nenhuma remoção comprovada |
| Limites 250/500/750 | Snapshots e consultas; KDS produtos 750, fila 250 | REF-08 paginação/EXPLAIN medidos, não aumentar teto cegamente |
| Startup/fontes | UX20/21, JS gzip 109027 B e CSS 36219 B medidos no build REF-02 | REF-04 medir físico cold/warm, p50/p95, sem alegar latência por bytes |

## 7. Critérios de aceitação e limitações

Nenhum item marcado como comprovadamente removível. Mapa agrupado e revisão seletiva, não grafo de todos os imports nem catálogo completo JSON/status/efeito por endpoint. Antes de cada refatoração, detalhar contrato da fatia, escrever regressões faltantes, validar SQL descartável, HTTP real, tenant, navegador, CI SHA exato, backup, homolog, rollback. Sem prova, manter implementação. REF-03 não altera funcionamento. REF-04 medir antes de refatorar.

REF-02: auditoria 48083875429 executada, Access não confirmado, WAF não legível, MFA/zona não verificados, Time Travel consultável; R05 Workers 1,8%, D1 leituras 1,5%, gravações 2,5% no snapshot (não extrapolar). WS remoto autenticado e DR independente pendentes; notificação de revogação best-effort não garante fechamento imediato em falha DO. Produção REF-02 publicada, sem nova migração. Não confundir publicação com certificação integral.
