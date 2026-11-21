-- ORQUESTRA 4.3 — exclusão administrativa segura (arquivamento lógico).
-- Mantém chaves, eventos, histórico e NFC permanente para impedir que
-- URLs antigas passem a apontar para outra mesa/estabelecimento.
ALTER TABLE restaurants ADD COLUMN deleted_at TEXT;
ALTER TABLE tables ADD COLUMN deleted_at TEXT;

CREATE INDEX idx_restaurants_not_deleted ON restaurants(deleted_at,status);
CREATE INDEX idx_tables_not_deleted ON tables(restaurant_id,deleted_at,status);

-- Uma exclusão nunca é revertida silenciosamente por outro endpoint.
CREATE TRIGGER prevent_restaurant_unarchive
BEFORE UPDATE OF deleted_at ON restaurants
WHEN OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL
BEGIN SELECT RAISE(ABORT,'RESTAURANT_ARCHIVE_IMMUTABLE'); END;

CREATE TRIGGER prevent_table_unarchive
BEFORE UPDATE OF deleted_at ON tables
WHEN OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL
BEGIN SELECT RAISE(ABORT,'TABLE_ARCHIVE_IMMUTABLE'); END;
