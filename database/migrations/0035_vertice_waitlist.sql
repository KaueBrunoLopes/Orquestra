-- E7 (06/12/2026): fila de espera na porta do restaurante, por link/QR próprio (/fila/<id>), sem aplicativo.
-- Nome (2 a 40), número de pessoas (1 a 30) e telefone opcional (só para a equipe chamar pelo WhatsApp).
-- Dados pessoais apagados 2 dias depois da entrada (cron diário). Desligada por padrão.
CREATE TABLE restaurant_waitlist_settings(
 restaurant_id TEXT PRIMARY KEY REFERENCES restaurants(id) ON DELETE CASCADE,
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 public_id TEXT NOT NULL UNIQUE CHECK(length(public_id) BETWEEN 20 AND 64),
 updated_at TEXT NOT NULL
);
CREATE TABLE waitlist_entries(
 id TEXT PRIMARY KEY,
 restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
 token_digest TEXT NOT NULL UNIQUE,
 name TEXT NOT NULL CHECK(length(name) BETWEEN 2 AND 40),
 party_size INTEGER NOT NULL CHECK(party_size BETWEEN 1 AND 30),
 phone TEXT CHECK(phone IS NULL OR (length(phone) BETWEEN 10 AND 13 AND phone NOT GLOB '*[^0-9]*')),
 status TEXT NOT NULL DEFAULT 'WAITING' CHECK(status IN ('WAITING','CALLED','SEATED','REMOVED','LEFT')),
 created_at TEXT NOT NULL,
 called_at TEXT,
 finished_at TEXT
);
CREATE INDEX idx_waitlist_restaurant_status ON waitlist_entries(restaurant_id,status,created_at);
CREATE INDEX idx_waitlist_created ON waitlist_entries(created_at);
-- Estados finais não voltam atrás.
CREATE TRIGGER waitlist_entries_terminal BEFORE UPDATE OF status ON waitlist_entries
WHEN OLD.status IN ('SEATED','REMOVED','LEFT')
BEGIN SELECT RAISE(ABORT,'WAITLIST_TERMINAL'); END;
