-- PDV-02: turnos opcionais, sem alterar saldo de comandas ou os registros legados.
-- Não ativar restaurantes automaticamente. Vínculo de recebimento sem duplicar valor.
CREATE TABLE vertice_cash_shift_settings (
 restaurant_id TEXT PRIMARY KEY REFERENCES restaurants(id),
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN(0,1)),
 revision INTEGER NOT NULL CHECK(revision>=1),
 updated_at TEXT NOT NULL,
 updated_by TEXT NOT NULL,
 mutation_key TEXT NOT NULL,
 FOREIGN KEY(restaurant_id,updated_by) REFERENCES vertice_staff_members(restaurant_id,id)
);
CREATE TABLE vertice_cash_shifts (
 id TEXT PRIMARY KEY CHECK(id GLOB 'vsh_*'),
 restaurant_id TEXT NOT NULL,
 operator_staff_id TEXT NOT NULL,
 register_label TEXT NOT NULL CHECK(length(register_label) BETWEEN 1 AND 24),
 register_key TEXT NOT NULL CHECK(length(register_key) BETWEEN 1 AND 48),
 opened_at TEXT NOT NULL,
 opening_cents INTEGER NOT NULL CHECK(typeof(opening_cents)='integer' AND opening_cents BETWEEN 0 AND 999999999999),
 open_key TEXT NOT NULL CHECK(length(open_key) BETWEEN 16 AND 80),
 open_fingerprint TEXT NOT NULL CHECK(length(open_fingerprint)=64),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>=1),
 closed_at TEXT,
 counted_cents INTEGER CHECK(counted_cents IS NULL OR (typeof(counted_cents)='integer' AND counted_cents BETWEEN 0 AND 999999999999)),
 expected_cash_cents INTEGER,
 close_reason TEXT CHECK(close_reason IS NULL OR length(close_reason)<=160),
 close_key TEXT CHECK(close_key IS NULL OR length(close_key) BETWEEN 16 AND 80),
 close_fingerprint TEXT CHECK(close_fingerprint IS NULL OR length(close_fingerprint)=64),
 UNIQUE(restaurant_id,id),UNIQUE(restaurant_id,open_key),UNIQUE(restaurant_id,close_key),
 FOREIGN KEY(restaurant_id,operator_staff_id) REFERENCES vertice_staff_members(restaurant_id,id),
 CHECK((closed_at IS NULL AND counted_cents IS NULL AND expected_cash_cents IS NULL AND close_reason IS NULL AND close_key IS NULL AND close_fingerprint IS NULL)
 OR (closed_at IS NOT NULL AND closed_at>=opened_at AND counted_cents IS NOT NULL AND expected_cash_cents IS NOT NULL AND close_reason IS NOT NULL AND close_key IS NOT NULL AND close_fingerprint IS NOT NULL
 AND (counted_cents=expected_cash_cents OR length(trim(close_reason))>=2)))
);
CREATE UNIQUE INDEX vertice_cash_one_operator ON vertice_cash_shifts(restaurant_id,operator_staff_id) WHERE closed_at IS NULL;
CREATE UNIQUE INDEX vertice_cash_one_register ON vertice_cash_shifts(restaurant_id,register_key) WHERE closed_at IS NULL;
CREATE INDEX vertice_cash_shift_history ON vertice_cash_shifts(restaurant_id,operator_staff_id,closed_at DESC);
CREATE TABLE vertice_cash_movements (
 id TEXT PRIMARY KEY CHECK(id GLOB 'vcmv_*'),
 restaurant_id TEXT NOT NULL,
 shift_id TEXT NOT NULL,
 actor_staff_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN('SUPPLY','WITHDRAWAL')),
 amount_cents INTEGER NOT NULL CHECK(typeof(amount_cents)='integer' AND amount_cents BETWEEN 1 AND 999999999999),
 reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 2 AND 160),
 occurred_at TEXT NOT NULL,
 idempotency_key TEXT NOT NULL CHECK(length(idempotency_key) BETWEEN 16 AND 80),
 fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
 UNIQUE(restaurant_id,id),UNIQUE(restaurant_id,idempotency_key),
 FOREIGN KEY(restaurant_id,shift_id) REFERENCES vertice_cash_shifts(restaurant_id,id),
 FOREIGN KEY(restaurant_id,actor_staff_id) REFERENCES vertice_staff_members(restaurant_id,id)
);
CREATE INDEX vertice_cash_movements_shift ON vertice_cash_movements(restaurant_id,shift_id,occurred_at,id);
CREATE TABLE vertice_cash_receipts (
 restaurant_id TEXT NOT NULL,
 entry_id TEXT NOT NULL,
 shift_id TEXT NOT NULL,
 PRIMARY KEY(restaurant_id,entry_id),
 FOREIGN KEY(restaurant_id,entry_id) REFERENCES vertice_financial_entries(restaurant_id,id),
 FOREIGN KEY(restaurant_id,shift_id) REFERENCES vertice_cash_shifts(restaurant_id,id)
);
CREATE INDEX vertice_cash_receipts_shift ON vertice_cash_receipts(restaurant_id,shift_id);
CREATE INDEX vertice_cash_closed_period ON vertice_financial_closures(restaurant_id,closed_at DESC,check_id DESC);
CREATE INDEX vertice_cash_entry_period ON vertice_financial_entries(restaurant_id,occurred_at,kind);
CREATE VIEW vertice_cash_receipt_effects AS
 SELECT l.restaurant_id,l.shift_id,l.entry_id,e.kind,COALESCE(e.payment_method,p.payment_method,'OTHER') AS method,
 CASE WHEN e.kind='PAYMENT' THEN e.amount_cents ELSE -e.amount_cents END AS net_cents
 FROM vertice_cash_receipts l JOIN vertice_financial_entries e ON e.restaurant_id=l.restaurant_id AND e.id=l.entry_id
 LEFT JOIN vertice_financial_entries p ON p.restaurant_id=e.restaurant_id AND p.id=e.related_entry_id;
CREATE VIEW vertice_cash_shift_totals AS
 SELECT s.*,
 COALESCE((SELECT SUM(net_cents) FROM vertice_cash_receipt_effects e WHERE e.restaurant_id=s.restaurant_id AND e.shift_id=s.id AND e.method='CASH'),0) AS cash_received_cents,
 COALESCE((SELECT SUM(amount_cents) FROM vertice_cash_movements m WHERE m.restaurant_id=s.restaurant_id AND m.shift_id=s.id AND m.kind='SUPPLY'),0) AS supply_cents,
 COALESCE((SELECT SUM(amount_cents) FROM vertice_cash_movements m WHERE m.restaurant_id=s.restaurant_id AND m.shift_id=s.id AND m.kind='WITHDRAWAL'),0) AS withdrawal_cents
 FROM vertice_cash_shifts s;
CREATE TRIGGER vertice_cash_shift_identity BEFORE UPDATE OF id,restaurant_id,operator_staff_id,register_label,register_key,opened_at,opening_cents,open_key,open_fingerprint ON vertice_cash_shifts
 BEGIN SELECT RAISE(ABORT,'VERTICE_CASH_IMMUTABLE'); END;
CREATE TRIGGER vertice_cash_closed_immutable BEFORE UPDATE ON vertice_cash_shifts WHEN OLD.closed_at IS NOT NULL
 BEGIN SELECT RAISE(ABORT,'VERTICE_CASH_IMMUTABLE'); END;
CREATE TRIGGER vertice_cash_shift_no_delete BEFORE DELETE ON vertice_cash_shifts BEGIN SELECT RAISE(ABORT,'VERTICE_CASH_IMMUTABLE'); END;
CREATE TRIGGER vertice_cash_movement_immutable BEFORE UPDATE ON vertice_cash_movements BEGIN SELECT RAISE(ABORT,'VERTICE_CASH_IMMUTABLE'); END;
CREATE TRIGGER vertice_cash_movement_no_delete BEFORE DELETE ON vertice_cash_movements BEGIN SELECT RAISE(ABORT,'VERTICE_CASH_IMMUTABLE'); END;
CREATE TRIGGER vertice_cash_receipt_immutable BEFORE UPDATE ON vertice_cash_receipts BEGIN SELECT RAISE(ABORT,'VERTICE_CASH_IMMUTABLE'); END;
CREATE TRIGGER vertice_cash_receipt_no_delete BEFORE DELETE ON vertice_cash_receipts BEGIN SELECT RAISE(ABORT,'VERTICE_CASH_IMMUTABLE'); END;
CREATE TRIGGER vertice_cash_movement_open_guard BEFORE INSERT ON vertice_cash_movements
 WHEN NOT EXISTS(SELECT 1 FROM vertice_cash_shifts s WHERE s.restaurant_id=NEW.restaurant_id AND s.id=NEW.shift_id AND s.operator_staff_id=NEW.actor_staff_id AND s.closed_at IS NULL)
 BEGIN SELECT RAISE(ABORT,'VERTICE_CASH_SHIFT_REQUIRED'); END;
CREATE TRIGGER vertice_cash_movement_revision AFTER INSERT ON vertice_cash_movements
 BEGIN UPDATE vertice_cash_shifts SET revision=revision+1 WHERE restaurant_id=NEW.restaurant_id AND id=NEW.shift_id; END;
CREATE TRIGGER vertice_cash_shift_required BEFORE INSERT ON vertice_financial_entries
 WHEN NEW.kind IN('PAYMENT','PAYMENT_REVERSAL')
 AND EXISTS(SELECT 1 FROM vertice_cash_shift_settings x WHERE x.restaurant_id=NEW.restaurant_id AND x.enabled=1)
 AND NOT EXISTS(SELECT 1 FROM vertice_cash_shifts s WHERE s.restaurant_id=NEW.restaurant_id AND s.operator_staff_id=NEW.actor_staff_id AND s.closed_at IS NULL)
 BEGIN SELECT RAISE(ABORT,'VERTICE_CASH_SHIFT_REQUIRED'); END;
CREATE TRIGGER vertice_cash_shift_link_payment AFTER INSERT ON vertice_financial_entries
 WHEN NEW.kind IN('PAYMENT','PAYMENT_REVERSAL') AND EXISTS(SELECT 1 FROM vertice_cash_shift_settings x WHERE x.restaurant_id=NEW.restaurant_id AND x.enabled=1)
 BEGIN
 INSERT INTO vertice_cash_receipts(restaurant_id,entry_id,shift_id)
 SELECT NEW.restaurant_id,NEW.id,s.id FROM vertice_cash_shifts s WHERE s.restaurant_id=NEW.restaurant_id AND s.operator_staff_id=NEW.actor_staff_id AND s.closed_at IS NULL;
 UPDATE vertice_cash_shifts SET revision=revision+1 WHERE restaurant_id=NEW.restaurant_id AND operator_staff_id=NEW.actor_staff_id AND closed_at IS NULL;
 END;
CREATE TRIGGER vertice_cash_disable_guard BEFORE UPDATE OF enabled ON vertice_cash_shift_settings
 WHEN NEW.enabled=0 AND EXISTS(SELECT 1 FROM vertice_cash_shifts s WHERE s.restaurant_id=OLD.restaurant_id AND s.closed_at IS NULL)
 BEGIN SELECT RAISE(ABORT,'VERTICE_CASH_SHIFT_OPEN'); END;
CREATE TRIGGER vertice_cash_module_guard BEFORE UPDATE OF orders_enabled,staff_enabled ON vertice_restaurant_modules
 WHEN (NEW.orders_enabled=0 OR NEW.staff_enabled=0) AND EXISTS(SELECT 1 FROM vertice_cash_shifts s WHERE s.restaurant_id=OLD.restaurant_id AND s.closed_at IS NULL)
 BEGIN SELECT RAISE(ABORT,'VERTICE_CASH_SHIFT_OPEN'); END;
