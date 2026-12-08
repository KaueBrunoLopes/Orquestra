# REF-03 — Migrations: inventário estático

Baseline 1d9333bdf61e42fd17bb80a8b7c1b14893b62e85. Declarações nomeadas nos SQL versionados. Não é schema efetivo após replay: DROP/renome/reconstrução, constraints, FK, índices implícitos e colunas exigem inspeção local descartável. Nenhum SQL executado. Não excluir migrations aplicadas.

| Arquivo | CREATE TABLE | ALTER TABLE | CREATE INDEX | CREATE TRIGGER |
|---|---|---|---:|---:|
| 0001_initial.sql | restaurants, tables, nfc_tags, table_sessions, client_sessions, service_requests, request_participants, request_events, restaurant_accounts, auth_sessions, restaurant_settings, admin_accounts, admin_sessions, admin_recovery_codes, audit_logs, restaurant_event_counters, event_outbox, idempotency_records | — | 12 | 1 |
| 0002_security.sql | security_rate_limits | admin_accounts | 0 | 0 |
| 0003_mfa_recovery.sql | — | admin_recovery_codes | 1 | 0 |
| 0004_branding.sql | — | restaurants | 0 | 0 |
| 0005_table_tag_management.sql | — | tables, nfc_tags, client_sessions, table_sessions | 1 | 0 |
| 0006_nfc_welcome_subtitle.sql | — | restaurants | 0 | 0 |
| 0007_restaurant_table_view_mode.sql | — | restaurant_settings | 0 | 0 |
| 0008_restaurant_guest_content.sql | restaurant_guest_content | — | 0 | 0 |
| 0009_quick_service_requests.sql | restaurant_quick_catalog, quick_requests, quick_request_participants, quick_request_events | — | 5 | 0 |
| 0010_restaurant_nfc_button_order.sql | restaurant_nfc_button_order | — | 0 | 0 |
