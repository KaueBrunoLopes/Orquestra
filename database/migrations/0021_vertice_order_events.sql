-- P3/P4: trilha imutavel de mudancas operacionais. Nao altera saldos.
-- Idempotencia por tenant + comando; entrega automatica futura e evidenciada separadamente.
CREATE TABLE vertice_order_events (
 id TEXT PRIMARY KEY CHECK(id GLOB 'voe_*'),
 restaurant_id TEXT NOT NULL,
 check_id TEXT NOT NULL,
 round_id TEXT NOT NULL,
 item_id TEXT,
 actor_staff_id TEXT NOT NULL,
 event_type TEXT NOT NULL CHECK(event_type IN ('ROUND_APPROVED','ITEM_CANCELLED','ITEM_PREPARATION_STARTED','ITEM_READY','DELIVERY_AUTO_RECORDED','ITEM_TRANSFERRED')),
 from_state TEXT NOT NULL CHECK(from_state IN ('AWAITING_APPROVAL','RECEIVED','IN_PREPARATION','READY','CANCELLED')),
 to_state TEXT NOT NULL CHECK(to_state IN ('AWAITING_APPROVAL','RECEIVED','IN_PREPARATION','READY','CANCELLED')),
 reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=160),
 idempotency_key TEXT CHECK(idempotency_key IS NULL OR length(idempotency_key) BETWEEN 16 AND 80),
 fingerprint TEXT CHECK(fingerprint IS NULL OR length(fingerprint)=64),
 result_revision INTEGER NOT NULL CHECK(result_revision>0),
 occurred_at TEXT NOT NULL,
 UNIQUE(restaurant_id,id),
 UNIQUE(restaurant_id,idempotency_key),
 FOREIGN KEY(restaurant_id,check_id) REFERENCES vertice_checks(restaurant_id,id),
 FOREIGN KEY(restaurant_id,round_id) REFERENCES vertice_check_rounds(restaurant_id,id),
 FOREIGN KEY(restaurant_id,item_id) REFERENCES vertice_order_items(restaurant_id,id),
 FOREIGN KEY(restaurant_id,actor_staff_id) REFERENCES vertice_staff_members(restaurant_id,id),
 CHECK((idempotency_key IS NULL)=(fingerprint IS NULL)),
 CHECK((event_type='ROUND_APPROVED' AND item_id IS NULL) OR (event_type<>'ROUND_APPROVED' AND item_id IS NOT NULL)),
 CHECK(event_type<>'ITEM_CANCELLED' OR length(reason)>=2)
);
CREATE INDEX idx_vertice_order_events_check ON vertice_order_events(restaurant_id,check_id,occurred_at);
CREATE INDEX idx_vertice_order_events_item ON vertice_order_events(restaurant_id,item_id,occurred_at);
CREATE TRIGGER vertice_order_event_immutable BEFORE UPDATE ON vertice_order_events
 BEGIN SELECT RAISE(ABORT,'VERTICE_ORDER_EVENT_IMMUTABLE'); END;
CREATE TRIGGER vertice_order_event_no_delete BEFORE DELETE ON vertice_order_events
 BEGIN SELECT RAISE(ABORT,'VERTICE_ORDER_EVENT_IMMUTABLE'); END;
