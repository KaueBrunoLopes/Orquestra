-- 4.2-A: batimento técnico do Cron de manutenção. Não registra dados de clientes,
-- tokens, IDs de tags nem conteúdos dos eventos. Uma linha por plataforma.
CREATE TABLE platform_job_health (
 name TEXT PRIMARY KEY CHECK(name='hourly_maintenance'),
 run_id TEXT NOT NULL DEFAULT '',
 last_started_at TEXT,
 last_finished_at TEXT,
 last_succeeded_at TEXT,
 last_status TEXT NOT NULL DEFAULT 'NOT_OBSERVED'
    CHECK(last_status IN ('NOT_OBSERVED','RUNNING','OK','FAILED'))
);
INSERT INTO platform_job_health(name) VALUES('hourly_maintenance');
