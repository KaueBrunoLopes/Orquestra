-- PDV-01: ajustes gerais append-only, distribuídos por item/cadeira; razão anterior intacto.
CREATE TABLE vertice_bill_adjustments (
 id TEXT PRIMARY KEY CHECK(id GLOB 'vad_*'),restaurant_id TEXT NOT NULL,check_id TEXT NOT NULL,actor_staff_id TEXT NOT NULL,
 discount_type TEXT NOT NULL CHECK(discount_type IN('NONE','FIXED','PERCENT')),
 discount_value INTEGER NOT NULL CHECK(typeof(discount_value)='integer' AND discount_value BETWEEN 0 AND 9000000000000),
 fee_bp INTEGER NOT NULL CHECK(typeof(fee_bp)='integer' AND fee_bp BETWEEN 0 AND 10000),
 base_cents INTEGER NOT NULL CHECK(base_cents>=0),discount_cents INTEGER NOT NULL CHECK(discount_cents BETWEEN 0 AND base_cents),
 fee_cents INTEGER NOT NULL CHECK(fee_cents BETWEEN 0 AND base_cents-discount_cents),
 item_count INTEGER NOT NULL CHECK(item_count BETWEEN 0 AND 500),reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 2 AND 160),
 idempotency_key TEXT NOT NULL CHECK(length(idempotency_key) BETWEEN 16 AND 80),fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
 result_revision INTEGER NOT NULL CHECK(result_revision>0),occurred_at TEXT NOT NULL,
 UNIQUE(restaurant_id,id),UNIQUE(restaurant_id,check_id,result_revision),UNIQUE(restaurant_id,idempotency_key),
 FOREIGN KEY(restaurant_id,check_id) REFERENCES vertice_checks(restaurant_id,id),
 FOREIGN KEY(restaurant_id,actor_staff_id) REFERENCES vertice_staff_members(restaurant_id,id),
 CHECK((discount_type='NONE' AND discount_value=0) OR (discount_type='FIXED' AND discount_value>0) OR (discount_type='PERCENT' AND discount_value BETWEEN 1 AND 10000))
);
CREATE TABLE vertice_bill_adjustment_lines (
 restaurant_id TEXT NOT NULL,adjustment_id TEXT NOT NULL,item_id TEXT NOT NULL,seat_number INTEGER CHECK(seat_number BETWEEN 1 AND 60),
 base_cents INTEGER NOT NULL CHECK(base_cents>=0),discount_cents INTEGER NOT NULL CHECK(discount_cents BETWEEN 0 AND base_cents),
 fee_cents INTEGER NOT NULL CHECK(fee_cents BETWEEN 0 AND base_cents-discount_cents),discount_delta INTEGER NOT NULL,fee_delta INTEGER NOT NULL,
 PRIMARY KEY(restaurant_id,adjustment_id,item_id),
 FOREIGN KEY(restaurant_id,adjustment_id) REFERENCES vertice_bill_adjustments(restaurant_id,id),
 FOREIGN KEY(restaurant_id,item_id) REFERENCES vertice_order_items(restaurant_id,id)
);
CREATE INDEX vertice_bill_adjustment_item ON vertice_bill_adjustment_lines(restaurant_id,item_id);
CREATE TRIGGER vertice_bill_adjustment_immutable BEFORE UPDATE ON vertice_bill_adjustments BEGIN SELECT RAISE(ABORT,'VERTICE_FINANCIAL_IMMUTABLE'); END;
CREATE TRIGGER vertice_bill_adjustment_no_delete BEFORE DELETE ON vertice_bill_adjustments BEGIN SELECT RAISE(ABORT,'VERTICE_FINANCIAL_IMMUTABLE'); END;
CREATE TRIGGER vertice_bill_adjustment_line_immutable BEFORE UPDATE ON vertice_bill_adjustment_lines BEGIN SELECT RAISE(ABORT,'VERTICE_FINANCIAL_IMMUTABLE'); END;
CREATE TRIGGER vertice_bill_adjustment_line_no_delete BEFORE DELETE ON vertice_bill_adjustment_lines BEGIN SELECT RAISE(ABORT,'VERTICE_FINANCIAL_IMMUTABLE'); END;
CREATE VIEW vertice_bill_item_base AS
 SELECT i.restaurant_id,i.current_check_id AS check_id,i.id AS item_id,i.seat_number,i.state,
 COALESCE((SELECT SUM(CASE WHEN e.kind='ITEM_DEBIT' THEN e.amount_cents ELSE -e.amount_cents END)
 FROM vertice_financial_entries e WHERE e.restaurant_id=i.restaurant_id AND e.item_id=i.id),0) AS base_cents
 FROM vertice_order_items i;
CREATE VIEW vertice_bill_adjustment_latest AS
 SELECT a.* FROM vertice_bill_adjustments a WHERE NOT EXISTS(SELECT 1 FROM vertice_bill_adjustments newer
 WHERE newer.restaurant_id=a.restaurant_id AND newer.check_id=a.check_id AND newer.result_revision>a.result_revision);
CREATE VIEW vertice_bill_adjustment_stale AS
 SELECT a.restaurant_id,a.check_id FROM vertice_bill_adjustment_latest a WHERE (a.discount_type<>'NONE' OR a.fee_bp>0)
 AND (EXISTS(SELECT 1 FROM vertice_bill_item_base b WHERE b.restaurant_id=a.restaurant_id AND b.check_id=a.check_id
 AND (b.state='AWAITING_APPROVAL' OR NOT EXISTS(SELECT 1 FROM vertice_bill_adjustment_lines l WHERE l.restaurant_id=a.restaurant_id AND l.adjustment_id=a.id AND l.item_id=b.item_id AND l.base_cents=b.base_cents AND l.seat_number IS b.seat_number)))
 OR EXISTS(SELECT 1 FROM vertice_bill_adjustment_lines l WHERE l.restaurant_id=a.restaurant_id AND l.adjustment_id=a.id
 AND NOT EXISTS(SELECT 1 FROM vertice_bill_item_base b WHERE b.restaurant_id=a.restaurant_id AND b.check_id=a.check_id AND b.item_id=l.item_id)));
CREATE TRIGGER vertice_bill_adjustment_payment_guard BEFORE INSERT ON vertice_financial_entries
 WHEN NEW.kind='PAYMENT' AND EXISTS(SELECT 1 FROM vertice_bill_adjustment_stale a WHERE a.restaurant_id=NEW.restaurant_id AND a.check_id=NEW.check_id)
 BEGIN SELECT RAISE(ABORT,'VERTICE_BILL_ADJUSTMENT_STALE'); END;
CREATE TRIGGER vertice_bill_adjustment_close_guard BEFORE UPDATE OF closed_at ON vertice_checks
 WHEN OLD.closed_at IS NULL AND NEW.closed_at IS NOT NULL AND EXISTS(SELECT 1 FROM vertice_bill_adjustment_stale a WHERE a.restaurant_id=OLD.restaurant_id AND a.check_id=OLD.id)
 BEGIN SELECT RAISE(ABORT,'VERTICE_BILL_ADJUSTMENT_STALE'); END;
CREATE TRIGGER vertice_bill_adjustment_transfer_guard BEFORE UPDATE OF current_check_id,seat_number ON vertice_order_items
 WHEN (NEW.current_check_id<>OLD.current_check_id OR NEW.seat_number IS NOT OLD.seat_number)
 AND EXISTS(SELECT 1 FROM vertice_bill_adjustment_latest a WHERE a.restaurant_id=OLD.restaurant_id AND a.check_id IN(OLD.current_check_id,NEW.current_check_id) AND (a.discount_type<>'NONE' OR a.fee_bp>0))
 BEGIN SELECT RAISE(ABORT,'VERTICE_FINANCIAL_RECONCILIATION'); END;
CREATE TRIGGER vertice_bill_adjustment_integrity BEFORE UPDATE OF revision ON vertice_checks
 WHEN EXISTS(SELECT 1 FROM vertice_bill_adjustments a WHERE a.restaurant_id=OLD.restaurant_id AND a.check_id=OLD.id AND a.result_revision=NEW.revision
 AND ((SELECT count(*) FROM vertice_bill_adjustment_lines l WHERE l.restaurant_id=a.restaurant_id AND l.adjustment_id=a.id)<>a.item_count
 OR COALESCE((SELECT SUM(base_cents) FROM vertice_bill_adjustment_lines l WHERE l.restaurant_id=a.restaurant_id AND l.adjustment_id=a.id),0)<>a.base_cents
 OR COALESCE((SELECT SUM(discount_cents) FROM vertice_bill_adjustment_lines l WHERE l.restaurant_id=a.restaurant_id AND l.adjustment_id=a.id),0)<>a.discount_cents
 OR COALESCE((SELECT SUM(fee_cents) FROM vertice_bill_adjustment_lines l WHERE l.restaurant_id=a.restaurant_id AND l.adjustment_id=a.id),0)<>a.fee_cents))
 BEGIN SELECT RAISE(ABORT,'VERTICE_BILL_ADJUSTMENT_INVALID'); END;
DROP VIEW vertice_financial_effects;
CREATE VIEW vertice_financial_effects AS
 SELECT e.id,e.restaurant_id,COALESCE(i.current_check_id,e.check_id) AS check_id,
 CASE WHEN e.item_id IS NOT NULL THEN i.seat_number ELSE e.seat_number END AS seat_number,
 e.item_id,e.kind,e.amount_cents,CASE WHEN e.kind IN ('ITEM_DEBIT','PAYMENT_REVERSAL') THEN e.amount_cents ELSE -e.amount_cents END AS signed_cents,
 e.actor_staff_id,e.payment_method,e.related_entry_id,e.reason,e.occurred_at
 FROM vertice_financial_entries e LEFT JOIN vertice_order_items i ON i.restaurant_id=e.restaurant_id AND i.id=e.item_id
 UNION ALL
 SELECT a.id||':'||l.item_id||':d',a.restaurant_id,a.check_id,l.seat_number,l.item_id,
 CASE WHEN l.discount_delta>0 THEN 'GENERAL_DISCOUNT' ELSE 'GENERAL_DISCOUNT_REVERSAL' END,
 abs(l.discount_delta),-l.discount_delta,a.actor_staff_id,NULL,NULL,a.reason,a.occurred_at
 FROM vertice_bill_adjustments a JOIN vertice_bill_adjustment_lines l ON l.restaurant_id=a.restaurant_id AND l.adjustment_id=a.id WHERE l.discount_delta<>0
 UNION ALL
 SELECT a.id||':'||l.item_id||':f',a.restaurant_id,a.check_id,l.seat_number,l.item_id,
 CASE WHEN l.fee_delta>0 THEN 'SERVICE_FEE' ELSE 'SERVICE_FEE_REVERSAL' END,
 abs(l.fee_delta),l.fee_delta,a.actor_staff_id,NULL,NULL,a.reason,a.occurred_at
 FROM vertice_bill_adjustments a JOIN vertice_bill_adjustment_lines l ON l.restaurant_id=a.restaurant_id AND l.adjustment_id=a.id WHERE l.fee_delta<>0;
