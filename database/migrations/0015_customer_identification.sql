-- 3.9 Identificação opcional NFC / CRM isolado por restaurante.
-- Aditivo, desligado por padrão. Não modifica sessões, chamados, tags ou histórico.
CREATE TABLE restaurant_customer_settings (
 restaurant_id TEXT PRIMARY KEY REFERENCES restaurants(id),
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
 updated_at TEXT NOT NULL
);
CREATE TABLE restaurant_customers (
 id TEXT PRIMARY KEY,
 restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
 name_cipher TEXT NOT NULL,
 phone_cipher TEXT NOT NULL,
 phone_lookup_digest TEXT NOT NULL,
 first_seen_at TEXT NOT NULL,
 last_seen_at TEXT NOT NULL,
 visit_count INTEGER NOT NULL DEFAULT 0 CHECK(visit_count>=0),
 UNIQUE(restaurant_id,id),
 UNIQUE(restaurant_id,phone_lookup_digest)
);
CREATE INDEX idx_customers_tenant_last_seen ON restaurant_customers(restaurant_id,last_seen_at DESC);

-- Nunca guardar o ID de ocupação histórico na base duradoura; chave HMAC de deduplicação.
CREATE TABLE customer_visits (
 id TEXT PRIMARY KEY,
 restaurant_id TEXT NOT NULL,
 customer_id TEXT NOT NULL,
 occupancy_digest TEXT NOT NULL,
 created_at TEXT NOT NULL,
 UNIQUE(restaurant_id,customer_id,occupancy_digest),
 FOREIGN KEY(restaurant_id,customer_id) REFERENCES restaurant_customers(restaurant_id,id) ON DELETE CASCADE
);
CREATE INDEX idx_customer_visits_customer ON customer_visits(restaurant_id,customer_id);

-- Apenas decisão deste dispositivo nesta sessão: identificação ou opção por pular.
-- Limpeza em Cron quando a sessão/ocupação encerrar, antes de expurgar sessões antigas.
CREATE TABLE customer_identifications (
 restaurant_id TEXT NOT NULL,
 client_session_id TEXT NOT NULL,
 table_session_id TEXT NOT NULL,
 customer_id TEXT,
 status TEXT NOT NULL CHECK(status IN ('IDENTIFIED','SKIPPED')),
 created_at TEXT NOT NULL,
 PRIMARY KEY(restaurant_id,client_session_id),
 CHECK((status='IDENTIFIED' AND customer_id IS NOT NULL) OR (status='SKIPPED' AND customer_id IS NULL)),
 FOREIGN KEY(restaurant_id,client_session_id) REFERENCES client_sessions(restaurant_id,id) ON DELETE CASCADE,
 FOREIGN KEY(restaurant_id,table_session_id) REFERENCES table_sessions(restaurant_id,id),
 FOREIGN KEY(restaurant_id,customer_id) REFERENCES restaurant_customers(restaurant_id,id)
);
CREATE INDEX idx_customer_identifications_session ON customer_identifications(restaurant_id,table_session_id);
