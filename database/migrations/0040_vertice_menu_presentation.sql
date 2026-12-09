-- MENU-P4: destaque, combo como produto composto e promoção única por produto.
ALTER TABLE vertice_menu_products ADD COLUMN featured INTEGER NOT NULL DEFAULT 0 CHECK(featured IN (0,1));
ALTER TABLE vertice_menu_products ADD COLUMN product_kind TEXT NOT NULL DEFAULT 'PRODUCT' CHECK(product_kind IN ('PRODUCT','COMBO'));
ALTER TABLE vertice_menu_products ADD COLUMN offer_json TEXT NOT NULL DEFAULT 'null' CHECK(json_valid(offer_json) AND json_type(offer_json) IN ('null','object'));
ALTER TABLE vertice_order_items ADD COLUMN offer_ref TEXT;
ALTER TABLE vertice_order_items ADD COLUMN regular_unit_price_cents INTEGER CHECK(regular_unit_price_cents IS NULL OR (typeof(regular_unit_price_cents)='integer' AND regular_unit_price_cents BETWEEN 0 AND 100000000));
CREATE TRIGGER vertice_offer_snapshot_immutable BEFORE UPDATE OF offer_ref,regular_unit_price_cents ON vertice_order_items
 BEGIN SELECT RAISE(ABORT,'VERTICE_ITEM_SNAPSHOT_IMMUTABLE'); END;
-- Worker antigo não pode cobrar preço integral quando promoção válida está ativa.
CREATE TRIGGER vertice_offer_snapshot_required BEFORE INSERT ON vertice_order_items
 WHEN EXISTS(SELECT 1 FROM vertice_menu_products p WHERE p.restaurant_id=NEW.restaurant_id AND p.id=NEW.product_id
 AND json_extract(p.offer_json,'$.priceCents')<p.price_cents
 AND julianday(NEW.created_at)>=julianday(json_extract(p.offer_json,'$.startsAt'))
 AND julianday(NEW.created_at)<julianday(json_extract(p.offer_json,'$.endsAt'))
 AND (NEW.offer_ref IS NOT json_extract(p.offer_json,'$.id') OR NEW.base_unit_price_cents IS NOT json_extract(p.offer_json,'$.priceCents') OR NEW.regular_unit_price_cents IS NOT p.price_cents))
 BEGIN SELECT RAISE(ABORT,'VERTICE_OFFER_SNAPSHOT_REQUIRED'); END;
