-- E6 (06/12/2026): campanhas da página do cliente, por dia da semana, horário e mesa.
-- Migração ADITIVA: uma linha opcional por restaurante (JSON validado no servidor), como o conteúdo ao cliente.
-- Sem campanhas, a página do cliente continua igual. Contadores vêm dos chamados de interesse já gravados (nada por visualização).
CREATE TABLE restaurant_campaigns(
 restaurant_id TEXT PRIMARY KEY REFERENCES restaurants(id) ON DELETE CASCADE,
 content_json TEXT NOT NULL CHECK(length(content_json)<=12000 AND json_valid(content_json)),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
 updated_at TEXT NOT NULL
);
