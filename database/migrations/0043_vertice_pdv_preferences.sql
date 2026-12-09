-- Sugestão por restaurante, nunca uma cobrança automática.
CREATE TABLE vertice_pdv_preferences (
 restaurant_id TEXT PRIMARY KEY REFERENCES restaurants(id),
 service_fee_bp INTEGER NOT NULL DEFAULT 1000 CHECK(typeof(service_fee_bp)='integer' AND service_fee_bp BETWEEN 0 AND 10000),
 revision INTEGER NOT NULL CHECK(revision>=1),
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,mutation_key TEXT NOT NULL CHECK(length(mutation_key) BETWEEN 16 AND 80),
 FOREIGN KEY(restaurant_id,updated_by) REFERENCES vertice_staff_members(restaurant_id,id)
);
