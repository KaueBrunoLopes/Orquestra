-- ORQUESTRA 3.8-B: catálogo configurável e chamados rápidos independentes de WAITER/BILL.
-- Migração aditiva. Nenhuma reconstrução de service_requests ou mudança nas tags NFC.
CREATE TABLE restaurant_quick_catalog (
 restaurant_id TEXT PRIMARY KEY REFERENCES restaurants(id) ON DELETE CASCADE,
 content_json TEXT NOT NULL CHECK(json_valid(content_json) AND length(content_json)<=6000),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
 updated_at TEXT NOT NULL
);

CREATE TABLE quick_requests (
 id TEXT PRIMARY KEY,
 restaurant_id TEXT NOT NULL,
 table_session_id TEXT NOT NULL,
 item_id TEXT NOT NULL,
 item_label TEXT NOT NULL CHECK(length(item_label) BETWEEN 2 AND 42),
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
CREATE UNIQUE INDEX one_pending_quick_per_item ON quick_requests(table_session_id,item_id) WHERE status='PENDING';
CREATE INDEX idx_quick_requests_dashboard ON quick_requests(restaurant_id,status,created_at);
CREATE INDEX idx_quick_requests_retention ON quick_requests(restaurant_id,retention_month,status);

CREATE TABLE quick_request_participants (
 restaurant_id TEXT NOT NULL,
 request_id TEXT NOT NULL,
 client_session_id TEXT NOT NULL,
 joined_at TEXT NOT NULL,
 PRIMARY KEY(request_id,client_session_id),
 FOREIGN KEY(restaurant_id,request_id) REFERENCES quick_requests(restaurant_id,id) ON DELETE CASCADE,
 FOREIGN KEY(restaurant_id,client_session_id) REFERENCES client_sessions(restaurant_id,id)
);
CREATE INDEX idx_quick_participants_client ON quick_request_participants(restaurant_id,client_session_id);

CREATE TABLE quick_request_events (
 id TEXT PRIMARY KEY,
 restaurant_id TEXT NOT NULL,
 request_id TEXT NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('CREATED','ATTENDED','CLOSED')),
 occurred_at TEXT NOT NULL,
 actor_type TEXT NOT NULL CHECK(actor_type IN ('CLIENT','RESTAURANT','SYSTEM')),
 actor_ref TEXT,
 FOREIGN KEY(restaurant_id,request_id) REFERENCES quick_requests(restaurant_id,id) ON DELETE CASCADE
);
CREATE INDEX idx_quick_events_request ON quick_request_events(restaurant_id,request_id,occurred_at);
