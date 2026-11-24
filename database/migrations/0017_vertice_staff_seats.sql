-- VÉRTICE P2 — Funcionários, dispositivos e mapa de cadeiras. Esquema ADITIVO.
-- NÃO ativar módulos nem aplicar D1 remoto antes de backup independente validado.
CREATE TABLE vertice_staff_members (
 id TEXT PRIMARY KEY CHECK(id GLOB 'vst_*'),
 restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
 display_name TEXT NOT NULL CHECK(length(display_name) BETWEEN 2 AND 100),
 role TEXT NOT NULL CHECK(role IN ('WAITER','KITCHEN','CASHIER','MANAGER')),
 pin_hash TEXT NOT NULL CHECK(length(pin_hash) BETWEEN 32 AND 220),
 pin_salt TEXT NOT NULL CHECK(length(pin_salt) BETWEEN 16 AND 160),
 status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','DISABLED')),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE(restaurant_id,id)
);
CREATE INDEX idx_vertice_staff_restaurant ON vertice_staff_members(restaurant_id,status,role);

CREATE TABLE vertice_staff_devices (
 id TEXT PRIMARY KEY CHECK(id GLOB 'vsd_*'),
 restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
 device_token_digest TEXT NOT NULL UNIQUE,
 label TEXT NOT NULL CHECK(length(label) BETWEEN 2 AND 80),
 status TEXT NOT NULL DEFAULT 'AUTHORIZED' CHECK(status IN ('AUTHORIZED','REVOKED')),
 authorized_at TEXT NOT NULL,
 revoked_at TEXT,
 UNIQUE(restaurant_id,id),
 CHECK((status='AUTHORIZED' AND revoked_at IS NULL) OR status='REVOKED')
);
CREATE INDEX idx_vertice_devices_tenant_status ON vertice_staff_devices(restaurant_id,status);

CREATE TABLE vertice_staff_sessions (
 id TEXT PRIMARY KEY CHECK(id GLOB 'vss_*'),
 restaurant_id TEXT NOT NULL,
 staff_id TEXT NOT NULL,
 device_id TEXT NOT NULL,
 token_digest TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL,
 expires_at TEXT NOT NULL,
 revoked_at TEXT,
 FOREIGN KEY(restaurant_id,staff_id) REFERENCES vertice_staff_members(restaurant_id,id),
 FOREIGN KEY(restaurant_id,device_id) REFERENCES vertice_staff_devices(restaurant_id,id)
);
CREATE INDEX idx_vertice_sessions_tenant_staff ON vertice_staff_sessions(restaurant_id,staff_id,expires_at,revoked_at);

CREATE TABLE vertice_role_grants (
 restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
 role TEXT NOT NULL CHECK(role IN ('WAITER','KITCHEN','CASHIER','MANAGER')),
 permission TEXT NOT NULL CHECK(length(permission) BETWEEN 3 AND 60),
 allowed INTEGER NOT NULL CHECK(allowed IN (0,1)),
 updated_at TEXT NOT NULL,
 PRIMARY KEY(restaurant_id,role,permission)
);
CREATE TABLE vertice_staff_overrides (
 restaurant_id TEXT NOT NULL,
 staff_id TEXT NOT NULL,
 permission TEXT NOT NULL CHECK(length(permission) BETWEEN 3 AND 60),
 allowed INTEGER NOT NULL CHECK(allowed IN (0,1)),
 updated_at TEXT NOT NULL,
 PRIMARY KEY(restaurant_id,staff_id,permission),
 FOREIGN KEY(restaurant_id,staff_id) REFERENCES vertice_staff_members(restaurant_id,id)
);
-- Valor/estorno sempre exige perfil CAIXA ou GERENTE mesmo que override permita.
-- A verificação adicional ocorre no backend: front-end NÃO é autoridade.

CREATE TABLE vertice_table_seat_settings (
 restaurant_id TEXT NOT NULL,
 table_id TEXT NOT NULL,
 seat_count INTEGER NOT NULL DEFAULT 4 CHECK(seat_count BETWEEN 1 AND 60),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
 updated_at TEXT NOT NULL,
 PRIMARY KEY(restaurant_id,table_id),
 FOREIGN KEY(restaurant_id,table_id) REFERENCES tables(restaurant_id,id)
);
CREATE TABLE vertice_table_seat_events (
 id TEXT PRIMARY KEY CHECK(id GLOB 'vse_*'),
 restaurant_id TEXT NOT NULL,
 table_id TEXT NOT NULL,
 actor_staff_id TEXT,
 previous_count INTEGER NOT NULL CHECK(previous_count BETWEEN 1 AND 60),
 next_count INTEGER NOT NULL CHECK(next_count BETWEEN 1 AND 60),
 occurred_at TEXT NOT NULL,
 reason TEXT NOT NULL CHECK(length(reason) BETWEEN 2 AND 160),
 FOREIGN KEY(restaurant_id,table_id) REFERENCES tables(restaurant_id,id),
 FOREIGN KEY(restaurant_id,actor_staff_id) REFERENCES vertice_staff_members(restaurant_id,id)
);
CREATE INDEX idx_vertice_seat_events ON vertice_table_seat_events(restaurant_id,table_id,occurred_at);
