-- Atendimento BALCAO: adaptador lógico reutilizável para as FKs de comanda.
-- Não é mesa física, não entra no salão, não recebe NFC, nem é transferível.
ALTER TABLE tables ADD COLUMN service_kind TEXT NOT NULL DEFAULT 'TABLE' CHECK(service_kind IN('TABLE','COUNTER'));
CREATE INDEX vertice_table_service_kind ON tables(restaurant_id,service_kind,status);
CREATE TABLE vertice_counter_config (
 restaurant_id TEXT PRIMARY KEY REFERENCES restaurants(id),
 enabled INTEGER NOT NULL CHECK(enabled IN(0,1)),revision INTEGER NOT NULL CHECK(revision>=1),
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,mutation_key TEXT NOT NULL,
 FOREIGN KEY(restaurant_id,updated_by) REFERENCES vertice_staff_members(restaurant_id,id)
);
CREATE TABLE vertice_counter_visits (
 restaurant_id TEXT NOT NULL,occupancy_id TEXT NOT NULL,actor_staff_id TEXT NOT NULL,
 idempotency_key TEXT NOT NULL CHECK(length(idempotency_key) BETWEEN 16 AND 80),created_at TEXT NOT NULL,
 PRIMARY KEY(restaurant_id,occupancy_id),UNIQUE(restaurant_id,idempotency_key),
 FOREIGN KEY(restaurant_id,occupancy_id) REFERENCES table_sessions(restaurant_id,id),
 FOREIGN KEY(restaurant_id,actor_staff_id) REFERENCES vertice_staff_members(restaurant_id,id)
);
CREATE TRIGGER vertice_counter_kind_immutable BEFORE UPDATE OF service_kind ON tables WHEN NEW.service_kind<>OLD.service_kind BEGIN SELECT RAISE(ABORT,'VERTICE_COUNTER_IMMUTABLE'); END;
CREATE TRIGGER vertice_counter_no_tag BEFORE INSERT ON nfc_tags WHEN EXISTS(SELECT 1 FROM tables t WHERE t.restaurant_id=NEW.restaurant_id AND t.id=NEW.table_id AND t.service_kind='COUNTER') BEGIN SELECT RAISE(ABORT,'VERTICE_COUNTER_NO_NFC'); END;
CREATE TRIGGER vertice_counter_no_client BEFORE INSERT ON client_sessions WHEN EXISTS(SELECT 1 FROM table_sessions s JOIN tables t ON t.restaurant_id=s.restaurant_id AND t.id=s.table_id WHERE s.restaurant_id=NEW.restaurant_id AND s.id=NEW.table_session_id AND t.service_kind='COUNTER') BEGIN SELECT RAISE(ABORT,'VERTICE_COUNTER_NO_NFC'); END;
CREATE TRIGGER vertice_counter_no_reallocate BEFORE UPDATE OF table_id ON table_sessions WHEN NEW.table_id<>OLD.table_id AND EXISTS(SELECT 1 FROM tables t WHERE t.restaurant_id=OLD.restaurant_id AND t.id IN(OLD.table_id,NEW.table_id) AND t.service_kind='COUNTER') BEGIN SELECT RAISE(ABORT,'VERTICE_FINANCIAL_RECONCILIATION'); END;
CREATE TRIGGER vertice_counter_no_item_transfer BEFORE UPDATE OF current_check_id,seat_number ON vertice_order_items
 WHEN (NEW.current_check_id<>OLD.current_check_id OR NEW.seat_number IS NOT OLD.seat_number)
 AND EXISTS(SELECT 1 FROM vertice_checks c JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id JOIN tables t ON t.restaurant_id=s.restaurant_id AND t.id=s.table_id WHERE c.restaurant_id=OLD.restaurant_id AND c.id IN(OLD.current_check_id,NEW.current_check_id) AND t.service_kind='COUNTER')
 BEGIN SELECT RAISE(ABORT,'VERTICE_FINANCIAL_RECONCILIATION'); END;
CREATE TRIGGER vertice_counter_no_seat BEFORE INSERT ON vertice_order_items
 WHEN (NEW.seat_number IS NOT NULL OR NEW.origin<>'WAITER') AND EXISTS(SELECT 1 FROM vertice_checks c JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id JOIN tables t ON t.restaurant_id=s.restaurant_id AND t.id=s.table_id WHERE c.restaurant_id=NEW.restaurant_id AND c.id=NEW.current_check_id AND t.service_kind='COUNTER')
 BEGIN SELECT RAISE(ABORT,'VERTICE_COUNTER_INVALID'); END;
CREATE TRIGGER vertice_counter_visit_immutable BEFORE UPDATE ON vertice_counter_visits BEGIN SELECT RAISE(ABORT,'VERTICE_COUNTER_IMMUTABLE'); END;
CREATE TRIGGER vertice_counter_visit_no_delete BEFORE DELETE ON vertice_counter_visits BEGIN SELECT RAISE(ABORT,'VERTICE_COUNTER_IMMUTABLE'); END;
CREATE TRIGGER vertice_counter_disable_guard BEFORE UPDATE OF enabled ON vertice_counter_config
 WHEN NEW.enabled=0 AND EXISTS(SELECT 1 FROM table_sessions s JOIN tables t ON t.restaurant_id=s.restaurant_id AND t.id=s.table_id WHERE s.restaurant_id=OLD.restaurant_id AND s.closed_at IS NULL AND t.service_kind='COUNTER')
 BEGIN SELECT RAISE(ABORT,'VERTICE_COUNTER_OPEN'); END;
CREATE TRIGGER vertice_counter_module_guard BEFORE UPDATE OF billing_enabled,orders_enabled,staff_enabled,kds_enabled ON vertice_restaurant_modules
 WHEN (NEW.billing_enabled=0 OR NEW.orders_enabled=0 OR NEW.staff_enabled=0 OR NEW.kds_enabled=0) AND EXISTS(SELECT 1 FROM table_sessions s JOIN tables t ON t.restaurant_id=s.restaurant_id AND t.id=s.table_id WHERE s.restaurant_id=OLD.restaurant_id AND s.closed_at IS NULL AND t.service_kind='COUNTER')
 BEGIN SELECT RAISE(ABORT,'VERTICE_COUNTER_OPEN'); END;
