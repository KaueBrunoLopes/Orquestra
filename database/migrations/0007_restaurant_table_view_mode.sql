-- Preferência visual por estabelecimento, sem alterar mesas, NFC, sessões ou chamados.
-- AUTO utiliza regra de densidade do frontend, com escolha manual persistida em D1.
ALTER TABLE restaurant_settings ADD COLUMN table_view_mode TEXT NOT NULL DEFAULT 'AUTO'
 CHECK(table_view_mode IN ('AUTO','COMFORTABLE','COMPACT'));
