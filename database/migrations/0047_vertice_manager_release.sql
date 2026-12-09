-- Liberação excepcional: uma ocorrência auditada, nunca uma quitação.
-- A comanda e o razão ficam preservados; somente o atendimento físico é encerrado.
CREATE TABLE vertice_manager_releases (
 id TEXT PRIMARY KEY,
 restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
 operation_id TEXT NOT NULL,
 table_session_id TEXT NOT NULL,
 table_id TEXT NOT NULL,
 table_label TEXT NOT NULL,
 check_id TEXT,
 actor_type TEXT NOT NULL CHECK(actor_type IN ('RESTAURANT','STAFF')),
 actor_ref TEXT NOT NULL,
 manager_id TEXT,
 manager_name TEXT,
 reason TEXT NOT NULL CHECK(length(reason) BETWEEN 5 AND 200),
 released_at TEXT NOT NULL,
 balance_cents INTEGER NOT NULL,
 paid_cents INTEGER NOT NULL CHECK(paid_cents>=0),
 adjustment_stale INTEGER NOT NULL CHECK(adjustment_stale IN (0,1)),
 pending_items INTEGER NOT NULL CHECK(pending_items>=0),
 UNIQUE(restaurant_id,table_session_id),
 UNIQUE(restaurant_id,check_id),
 FOREIGN KEY(restaurant_id,check_id) REFERENCES vertice_checks(restaurant_id,id),
 CHECK((actor_type='STAFF')=(manager_id IS NOT NULL)),
 CHECK((manager_id IS NULL)=(manager_name IS NULL))
);
CREATE INDEX vertice_manager_release_history ON vertice_manager_releases(restaurant_id,released_at DESC,id DESC);
CREATE INDEX vertice_manager_release_operation ON vertice_manager_releases(restaurant_id,operation_id);
CREATE TRIGGER vertice_manager_release_immutable BEFORE UPDATE ON vertice_manager_releases BEGIN SELECT RAISE(ABORT,'VERTICE_FINANCIAL_IMMUTABLE'); END;
CREATE TRIGGER vertice_manager_release_no_delete BEFORE DELETE ON vertice_manager_releases BEGIN SELECT RAISE(ABORT,'VERTICE_FINANCIAL_IMMUTABLE'); END;
CREATE TRIGGER vertice_manager_release_guard BEFORE INSERT ON vertice_manager_releases
 WHEN NOT EXISTS(SELECT 1 FROM table_sessions s JOIN tables t ON t.restaurant_id=s.restaurant_id AND t.id=s.table_id
 LEFT JOIN vertice_checks c ON c.restaurant_id=s.restaurant_id AND c.table_session_id=s.id
 WHERE s.restaurant_id=NEW.restaurant_id AND s.id=NEW.table_session_id AND t.id=NEW.table_id AND t.service_kind='TABLE'
 AND s.closed_at IS NULL AND c.closed_at IS NULL AND c.id IS NEW.check_id AND s.opened_at<=NEW.released_at)
 BEGIN SELECT RAISE(ABORT,'TABLE_STATE_CONFLICT'); END;
-- A exceção exige prova específica e atômica para a mesma comanda/ocupação.
DROP TRIGGER vertice_financial_close_guard;
CREATE TRIGGER vertice_financial_close_guard BEFORE UPDATE OF closed_at ON vertice_checks
 WHEN OLD.closed_at IS NULL AND NEW.closed_at IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM vertice_manager_releases r WHERE r.restaurant_id=OLD.restaurant_id AND r.check_id=OLD.id AND r.table_session_id=OLD.table_session_id AND r.released_at=NEW.closed_at)
 AND (
 NOT EXISTS(SELECT 1 FROM vertice_financial_closures f WHERE f.restaurant_id=OLD.restaurant_id AND f.check_id=OLD.id AND f.closed_at=NEW.closed_at)
 OR COALESCE((SELECT SUM(signed_cents) FROM vertice_financial_effects WHERE restaurant_id=OLD.restaurant_id AND check_id=OLD.id),0)<>0
 OR EXISTS(SELECT 1 FROM vertice_order_items i WHERE i.restaurant_id=OLD.restaurant_id AND i.current_check_id=OLD.id AND i.state NOT IN ('READY','CANCELLED')))
 BEGIN SELECT RAISE(ABORT,'VERTICE_FINANCIAL_PENDING'); END;
DROP TRIGGER vertice_bill_adjustment_close_guard;
CREATE TRIGGER vertice_bill_adjustment_close_guard BEFORE UPDATE OF closed_at ON vertice_checks
 WHEN OLD.closed_at IS NULL AND NEW.closed_at IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM vertice_manager_releases r WHERE r.restaurant_id=OLD.restaurant_id AND r.check_id=OLD.id AND r.table_session_id=OLD.table_session_id AND r.released_at=NEW.closed_at)
 AND EXISTS(SELECT 1 FROM vertice_bill_adjustment_stale a WHERE a.restaurant_id=OLD.restaurant_id AND a.check_id=OLD.id)
 BEGIN SELECT RAISE(ABORT,'VERTICE_BILL_ADJUSTMENT_STALE'); END;
DROP TRIGGER vertice_occupancy_requires_settlement;
CREATE TRIGGER vertice_occupancy_requires_settlement BEFORE UPDATE OF closed_at ON table_sessions
 WHEN OLD.closed_at IS NULL AND NEW.closed_at IS NOT NULL
 AND EXISTS(SELECT 1 FROM vertice_restaurant_modules WHERE restaurant_id=OLD.restaurant_id AND orders_enabled=1)
 AND NOT (NEW.close_reason='TABLE_MANAGER_RELEASED' AND EXISTS(SELECT 1 FROM vertice_manager_releases r WHERE r.restaurant_id=OLD.restaurant_id AND r.table_session_id=OLD.id AND r.released_at=NEW.closed_at))
 AND NOT EXISTS(SELECT 1 FROM vertice_checks c JOIN vertice_financial_closures f
 ON f.restaurant_id=c.restaurant_id AND f.check_id=c.id WHERE c.restaurant_id=OLD.restaurant_id AND c.table_session_id=OLD.id
 AND c.closed_at=NEW.closed_at AND f.closed_at=NEW.closed_at)
 BEGIN SELECT RAISE(ABORT,'VERTICE_CHECK_OPEN'); END;
CREATE TRIGGER vertice_manager_release_apply AFTER INSERT ON vertice_manager_releases BEGIN
 UPDATE vertice_checks SET closed_at=NEW.released_at,revision=revision+1
 WHERE restaurant_id=NEW.restaurant_id AND id=NEW.check_id AND closed_at IS NULL;
 UPDATE table_sessions SET closed_at=NEW.released_at,close_reason='TABLE_MANAGER_RELEASED'
 WHERE restaurant_id=NEW.restaurant_id AND id=NEW.table_session_id AND closed_at IS NULL;
 UPDATE service_requests SET status='CLOSED',closed_at=NEW.released_at,close_reason='TABLE_MANAGER_RELEASED'
 WHERE restaurant_id=NEW.restaurant_id AND table_session_id=NEW.table_session_id AND status='PENDING';
 INSERT INTO request_events(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref)
 SELECT 'rev_'||lower(hex(randomblob(16))),restaurant_id,id,'CLOSED',NEW.released_at,'SYSTEM',NEW.actor_ref
 FROM service_requests WHERE restaurant_id=NEW.restaurant_id AND table_session_id=NEW.table_session_id AND status='CLOSED' AND closed_at=NEW.released_at AND close_reason='TABLE_MANAGER_RELEASED';
 UPDATE quick_requests SET status='CLOSED',closed_at=NEW.released_at,close_reason='TABLE_MANAGER_RELEASED'
 WHERE restaurant_id=NEW.restaurant_id AND table_session_id=NEW.table_session_id AND status='PENDING';
 INSERT INTO quick_request_events(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref)
 SELECT 'qev_'||lower(hex(randomblob(16))),restaurant_id,id,'CLOSED',NEW.released_at,'SYSTEM',NEW.actor_ref
 FROM quick_requests WHERE restaurant_id=NEW.restaurant_id AND table_session_id=NEW.table_session_id AND status='CLOSED' AND closed_at=NEW.released_at AND close_reason='TABLE_MANAGER_RELEASED';
 UPDATE client_sessions SET revoked_at=NEW.released_at WHERE restaurant_id=NEW.restaurant_id AND table_session_id=NEW.table_session_id AND revoked_at IS NULL;
 INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at,metadata)
 VALUES('aud_'||lower(hex(randomblob(16))),NEW.restaurant_id,NEW.actor_type,NEW.actor_ref,'TABLE_MANAGER_RELEASED','TABLE',NEW.table_id,NEW.released_at,json_object('releaseId',NEW.id,'checkId',NEW.check_id,'reason',NEW.reason,'managerId',NEW.manager_id,'balanceCents',NEW.balance_cents,'paidCents',NEW.paid_cents,'pendingItems',NEW.pending_items,'adjustmentStale',NEW.adjustment_stale));
END;
