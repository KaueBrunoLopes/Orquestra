-- P3: transferências operacionais, sem alterar snapshots ou origens dos itens.
CREATE TABLE vertice_transfer_commands (
 id TEXT PRIMARY KEY CHECK(id GLOB 'vtf_*'),
 restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
 actor_staff_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('ITEM','SEAT','TABLE')),
 source_check_id TEXT NOT NULL,
 source_occupancy_id TEXT NOT NULL,
 destination_occupancy_id TEXT NOT NULL,
 source_table_id TEXT NOT NULL,
 destination_table_id TEXT NOT NULL,
 source_seat INTEGER CHECK(source_seat BETWEEN 1 AND 60),
 destination_seat INTEGER CHECK(destination_seat BETWEEN 1 AND 60),
 item_id TEXT,
 reason TEXT NOT NULL CHECK(length(reason) BETWEEN 2 AND 160),
 idempotency_key TEXT NOT NULL CHECK(length(idempotency_key) BETWEEN 16 AND 80),
 fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
 source_revision INTEGER NOT NULL,
 destination_revision INTEGER NOT NULL,
 occurred_at TEXT NOT NULL,
 UNIQUE(restaurant_id,id), UNIQUE(restaurant_id,idempotency_key),
 FOREIGN KEY(restaurant_id,actor_staff_id) REFERENCES vertice_staff_members(restaurant_id,id),
 FOREIGN KEY(restaurant_id,source_check_id) REFERENCES vertice_checks(restaurant_id,id),
 FOREIGN KEY(restaurant_id,source_occupancy_id) REFERENCES table_sessions(restaurant_id,id),
 FOREIGN KEY(restaurant_id,destination_occupancy_id) REFERENCES table_sessions(restaurant_id,id),
 FOREIGN KEY(restaurant_id,source_table_id) REFERENCES tables(restaurant_id,id),
 FOREIGN KEY(restaurant_id,destination_table_id) REFERENCES tables(restaurant_id,id),
 FOREIGN KEY(restaurant_id,item_id) REFERENCES vertice_order_items(restaurant_id,id),
 CHECK((kind='ITEM')=(item_id IS NOT NULL)),
 CHECK((kind='SEAT')=(source_seat IS NOT NULL)),
 CHECK(kind<>'TABLE' OR (source_occupancy_id=destination_occupancy_id AND source_table_id<>destination_table_id AND destination_seat IS NULL))
);
CREATE TABLE vertice_transfer_lines (
 restaurant_id TEXT NOT NULL,
 command_id TEXT NOT NULL,
 item_id TEXT NOT NULL,
 source_check_id TEXT NOT NULL,
 destination_check_id TEXT NOT NULL,
 source_seat INTEGER,
 destination_seat INTEGER,
 PRIMARY KEY(restaurant_id,command_id,item_id),
 FOREIGN KEY(restaurant_id,command_id) REFERENCES vertice_transfer_commands(restaurant_id,id),
 FOREIGN KEY(restaurant_id,item_id) REFERENCES vertice_order_items(restaurant_id,id),
 FOREIGN KEY(restaurant_id,source_check_id) REFERENCES vertice_checks(restaurant_id,id),
 FOREIGN KEY(restaurant_id,destination_check_id) REFERENCES vertice_checks(restaurant_id,id)
);
CREATE TRIGGER vertice_transfer_immutable BEFORE UPDATE ON vertice_transfer_commands BEGIN SELECT RAISE(ABORT,'VERTICE_TRANSFER_IMMUTABLE'); END;
CREATE TRIGGER vertice_transfer_no_delete BEFORE DELETE ON vertice_transfer_commands BEGIN SELECT RAISE(ABORT,'VERTICE_TRANSFER_IMMUTABLE'); END;
CREATE TRIGGER vertice_transfer_line_immutable BEFORE UPDATE ON vertice_transfer_lines BEGIN SELECT RAISE(ABORT,'VERTICE_TRANSFER_IMMUTABLE'); END;
CREATE TRIGGER vertice_transfer_line_no_delete BEFORE DELETE ON vertice_transfer_lines BEGIN SELECT RAISE(ABORT,'VERTICE_TRANSFER_IMMUTABLE'); END;
CREATE TRIGGER vertice_allocation_seat_guard BEFORE UPDATE OF current_check_id,seat_number ON vertice_order_items
 WHEN NEW.seat_number IS NOT NULL AND NOT EXISTS(
 SELECT 1 FROM vertice_checks c JOIN table_sessions ts ON ts.restaurant_id=c.restaurant_id AND ts.id=c.table_session_id
 LEFT JOIN vertice_table_seat_settings s ON s.restaurant_id=ts.restaurant_id AND s.table_id=ts.table_id
 WHERE c.restaurant_id=NEW.restaurant_id AND c.id=NEW.current_check_id AND c.closed_at IS NULL
 AND ts.closed_at IS NULL AND NEW.seat_number<=COALESCE(s.seat_count,4))
 BEGIN SELECT RAISE(ABORT,'VERTICE_SEAT_INVALID'); END;
