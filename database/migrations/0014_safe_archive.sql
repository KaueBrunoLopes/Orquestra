-- 0014: exclusão lógica segura de restaurantes e mesas (homologação).
-- Sem DROP/DELETE e sem remoção de FKs: preservar sessões, chamados, tags e auditoria.
-- archived_at identifica cadastro oculto das listagens/fluxos operacionais.
-- archived_label guarda identificação humana antes de liberar UNIQUE(restaurant_id,label).
ALTER TABLE restaurants ADD COLUMN archived_at TEXT;
ALTER TABLE tables ADD COLUMN archived_at TEXT;
ALTER TABLE tables ADD COLUMN archived_label TEXT;
CREATE INDEX idx_restaurants_archived ON restaurants(archived_at,status);
CREATE INDEX idx_tables_restaurant_archived ON tables(restaurant_id,archived_at,status);
