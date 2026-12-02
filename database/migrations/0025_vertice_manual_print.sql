-- P5: fila digital persistente e tentativas manuais, sem ACK físico.
CREATE TABLE vertice_print_configs (
 restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
 revision INTEGER NOT NULL CHECK(revision>0),
 profiles_json TEXT NOT NULL CHECK(json_valid(profiles_json)),
 actor_staff_id TEXT NOT NULL,
 created_at TEXT NOT NULL,
 PRIMARY KEY(restaurant_id,revision),
 FOREIGN KEY(restaurant_id,actor_staff_id) REFERENCES vertice_staff_members(restaurant_id,id)
);
CREATE TABLE vertice_print_jobs (
 id TEXT PRIMARY KEY CHECK(id GLOB 'vpj_*'),
 restaurant_id TEXT NOT NULL,
 round_id TEXT NOT NULL,
 station_key TEXT NOT NULL,
 ticket_version INTEGER NOT NULL CHECK(ticket_version>0),
 ticket_json TEXT NOT NULL CHECK(json_valid(ticket_json)),
 creation_key TEXT,
 creation_fingerprint TEXT,
 created_at TEXT NOT NULL,
 UNIQUE(restaurant_id,id), UNIQUE(restaurant_id,round_id,station_key,ticket_version), UNIQUE(restaurant_id,creation_key),
 FOREIGN KEY(restaurant_id,round_id) REFERENCES vertice_check_rounds(restaurant_id,id),
 CHECK((creation_key IS NULL)=(creation_fingerprint IS NULL))
);
CREATE TABLE vertice_print_attempts (
 id TEXT PRIMARY KEY CHECK(id GLOB 'vpa_*'),
 restaurant_id TEXT NOT NULL,
 job_id TEXT NOT NULL,
 actor_staff_id TEXT NOT NULL,
 device_id TEXT NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('PRINT','REPRINT')),
 printer_slot TEXT NOT NULL CHECK(printer_slot IN ('BROWSER','PREFERRED','BACKUP')),
 printer_label TEXT,
 idempotency_key TEXT NOT NULL CHECK(length(idempotency_key) BETWEEN 16 AND 80),
 fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
 requested_at TEXT NOT NULL,
 UNIQUE(restaurant_id,id),UNIQUE(restaurant_id,idempotency_key),
 FOREIGN KEY(restaurant_id,job_id) REFERENCES vertice_print_jobs(restaurant_id,id),
 FOREIGN KEY(restaurant_id,actor_staff_id) REFERENCES vertice_staff_members(restaurant_id,id),
 FOREIGN KEY(restaurant_id,device_id) REFERENCES vertice_staff_devices(restaurant_id,id),
 CHECK((printer_slot='BROWSER')=(printer_label IS NULL))
);
CREATE TABLE vertice_print_attempt_events (
 restaurant_id TEXT NOT NULL,
 attempt_id TEXT NOT NULL,
 event_type TEXT NOT NULL CHECK(event_type IN ('PRINT_UI_OPENED','PRINT_MANUAL_CONFIRMED','PRINT_FAILED','PRINT_UNKNOWN')),
 actor_staff_id TEXT NOT NULL,
 reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=160),
 occurred_at TEXT NOT NULL,
 PRIMARY KEY(restaurant_id,attempt_id,event_type),
 FOREIGN KEY(restaurant_id,attempt_id) REFERENCES vertice_print_attempts(restaurant_id,id),
 FOREIGN KEY(restaurant_id,actor_staff_id) REFERENCES vertice_staff_members(restaurant_id,id)
);
CREATE UNIQUE INDEX vertice_print_one_result ON vertice_print_attempt_events(restaurant_id,attempt_id) WHERE event_type IN ('PRINT_MANUAL_CONFIRMED','PRINT_FAILED','PRINT_UNKNOWN');
CREATE INDEX vertice_print_jobs_round ON vertice_print_jobs(restaurant_id,round_id,station_key,ticket_version);
CREATE INDEX vertice_print_attempts_job ON vertice_print_attempts(restaurant_id,job_id,requested_at);
CREATE TRIGGER vertice_print_configs_immutable BEFORE UPDATE ON vertice_print_configs BEGIN SELECT RAISE(ABORT,'VERTICE_PRINT_IMMUTABLE'); END;
CREATE TRIGGER vertice_print_configs_no_delete BEFORE DELETE ON vertice_print_configs BEGIN SELECT RAISE(ABORT,'VERTICE_PRINT_IMMUTABLE'); END;
CREATE TRIGGER vertice_print_jobs_immutable BEFORE UPDATE ON vertice_print_jobs BEGIN SELECT RAISE(ABORT,'VERTICE_PRINT_IMMUTABLE'); END;
CREATE TRIGGER vertice_print_jobs_no_delete BEFORE DELETE ON vertice_print_jobs BEGIN SELECT RAISE(ABORT,'VERTICE_PRINT_IMMUTABLE'); END;
CREATE TRIGGER vertice_print_attempts_immutable BEFORE UPDATE ON vertice_print_attempts BEGIN SELECT RAISE(ABORT,'VERTICE_PRINT_IMMUTABLE'); END;
CREATE TRIGGER vertice_print_attempts_no_delete BEFORE DELETE ON vertice_print_attempts BEGIN SELECT RAISE(ABORT,'VERTICE_PRINT_IMMUTABLE'); END;
CREATE TRIGGER vertice_print_attempt_events_immutable BEFORE UPDATE ON vertice_print_attempt_events BEGIN SELECT RAISE(ABORT,'VERTICE_PRINT_IMMUTABLE'); END;
CREATE TRIGGER vertice_print_attempt_events_no_delete BEFORE DELETE ON vertice_print_attempt_events BEGIN SELECT RAISE(ABORT,'VERTICE_PRINT_IMMUTABLE'); END;
