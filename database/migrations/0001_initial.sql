-- TOORU SaaS MVP / SQLite-D1. Todos os tempos: UTC em ISO 8601, exceto o mês-calendário local.
PRAGMA foreign_keys = ON;

CREATE TABLE restaurants (
 id TEXT PRIMARY KEY,
 slug TEXT NOT NULL UNIQUE,
 name TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','SUSPENDED')),
 timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
 menu_url TEXT,
 logo_url TEXT,
 created_at TEXT NOT NULL
);
CREATE TABLE tables (
 id TEXT PRIMARY KEY,
 restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
 label TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','BLOCKED')),
 access_epoch INTEGER NOT NULL DEFAULT 1 CHECK(access_epoch > 0),
 created_at TEXT NOT NULL,
 UNIQUE(restaurant_id,id),
 UNIQUE(restaurant_id,label)
);
CREATE INDEX idx_tables_restaurant ON tables(restaurant_id,status);

CREATE TABLE nfc_tags (
 id TEXT PRIMARY KEY,
 restaurant_id TEXT NOT NULL,
 table_id TEXT NOT NULL,
 public_tag_id TEXT NOT NULL UNIQUE CHECK(length(public_tag_id)>=20),
 status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','BLOCKED')),
 created_at TEXT NOT NULL,
 disabled_at TEXT,
 FOREIGN KEY(restaurant_id,table_id) REFERENCES tables(restaurant_id,id)
);
CREATE INDEX idx_tags_table ON nfc_tags(restaurant_id,table_id);
CREATE TRIGGER immutable_nfc_tag_identity BEFORE UPDATE OF public_tag_id,restaurant_id,table_id ON nfc_tags
BEGIN SELECT RAISE(ABORT,'NFC_TAG_IDENTITY_IMMUTABLE'); END;

CREATE TABLE table_sessions (
 id TEXT PRIMARY KEY,
 restaurant_id TEXT NOT NULL,
 table_id TEXT NOT NULL,
 opened_at TEXT NOT NULL,
 closed_at TEXT,
 close_reason TEXT,
 FOREIGN KEY(restaurant_id,table_id) REFERENCES tables(restaurant_id,id),
 UNIQUE(restaurant_id,id)
);
CREATE UNIQUE INDEX one_open_session_per_table ON table_sessions(table_id) WHERE closed_at IS NULL;
CREATE INDEX idx_table_sessions_current ON table_sessions(restaurant_id,table_id,closed_at);

CREATE TABLE client_sessions (
 id TEXT PRIMARY KEY,
 restaurant_id TEXT NOT NULL,
 table_session_id TEXT NOT NULL,
 token_digest TEXT NOT NULL UNIQUE,
 access_epoch INTEGER NOT NULL,
 created_at TEXT NOT NULL,
 revoked_at TEXT,
 FOREIGN KEY(restaurant_id,table_session_id) REFERENCES table_sessions(restaurant_id,id),
 UNIQUE(restaurant_id,id)
);
CREATE INDEX idx_client_sessions_active ON client_sessions(restaurant_id,table_session_id,revoked_at);

CREATE TABLE service_requests (
 id TEXT PRIMARY KEY,
 restaurant_id TEXT NOT NULL,
 table_session_id TEXT NOT NULL,
 type TEXT NOT NULL CHECK(type IN ('WAITER','BILL')),
 status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','ATTENDED','CLOSED')),
 retention_month TEXT NOT NULL CHECK(retention_month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
 created_at TEXT NOT NULL,
 completed_at TEXT,
 closed_at TEXT,
 close_reason TEXT,
 completed_by_session_id TEXT,
 FOREIGN KEY(restaurant_id,table_session_id) REFERENCES table_sessions(restaurant_id,id),
 UNIQUE(restaurant_id,id)
);
CREATE UNIQUE INDEX one_pending_request_per_type ON service_requests(table_session_id,type) WHERE status='PENDING';
CREATE INDEX idx_requests_dashboard ON service_requests(restaurant_id,status,type,created_at);
CREATE INDEX idx_requests_retention ON service_requests(restaurant_id,retention_month,status);

CREATE TABLE request_participants (
 restaurant_id TEXT NOT NULL,
 request_id TEXT NOT NULL,
 client_session_id TEXT NOT NULL,
 joined_at TEXT NOT NULL,
 PRIMARY KEY(request_id,client_session_id),
 FOREIGN KEY(restaurant_id,request_id) REFERENCES service_requests(restaurant_id,id) ON DELETE CASCADE,
 FOREIGN KEY(restaurant_id,client_session_id) REFERENCES client_sessions(restaurant_id,id)
);
CREATE INDEX idx_participants_session ON request_participants(restaurant_id,client_session_id);

CREATE TABLE request_events (
 id TEXT PRIMARY KEY,
 restaurant_id TEXT NOT NULL,
 request_id TEXT NOT NULL,
 action TEXT NOT NULL,
 occurred_at TEXT NOT NULL,
 actor_type TEXT NOT NULL,
 actor_ref TEXT,
 metadata TEXT,
 FOREIGN KEY(restaurant_id,request_id) REFERENCES service_requests(restaurant_id,id) ON DELETE CASCADE
);

CREATE TABLE restaurant_accounts (
 id TEXT PRIMARY KEY,
 restaurant_id TEXT NOT NULL UNIQUE REFERENCES restaurants(id),
 password_hash TEXT NOT NULL,
 credentials_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE auth_sessions (
 id TEXT PRIMARY KEY,
 restaurant_id TEXT NOT NULL,
 account_id TEXT NOT NULL REFERENCES restaurant_accounts(id),
 token_digest TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL,
 expires_at TEXT NOT NULL,
 revoked_at TEXT,
 last_seen_at TEXT NOT NULL,
 FOREIGN KEY(restaurant_id) REFERENCES restaurants(id),
 UNIQUE(restaurant_id,id)
);
CREATE INDEX idx_auth_sessions_active ON auth_sessions(restaurant_id,expires_at,revoked_at);

CREATE TABLE restaurant_settings (
 restaurant_id TEXT PRIMARY KEY REFERENCES restaurants(id),
 sound_enabled INTEGER NOT NULL DEFAULT 1 CHECK(sound_enabled IN (0,1)),
 sound_id TEXT NOT NULL DEFAULT 'soft' CHECK(sound_id IN ('soft','classic','discreet')),
 updated_at TEXT NOT NULL
);

CREATE TABLE admin_accounts (
 id TEXT PRIMARY KEY,
 email_normalized TEXT NOT NULL UNIQUE,
 password_hash TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','DISABLED')),
 totp_secret_enc TEXT NOT NULL,
 created_at TEXT NOT NULL
);
CREATE TABLE admin_sessions (
 id TEXT PRIMARY KEY,
 admin_id TEXT NOT NULL REFERENCES admin_accounts(id),
 token_digest TEXT NOT NULL UNIQUE,
 expires_at TEXT NOT NULL,
 revoked_at TEXT,
 mfa_verified INTEGER NOT NULL CHECK(mfa_verified IN (0,1))
);
CREATE TABLE admin_recovery_codes (
 admin_id TEXT NOT NULL REFERENCES admin_accounts(id) ON DELETE CASCADE,
 code_digest TEXT NOT NULL,
 used_at TEXT,
 PRIMARY KEY(admin_id,code_digest)
);

CREATE TABLE audit_logs (
 id TEXT PRIMARY KEY,
 restaurant_id TEXT,
 actor_type TEXT NOT NULL,
 actor_ref TEXT,
 action TEXT NOT NULL,
 target_type TEXT,
 target_id TEXT,
 occurred_at TEXT NOT NULL,
 metadata TEXT
);
CREATE INDEX idx_audit_created ON audit_logs(occurred_at);

CREATE TABLE restaurant_event_counters (
 restaurant_id TEXT PRIMARY KEY REFERENCES restaurants(id),
 last_version INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE event_outbox (
 id TEXT PRIMARY KEY,
 restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
 event_type TEXT NOT NULL,
 event_version INTEGER NOT NULL,
 payload TEXT NOT NULL,
 created_at TEXT NOT NULL,
 delivered_at TEXT,
 attempts INTEGER NOT NULL DEFAULT 0,
 UNIQUE(restaurant_id,event_version)
);
CREATE INDEX idx_outbox_pending ON event_outbox(delivered_at,created_at);
CREATE TABLE idempotency_records (
 scope TEXT NOT NULL,
 key_digest TEXT NOT NULL,
 body_digest TEXT NOT NULL,
 request_id TEXT NOT NULL,
 created_at TEXT NOT NULL,
 expires_at TEXT NOT NULL,
 PRIMARY KEY(scope,key_digest)
);
