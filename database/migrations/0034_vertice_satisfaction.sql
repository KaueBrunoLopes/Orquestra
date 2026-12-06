-- E7 (06/12/2026): pesquisa de satisfação depois de pedir a conta. Nota de 1 a 5 e até 3 marcadores de uma lista fixa,
-- sem texto livre e sem identificar a pessoa. Uma resposta por celular por visita. Desligada por padrão.
-- O link do Google continua independente da nota (nunca filtra quem avalia no Google).
CREATE TABLE restaurant_satisfaction_settings(
 restaurant_id TEXT PRIMARY KEY REFERENCES restaurants(id) ON DELETE CASCADE,
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 updated_at TEXT NOT NULL
);
CREATE TABLE satisfaction_responses(
 id TEXT PRIMARY KEY,
 restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
 client_session_id TEXT NOT NULL UNIQUE,
 table_id TEXT NOT NULL,
 rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
 tags_json TEXT NOT NULL DEFAULT '[]' CHECK(length(tags_json)<=200 AND json_valid(tags_json)),
 created_at TEXT NOT NULL
);
CREATE INDEX idx_satisfaction_restaurant_time ON satisfaction_responses(restaurant_id,created_at);
CREATE TRIGGER satisfaction_responses_immutable BEFORE UPDATE ON satisfaction_responses
BEGIN SELECT RAISE(ABORT,'SATISFACTION_IMMUTABLE'); END;
