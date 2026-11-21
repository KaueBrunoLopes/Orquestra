-- Conteúdo informativo opcional. Não altera NFC, sessões, chamados ou marca.
-- Restaurante sem cadastro de conteúdo não mostra nenhuma nova opção na NFC.
CREATE TABLE restaurant_guest_content(
 restaurant_id TEXT PRIMARY KEY REFERENCES restaurants(id) ON DELETE CASCADE,
 content_json TEXT NOT NULL CHECK(length(content_json)<=10000 AND json_valid(content_json)),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
 updated_at TEXT NOT NULL
);
