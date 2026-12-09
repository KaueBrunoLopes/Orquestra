-- MENU-P4: configuração publicada por produto e snapshot financeiro imutável.
-- Aplicar somente com backup e validação do candidato. Rollback antigo falha fechado
-- para produtos com opções publicadas em vez de aceitar pedidos sem opções.
ALTER TABLE vertice_menu_products ADD COLUMN option_groups_json TEXT NOT NULL DEFAULT '[]'
 CHECK(json_valid(option_groups_json) AND json_type(option_groups_json)='array' AND length(CAST(option_groups_json AS BLOB))<=7800);
ALTER TABLE vertice_order_items ADD COLUMN option_snapshot_json TEXT
 CHECK(option_snapshot_json IS NULL OR (json_valid(option_snapshot_json) AND json_type(option_snapshot_json)='array'));
ALTER TABLE vertice_order_items ADD COLUMN base_unit_price_cents INTEGER
 CHECK(base_unit_price_cents IS NULL OR (typeof(base_unit_price_cents)='integer' AND base_unit_price_cents BETWEEN 0 AND 100000000));
CREATE TRIGGER vertice_option_snapshot_immutable BEFORE UPDATE OF option_snapshot_json,base_unit_price_cents ON vertice_order_items
 BEGIN SELECT RAISE(ABORT,'VERTICE_ITEM_SNAPSHOT_IMMUTABLE'); END;
CREATE TRIGGER vertice_option_snapshot_required BEFORE INSERT ON vertice_order_items
 WHEN EXISTS(SELECT 1 FROM vertice_menu_products p WHERE p.restaurant_id=NEW.restaurant_id AND p.id=NEW.product_id AND p.option_groups_json<>'[]')
 AND (NEW.option_snapshot_json IS NULL OR NEW.base_unit_price_cents IS NULL)
 BEGIN SELECT RAISE(ABORT,'VERTICE_OPTION_SNAPSHOT_REQUIRED'); END;
CREATE TRIGGER vertice_option_snapshot_price BEFORE INSERT ON vertice_order_items
 WHEN NEW.option_snapshot_json IS NOT NULL AND (NEW.base_unit_price_cents IS NULL OR NEW.unit_price_cents<>NEW.base_unit_price_cents+
 COALESCE((SELECT SUM(json_extract(j.value,'$.extraCents')) FROM json_each(NEW.option_snapshot_json) j),0))
 BEGIN SELECT RAISE(ABORT,'VERTICE_OPTION_PRICE_MISMATCH'); END;
