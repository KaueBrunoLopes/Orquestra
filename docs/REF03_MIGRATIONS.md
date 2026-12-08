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
| 0011_restaurant_google_reviews.sql | restaurant_google_review_settings | — | 0 | 0 |
| 0012_tooru_contact_settings.sql | tooru_contact_settings | — | 0 | 0 |
| 0013_platform_job_health.sql | platform_job_health | — | 0 | 0 |
| 0014_safe_admin_archiving.sql | — | restaurants, tables | 2 | 2 |
| 0015_customer_identification.sql | restaurant_customer_settings, restaurant_customers, customer_visits, customer_identifications | — | 3 | 0 |
| 0016_vertice_catalog_p0.sql | vertice_restaurant_modules, vertice_menu_categories, vertice_menu_products | — | 2 | 0 |
| 0017_vertice_staff_seats.sql | vertice_staff_members, vertice_staff_devices, vertice_staff_sessions, vertice_role_grants, vertice_staff_overrides, vertice_table_seat_settings, vertice_table_seat_events | — | 4 | 0 |
| 0018_vertice_staff_auth.sql | vertice_device_pairings, vertice_staff_audit | vertice_staff_members | 2 | 0 |
| 0019_vertice_manager_mfa.sql | vertice_staff_mfa, vertice_staff_mfa_recovery | vertice_staff_sessions | 0 | 0 |
| 0020_vertice_checks.sql | vertice_order_settings, vertice_checks, vertice_check_rounds, vertice_order_items | — | 2 | 6 |
| 0021_vertice_order_events.sql | vertice_order_events | — | 2 | 2 |
| 0022_vertice_operation_controls.sql | vertice_permission_events | — | 0 | 5 |
| 0023_vertice_transfers.sql | vertice_transfer_commands, vertice_transfer_lines | — | 0 | 5 |
| 0024_vertice_kds.sql | vertice_kds_configs, vertice_kds_transitions, vertice_delivery_evidence | vertice_order_items | 1 | 7 |
| 0025_vertice_manual_print.sql | vertice_print_configs, vertice_print_jobs, vertice_print_attempts, vertice_print_attempt_events | — | 3 | 8 |
| 0026_vertice_finance.sql | vertice_financial_entries, vertice_financial_closures | — | 4 | 10 |
| 0027_vertice_basic_settlement.sql | — | vertice_financial_closures | 0 | 0 |
| 0028_vertice_occupancy_close_guard.sql | — | — | 0 | 1 |
| 0029_vertice_staff_mfa_rotation.sql | vertice_staff_mfa_rotations | — | 0 | 0 |
| 0030_vertice_transfer_reconciliation.sql | — | — | 0 | 1 |
| 0031_vertice_club.sql | vertice_club_settings, vertice_club_rewards, vertice_club_members, vertice_club_ledger | vertice_restaurant_modules | 7 | 3 |
| 0032_client_theme.sql | restaurant_client_theme | — | 0 | 0 |
| 0033_vertice_campaigns.sql | restaurant_campaigns | — | 0 | 0 |
| 0034_vertice_satisfaction.sql | restaurant_satisfaction_settings, satisfaction_responses | — | 1 | 1 |
| 0035_vertice_waitlist.sql | restaurant_waitlist_settings, waitlist_entries | — | 2 | 1 |
| 0036_quick_request_quantity.sql | — | quick_requests | 0 | 0 |
| 0037_public_menu_mode.sql | — | restaurants | 0 | 0 |
