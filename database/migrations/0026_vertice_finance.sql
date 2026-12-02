-- P6: razão financeiro append-only; débitos de consumo seguem alocação atual do item,
-- com origem, valor, quantidade e trilha de transferência imutáveis.
CREATE TABLE vertice_financial_entries (
 id TEXT PRIMARY KEY CHECK(id GLOB 'vfe_*'),
 restaurant_id TEXT NOT NULL,
 check_id TEXT NOT NULL,
 item_id TEXT,
 actor_staff_id TEXT,
 kind TEXT NOT NULL CHECK(kind IN ('ITEM_DEBIT','ITEM_DISCOUNT','CANCEL_ADJUSTMENT','PAYMENT','PAYMENT_REVERSAL','WRITE_OFF')),
 amount_cents INTEGER NOT NULL CHECK(typeof(amount_cents)='integer' AND amount_cents>=0 AND amount_cents<=9000000000000),
 seat_number INTEGER CHECK(seat_number BETWEEN 1 AND 60),
 payment_method TEXT,
 related_entry_id TEXT,
 reason TEXT NOT NULL CHECK(length(reason)<=160),
 idempotency_key TEXT,
 fingerprint TEXT,
 result_revision INTEGER NOT NULL CHECK(result_revision>=0),
 occurred_at TEXT NOT NULL,
 UNIQUE(restaurant_id,id),UNIQUE(restaurant_id,idempotency_key),
 FOREIGN KEY(restaurant_id,check_id) REFERENCES vertice_checks(restaurant_id,id),
 FOREIGN KEY(restaurant_id,item_id) REFERENCES vertice_order_items(restaurant_id,id),
 FOREIGN KEY(restaurant_id,actor_staff_id) REFERENCES vertice_staff_members(restaurant_id,id),
 FOREIGN KEY(restaurant_id,related_entry_id) REFERENCES vertice_financial_entries(restaurant_id,id),
 CHECK((kind IN ('ITEM_DEBIT','ITEM_DISCOUNT','CANCEL_ADJUSTMENT'))=(item_id IS NOT NULL)),
 CHECK((kind='ITEM_DEBIT')=(actor_staff_id IS NULL)),
 CHECK((kind='ITEM_DEBIT')=(idempotency_key IS NULL)),
 CHECK((kind='ITEM_DEBIT')=(fingerprint IS NULL)),
 CHECK(kind='ITEM_DEBIT' OR (amount_cents>0 AND length(idempotency_key) BETWEEN 16 AND 80 AND length(fingerprint)=64)),
 CHECK((kind='PAYMENT')=(payment_method IS NOT NULL)),
 CHECK((kind='PAYMENT_REVERSAL')=(related_entry_id IS NOT NULL)),
 CHECK(item_id IS NULL OR seat_number IS NULL),
 CHECK(kind<>'WRITE_OFF' OR seat_number IS NULL)
);
CREATE UNIQUE INDEX vertice_debit_once ON vertice_financial_entries(restaurant_id,item_id) WHERE kind='ITEM_DEBIT';
CREATE INDEX vertice_financial_check ON vertice_financial_entries(restaurant_id,check_id,occurred_at);
CREATE INDEX vertice_financial_item ON vertice_financial_entries(restaurant_id,item_id);
CREATE INDEX vertice_financial_related ON vertice_financial_entries(restaurant_id,related_entry_id);
CREATE TRIGGER vertice_financial_immutable BEFORE UPDATE ON vertice_financial_entries BEGIN SELECT RAISE(ABORT,'VERTICE_FINANCIAL_IMMUTABLE'); END;
CREATE TRIGGER vertice_financial_no_delete BEFORE DELETE ON vertice_financial_entries BEGIN SELECT RAISE(ABORT,'VERTICE_FINANCIAL_IMMUTABLE'); END;
INSERT INTO vertice_financial_entries(id,restaurant_id,check_id,item_id,kind,amount_cents,reason,result_revision,occurred_at)
 SELECT 'vfe_'||lower(hex(randomblob(16))),restaurant_id,current_check_id,id,'ITEM_DEBIT',unit_price_cents*quantity,'Consumo registrado',0,created_at FROM vertice_order_items;
CREATE TRIGGER vertice_debit_item AFTER INSERT ON vertice_order_items BEGIN
 INSERT INTO vertice_financial_entries(id,restaurant_id,check_id,item_id,kind,amount_cents,reason,result_revision,occurred_at)
 VALUES('vfe_'||lower(hex(randomblob(16))),NEW.restaurant_id,NEW.current_check_id,NEW.id,'ITEM_DEBIT',NEW.unit_price_cents*NEW.quantity,'Consumo registrado',0,NEW.created_at);
END;
CREATE VIEW vertice_financial_effects AS
 SELECT e.id,e.restaurant_id,COALESCE(i.current_check_id,e.check_id) AS check_id,
 CASE WHEN e.item_id IS NOT NULL THEN i.seat_number ELSE e.seat_number END AS seat_number,
 e.item_id,e.kind,e.amount_cents,
 CASE WHEN e.kind IN ('ITEM_DEBIT','PAYMENT_REVERSAL') THEN e.amount_cents ELSE -e.amount_cents END AS signed_cents,
 e.actor_staff_id,e.payment_method,e.related_entry_id,e.reason,e.occurred_at
 FROM vertice_financial_entries e LEFT JOIN vertice_order_items i ON i.restaurant_id=e.restaurant_id AND i.id=e.item_id;
CREATE TABLE vertice_financial_closures (
 id TEXT PRIMARY KEY CHECK(id GLOB 'vfc_*'),
 restaurant_id TEXT NOT NULL,check_id TEXT NOT NULL,actor_staff_id TEXT NOT NULL,
 idempotency_key TEXT NOT NULL CHECK(length(idempotency_key) BETWEEN 16 AND 80),
 fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
 result_revision INTEGER NOT NULL,
 participants INTEGER NOT NULL CHECK(participants BETWEEN 1 AND 1000),
 collective_cents INTEGER NOT NULL CHECK(collective_cents>=0),
 total_cents INTEGER NOT NULL CHECK(total_cents>=0),
 closed_at TEXT NOT NULL,
 UNIQUE(restaurant_id,id),UNIQUE(restaurant_id,check_id),UNIQUE(restaurant_id,idempotency_key),
 FOREIGN KEY(restaurant_id,check_id) REFERENCES vertice_checks(restaurant_id,id),
 FOREIGN KEY(restaurant_id,actor_staff_id) REFERENCES vertice_staff_members(restaurant_id,id)
);
CREATE TRIGGER vertice_closure_immutable BEFORE UPDATE ON vertice_financial_closures BEGIN SELECT RAISE(ABORT,'VERTICE_FINANCIAL_IMMUTABLE'); END;
CREATE TRIGGER vertice_closure_no_delete BEFORE DELETE ON vertice_financial_closures BEGIN SELECT RAISE(ABORT,'VERTICE_FINANCIAL_IMMUTABLE'); END;
CREATE TRIGGER vertice_financial_close_guard BEFORE UPDATE OF closed_at ON vertice_checks
 WHEN OLD.closed_at IS NULL AND NEW.closed_at IS NOT NULL AND (
 NOT EXISTS(SELECT 1 FROM vertice_financial_closures f WHERE f.restaurant_id=OLD.restaurant_id AND f.check_id=OLD.id AND f.closed_at=NEW.closed_at)
 OR COALESCE((SELECT SUM(signed_cents) FROM vertice_financial_effects WHERE restaurant_id=OLD.restaurant_id AND check_id=OLD.id),0)<>0
 OR EXISTS(SELECT 1 FROM vertice_order_items i WHERE i.restaurant_id=OLD.restaurant_id AND i.current_check_id=OLD.id AND i.state NOT IN ('READY','CANCELLED')))
 BEGIN SELECT RAISE(ABORT,'VERTICE_FINANCIAL_PENDING'); END;
-- Não é permitido realocar pagamento/desconto global implicitamente.
CREATE TRIGGER vertice_financial_transfer_guard BEFORE UPDATE OF current_check_id,seat_number ON vertice_order_items
 WHEN (NEW.current_check_id<>OLD.current_check_id OR NEW.seat_number IS NOT OLD.seat_number)
 AND EXISTS(SELECT 1 FROM vertice_financial_entries e WHERE e.restaurant_id=OLD.restaurant_id
 AND e.check_id IN (OLD.current_check_id,NEW.current_check_id) AND e.item_id IS NULL)
 BEGIN SELECT RAISE(ABORT,'VERTICE_FINANCIAL_RECONCILIATION'); END;
CREATE TRIGGER vertice_financial_seat_guard BEFORE UPDATE OF seat_count ON vertice_table_seat_settings
 WHEN EXISTS(SELECT 1 FROM vertice_financial_entries e JOIN vertice_checks c ON c.restaurant_id=e.restaurant_id AND c.id=e.check_id
 JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id
 WHERE s.restaurant_id=OLD.restaurant_id AND s.table_id=OLD.table_id AND s.closed_at IS NULL AND e.seat_number>NEW.seat_count)
 BEGIN SELECT RAISE(ABORT,'VERTICE_FINANCIAL_RECONCILIATION'); END;
CREATE TRIGGER vertice_financial_table_guard BEFORE UPDATE OF table_id ON table_sessions
 WHEN NEW.table_id<>OLD.table_id AND EXISTS(SELECT 1 FROM vertice_financial_entries e JOIN vertice_checks c ON c.restaurant_id=e.restaurant_id AND c.id=e.check_id
 WHERE c.restaurant_id=OLD.restaurant_id AND c.table_session_id=OLD.id AND e.seat_number>COALESCE((SELECT seat_count FROM vertice_table_seat_settings WHERE restaurant_id=NEW.restaurant_id AND table_id=NEW.table_id),4))
 BEGIN SELECT RAISE(ABORT,'VERTICE_FINANCIAL_RECONCILIATION'); END;
-- Protege também o intervalo entre a leitura do modo e o batch de conclusão BILL.
CREATE TRIGGER vertice_bill_requires_financial_close BEFORE UPDATE OF closed_at ON table_sessions
 WHEN OLD.closed_at IS NULL AND NEW.closed_at IS NOT NULL AND NEW.close_reason='BILL_COMPLETED'
 AND EXISTS(SELECT 1 FROM vertice_restaurant_modules WHERE restaurant_id=OLD.restaurant_id AND orders_enabled=1)
 AND NOT EXISTS(SELECT 1 FROM vertice_checks c JOIN vertice_financial_closures f ON f.restaurant_id=c.restaurant_id AND f.check_id=c.id
 WHERE c.restaurant_id=OLD.restaurant_id AND c.table_session_id=OLD.id AND c.closed_at=NEW.closed_at)
 BEGIN SELECT RAISE(ABORT,'VERTICE_CHECK_OPEN'); END;
