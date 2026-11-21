-- 3.8-C: link Google opcional por restaurante, sem perfil, nota ou conteúdo do cliente.
-- Padrão: convite oculto. Não altera mesa, sessão NFC, chamados nem URLs físicas.
CREATE TABLE restaurant_google_review_settings(
 restaurant_id TEXT PRIMARY KEY REFERENCES restaurants(id) ON DELETE CASCADE,
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 review_url TEXT NOT NULL DEFAULT '' CHECK(length(review_url)<=500),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
 updated_at TEXT NOT NULL,
 CHECK(enabled=0 OR length(review_url)>0)
);
