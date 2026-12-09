-- Projeções descartáveis; o razão original e seus gatilhos permanecem intactos.
CREATE TABLE vertice_pdv_summary_generation (
 restaurant_id TEXT PRIMARY KEY REFERENCES restaurants(id),generation INTEGER NOT NULL CHECK(generation>=0)
);
CREATE TABLE vertice_pdv_summary_queue (
 restaurant_id TEXT NOT NULL REFERENCES restaurants(id),utc_day TEXT NOT NULL CHECK(length(utc_day)=10),
 PRIMARY KEY(restaurant_id,utc_day)
);
CREATE INDEX vertice_pdv_summary_queue_day ON vertice_pdv_summary_queue(utc_day,restaurant_id);
CREATE TABLE vertice_pdv_daily_summary (
 restaurant_id TEXT NOT NULL REFERENCES restaurants(id),local_day TEXT NOT NULL,timezone TEXT NOT NULL,
 start_at TEXT NOT NULL,end_at TEXT NOT NULL,summary_json TEXT NOT NULL CHECK(json_valid(summary_json)),
 version INTEGER NOT NULL CHECK(version=1),valid INTEGER NOT NULL DEFAULT 1 CHECK(valid IN(0,1)),verified_at TEXT NOT NULL,
 PRIMARY KEY(restaurant_id,local_day),CHECK(start_at<end_at)
);
CREATE INDEX vertice_pdv_summary_bounds ON vertice_pdv_daily_summary(restaurant_id,start_at,end_at);
-- Histórico já existente: somente datas com atividade. Nenhum payload de venda copiado.
INSERT OR IGNORE INTO vertice_pdv_summary_queue(restaurant_id,utc_day)
 SELECT restaurant_id,substr(closed_at,1,10) FROM vertice_financial_closures GROUP BY restaurant_id,substr(closed_at,1,10);
INSERT OR IGNORE INTO vertice_pdv_summary_queue(restaurant_id,utc_day)
 SELECT restaurant_id,substr(occurred_at,1,10) FROM vertice_financial_entries WHERE kind IN('PAYMENT','PAYMENT_REVERSAL') GROUP BY restaurant_id,substr(occurred_at,1,10);
CREATE TRIGGER vertice_pdv_summary_closed AFTER INSERT ON vertice_financial_closures BEGIN
 INSERT INTO vertice_pdv_summary_generation(restaurant_id,generation) VALUES(NEW.restaurant_id,1) ON CONFLICT(restaurant_id) DO UPDATE SET generation=generation+1;
 INSERT OR IGNORE INTO vertice_pdv_summary_queue(restaurant_id,utc_day) VALUES(NEW.restaurant_id,substr(NEW.closed_at,1,10));
 UPDATE vertice_pdv_daily_summary SET valid=0 WHERE restaurant_id=NEW.restaurant_id AND start_at<=NEW.closed_at AND end_at>NEW.closed_at;
END;
CREATE TRIGGER vertice_pdv_summary_paid AFTER INSERT ON vertice_financial_entries WHEN NEW.kind IN('PAYMENT','PAYMENT_REVERSAL') BEGIN
 INSERT INTO vertice_pdv_summary_generation(restaurant_id,generation) VALUES(NEW.restaurant_id,1) ON CONFLICT(restaurant_id) DO UPDATE SET generation=generation+1;
 INSERT OR IGNORE INTO vertice_pdv_summary_queue(restaurant_id,utc_day) VALUES(NEW.restaurant_id,substr(NEW.occurred_at,1,10));
 UPDATE vertice_pdv_daily_summary SET valid=0 WHERE restaurant_id=NEW.restaurant_id AND start_at<=NEW.occurred_at AND end_at>NEW.occurred_at;
END;
-- Após fechar um turno, seus recebimentos não podem ser anexados retroativamente.
CREATE TRIGGER vertice_cash_receipt_open_guard BEFORE INSERT ON vertice_cash_receipts
 WHEN NOT EXISTS(SELECT 1 FROM vertice_cash_shifts s WHERE s.restaurant_id=NEW.restaurant_id AND s.id=NEW.shift_id AND s.closed_at IS NULL)
 BEGIN SELECT RAISE(ABORT,'VERTICE_CASH_IMMUTABLE'); END;
CREATE TABLE vertice_pdv_shift_archives (
 restaurant_id TEXT NOT NULL,shift_id TEXT NOT NULL,object_key TEXT NOT NULL,manifest_json TEXT NOT NULL CHECK(json_valid(manifest_json)),
 shift_revision INTEGER NOT NULL,closed_at TEXT NOT NULL,record_count INTEGER NOT NULL CHECK(record_count BETWEEN 1 AND 500),
 plain_bytes INTEGER NOT NULL CHECK(plain_bytes BETWEEN 1 AND 2097152),gzip_bytes INTEGER NOT NULL CHECK(gzip_bytes BETWEEN 1 AND 2162688),
 verified_at TEXT NOT NULL,PRIMARY KEY(restaurant_id,shift_id),UNIQUE(restaurant_id,object_key),
 FOREIGN KEY(restaurant_id,shift_id) REFERENCES vertice_cash_shifts(restaurant_id,id)
);
CREATE TABLE vertice_pdv_shift_archive_retry (
 restaurant_id TEXT NOT NULL,shift_id TEXT NOT NULL,retry_after TEXT NOT NULL,reason TEXT NOT NULL CHECK(reason IN('ARCHIVE_LIMIT','SOURCE_CHANGED')),
 PRIMARY KEY(restaurant_id,shift_id),FOREIGN KEY(restaurant_id,shift_id) REFERENCES vertice_cash_shifts(restaurant_id,id)
);
CREATE INDEX vertice_pdv_shift_archive_scan ON vertice_cash_shifts(closed_at,restaurant_id,id) WHERE closed_at IS NOT NULL;
CREATE TRIGGER vertice_pdv_shift_archive_immutable BEFORE UPDATE ON vertice_pdv_shift_archives BEGIN SELECT RAISE(ABORT,'VERTICE_ARCHIVE_IMMUTABLE'); END;
CREATE TRIGGER vertice_pdv_shift_archive_no_delete BEFORE DELETE ON vertice_pdv_shift_archives BEGIN SELECT RAISE(ABORT,'VERTICE_ARCHIVE_IMMUTABLE'); END;
