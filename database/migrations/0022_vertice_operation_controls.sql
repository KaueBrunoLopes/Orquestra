-- P2/P3: auditoria de permissões e proteção de cadeiras com consumo.
CREATE TABLE vertice_permission_events (
 id TEXT PRIMARY KEY CHECK(id GLOB 'vpe_*'),
 restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
 actor_staff_id TEXT NOT NULL,
 target_role TEXT CHECK(target_role IN ('WAITER','KITCHEN','CASHIER','MANAGER')),
 target_staff_id TEXT,
 permission TEXT NOT NULL,
 previous_allowed INTEGER CHECK(previous_allowed IN (0,1)),
 next_allowed INTEGER CHECK(next_allowed IN (0,1)),
 revision INTEGER NOT NULL CHECK(revision>0),
 occurred_at TEXT NOT NULL,
 UNIQUE(restaurant_id,revision),
 FOREIGN KEY(restaurant_id,actor_staff_id) REFERENCES vertice_staff_members(restaurant_id,id),
 FOREIGN KEY(restaurant_id,target_staff_id) REFERENCES vertice_staff_members(restaurant_id,id),
 CHECK((target_role IS NULL)<>(target_staff_id IS NULL))
);
CREATE TRIGGER vertice_permission_event_immutable BEFORE UPDATE ON vertice_permission_events
 BEGIN SELECT RAISE(ABORT,'VERTICE_PERMISSION_EVENT_IMMUTABLE'); END;
CREATE TRIGGER vertice_permission_event_no_delete BEFORE DELETE ON vertice_permission_events
 BEGIN SELECT RAISE(ABORT,'VERTICE_PERMISSION_EVENT_IMMUTABLE'); END;
-- Cancelamento operacional não extingue consumo financeiro.
CREATE TRIGGER vertice_seats_guard_update BEFORE UPDATE OF seat_count ON vertice_table_seat_settings
 WHEN NEW.seat_count<OLD.seat_count AND EXISTS(
 SELECT 1 FROM vertice_order_items i JOIN vertice_checks c ON c.restaurant_id=i.restaurant_id AND c.id=i.current_check_id
 JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id
 WHERE s.restaurant_id=NEW.restaurant_id AND s.table_id=NEW.table_id AND s.closed_at IS NULL
 AND c.closed_at IS NULL AND i.seat_number>NEW.seat_count)
 BEGIN SELECT RAISE(ABORT,'VERTICE_SEAT_HAS_CONSUMPTION'); END;
CREATE TRIGGER vertice_seats_guard_insert BEFORE INSERT ON vertice_table_seat_settings
 WHEN EXISTS(SELECT 1 FROM vertice_order_items i JOIN vertice_checks c ON c.restaurant_id=i.restaurant_id AND c.id=i.current_check_id
 JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id
 WHERE s.restaurant_id=NEW.restaurant_id AND s.table_id=NEW.table_id AND s.closed_at IS NULL
 AND c.closed_at IS NULL AND i.seat_number>NEW.seat_count)
 BEGIN SELECT RAISE(ABORT,'VERTICE_SEAT_HAS_CONSUMPTION'); END;
CREATE TRIGGER vertice_seats_guard_delete BEFORE DELETE ON vertice_table_seat_settings
 WHEN OLD.seat_count>4 AND EXISTS(SELECT 1 FROM vertice_order_items i JOIN vertice_checks c ON c.restaurant_id=i.restaurant_id AND c.id=i.current_check_id
 JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id
 WHERE s.restaurant_id=OLD.restaurant_id AND s.table_id=OLD.table_id AND s.closed_at IS NULL
 AND c.closed_at IS NULL AND i.seat_number>4)
 BEGIN SELECT RAISE(ABORT,'VERTICE_SEAT_HAS_CONSUMPTION'); END;
