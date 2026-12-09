-- Arquivamento de documentos históricos, sem descarte de razão financeiro.
-- Publicação somente após leitura e verificação do objeto privado.
CREATE TABLE vertice_pdv_archives (
 restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
 object_key TEXT NOT NULL,period TEXT NOT NULL CHECK(period GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
 manifest_json TEXT NOT NULL CHECK(json_valid(manifest_json)),
 record_count INTEGER NOT NULL CHECK(record_count BETWEEN 1 AND 12),
 plain_bytes INTEGER NOT NULL CHECK(plain_bytes BETWEEN 1 AND 2097152),
 gzip_bytes INTEGER NOT NULL CHECK(gzip_bytes BETWEEN 1 AND 2162688),
 gross_cents INTEGER NOT NULL,adjustments_cents INTEGER NOT NULL,service_fee_cents INTEGER NOT NULL,paid_cents INTEGER NOT NULL,
 verified_at TEXT NOT NULL,PRIMARY KEY(restaurant_id,object_key)
);
CREATE TABLE vertice_pdv_archive_checks (
 restaurant_id TEXT NOT NULL,check_id TEXT NOT NULL,object_key TEXT NOT NULL,
 record_index INTEGER NOT NULL CHECK(record_index BETWEEN 0 AND 11),
 check_revision INTEGER NOT NULL CHECK(check_revision>=0),closed_at TEXT NOT NULL,
 PRIMARY KEY(restaurant_id,check_id),UNIQUE(restaurant_id,object_key,record_index),
 FOREIGN KEY(restaurant_id,object_key) REFERENCES vertice_pdv_archives(restaurant_id,object_key),
 FOREIGN KEY(restaurant_id,check_id) REFERENCES vertice_checks(restaurant_id,id)
);
CREATE TABLE vertice_pdv_archive_retry (
 restaurant_id TEXT NOT NULL,check_id TEXT NOT NULL,retry_after TEXT NOT NULL,
 reason TEXT NOT NULL CHECK(reason IN ('DOCUMENT_TOO_LARGE','ARCHIVE_LIMIT','SOURCE_CHANGED')),
 PRIMARY KEY(restaurant_id,check_id),
 FOREIGN KEY(restaurant_id,check_id) REFERENCES vertice_checks(restaurant_id,id)
);
CREATE INDEX vertice_pdv_archive_closed_scan ON vertice_checks(closed_at,restaurant_id,id) WHERE closed_at IS NOT NULL;
CREATE TRIGGER vertice_pdv_archive_immutable BEFORE UPDATE ON vertice_pdv_archives BEGIN SELECT RAISE(ABORT,'VERTICE_ARCHIVE_IMMUTABLE'); END;
CREATE TRIGGER vertice_pdv_archive_no_delete BEFORE DELETE ON vertice_pdv_archives BEGIN SELECT RAISE(ABORT,'VERTICE_ARCHIVE_IMMUTABLE'); END;
CREATE TRIGGER vertice_pdv_archive_check_immutable BEFORE UPDATE ON vertice_pdv_archive_checks BEGIN SELECT RAISE(ABORT,'VERTICE_ARCHIVE_IMMUTABLE'); END;
CREATE TRIGGER vertice_pdv_archive_check_no_delete BEFORE DELETE ON vertice_pdv_archive_checks BEGIN SELECT RAISE(ABORT,'VERTICE_ARCHIVE_IMMUTABLE'); END;
