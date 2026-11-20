"""CR-03: ensaio LOCAL de exportacao/restauracao e controles de recuperacao.

Usa exclusivamente SQLite temporario com migracoes reais e SQL de expurgo
extraido do Worker. NAO acessa D1 remoto, Cloudflare ou dados de clientes.
Aprovacao local NAO equivale a backup/restore real do Cloudflare D1.
"""
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
import re
import sqlite3

ROOT = Path(__file__).resolve().parents[3]
WORKER = (ROOT / "services/api/src/index.ts").read_text(encoding="utf-8")
MIGRATIONS = ROOT / "database/migrations"

def worker_sql(pattern: str, name: str) -> str:
    match = re.search(pattern, WORKER, re.S)
    assert match, f"SQL do Worker nao encontrado: {name}"
    return match.group(1)

CANDIDATES = worker_sql(
    r"const candidates=await all\(db,`([^`]+)`,restaurant.id,cutoff\)",
    "lista de candidatos ao expurgo",
)
DELETE_OLD = worker_sql(
    r"db\.prepare\(`(DELETE FROM service_requests[^`]+)`\)\.bind\(id,restaurant.id,cutoff\)",
    "expurgo por restaurante e mes",
)
DELETE_AUDIT = worker_sql(
    r"await exec\(db,'(DELETE FROM audit_logs[^']+)',auditCutoff\)",
    "retencao independente de auditoria",
)

OLD = "2026-10-10T12:00:00.000Z"
RECENT = "2026-11-10T12:00:00.000Z"
RECOVERY = "2026-11-20T12:00:00.000Z"
EXPIRES = "2026-11-21T12:00:00.000Z"
MONTH_CUTOFF = "2026-11"  # 20/11: outubro fechado ja e elegivel
AUDIT_CUTOFF = "2026-10-21T12:00:00.000Z"  # 30 dias antes da prova

def connect(path: Path) -> sqlite3.Connection:
    db = sqlite3.connect(str(path))
    db.execute("PRAGMA foreign_keys=ON")
    return db

def count(db: sqlite3.Connection, table: str) -> int:
    assert table in {
        "restaurants", "tables", "nfc_tags", "table_sessions",
        "client_sessions", "restaurant_accounts", "auth_sessions",
        "service_requests", "request_participants", "request_events",
        "audit_logs",
    }
    return db.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]

def invariant_checks(db: sqlite3.Connection) -> None:
    assert db.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
    assert not db.execute("PRAGMA foreign_key_check").fetchall()
    idx = {row[1] for row in db.execute("PRAGMA index_list(service_requests)")}
    assert "one_pending_request_per_type" in idx

with TemporaryDirectory(prefix="orquestra-cr03-local-") as temp:
    source_path = Path(temp) / "source.sqlite3"
    restore_path = Path(temp) / "restore-isolated.sqlite3"
    sql_path = Path(temp) / "snapshot-ficticio.sql"
    source = connect(source_path)
    for migration in sorted(MIGRATIONS.glob("*.sql")):
        source.executescript(migration.read_text(encoding="utf-8"))
    assert len(list(MIGRATIONS.glob("*.sql"))) >= 4

    # Dados inteiramente ficticios de dois restaurantes separados.
    for rid, suffix in (("rst_a", "a"), ("rst_b", "b")):
        source.execute(
            "INSERT INTO restaurants(id,slug,name,status,created_at) VALUES(?,?,?,'ACTIVE',?)",
            (rid, "rest-" + suffix, "Restaurante Ficticio " + suffix, OLD),
        )
        source.execute(
            "INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)",
            ("tbl_" + suffix, rid, suffix.upper() + "01", OLD),
        )
        source.execute(
            "INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)",
            ("nfc_" + suffix, rid, "tbl_" + suffix, "tag-" + suffix * 24, OLD),
        )
        source.execute(
            "INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)",
            ("occ_" + suffix, rid, "tbl_" + suffix, OLD),
        )
        source.execute(
            "INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at,revoked_at) VALUES(?,?,?,?,1,?,?)",
            ("cli_" + suffix, rid, "occ_" + suffix, "digest-cli-" + suffix,
             OLD, OLD if suffix == "b" else None),
        )
        source.execute(
            "INSERT INTO restaurant_accounts(id,restaurant_id,password_hash) VALUES(?,?,?)",
            ("acc_" + suffix, rid, "hash-ficticio"),
        )
        source.execute(
            "INSERT INTO auth_sessions(id,restaurant_id,account_id,token_digest,created_at,expires_at,last_seen_at,revoked_at) VALUES(?,?,?,?,?,?,?,?)",
            ("auth_" + suffix, rid, "acc_" + suffix, "digest-auth-" + suffix,
             OLD, EXPIRES, OLD, OLD if suffix == "b" else None),
        )

    calls = (
        ("req_old_closed_a", "rst_a", "occ_a", "BILL", "CLOSED", "2026-10", OLD),
        ("req_old_pending_a", "rst_a", "occ_a", "WAITER", "PENDING", "2026-10", OLD),
        ("req_new_closed_a", "rst_a", "occ_a", "BILL", "CLOSED", "2026-11", RECENT),
        ("req_old_attended_b", "rst_b", "occ_b", "BILL", "ATTENDED", "2026-10", OLD),
    )
    for req_id, rid, occ, typ, status, month, created in calls:
        source.execute(
            "INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",
            (req_id, rid, occ, typ, status, month, created),
        )
        source.execute(
            "INSERT INTO request_participants(restaurant_id,request_id,client_session_id,joined_at) VALUES(?,?,?,?)",
            (rid, req_id, "cli_" + rid[-1], created),
        )
        source.execute(
            "INSERT INTO request_events(id,restaurant_id,request_id,action,occurred_at,actor_type) VALUES(?,?,?,'CREATED',?,'CLIENT')",
            ("event_" + req_id, rid, req_id, created),
        )
    source.execute(
        "INSERT INTO audit_logs(id,actor_type,action,occurred_at) VALUES('audit_expired','ADMIN','TEST',?)",
        (OLD,),
    )
    source.execute(
        "INSERT INTO audit_logs(id,actor_type,action,occurred_at) VALUES('audit_recent','ADMIN','TEST',?)",
        (RECENT,),
    )
    source.commit()
    invariant_checks(source)

    tables = (
        "restaurants", "tables", "nfc_tags", "table_sessions",
        "client_sessions", "restaurant_accounts", "auth_sessions",
        "service_requests", "request_participants", "request_events", "audit_logs",
    )
    before = {table: count(source, table) for table in tables}
    original_tag_ids = [
        row[0] for row in source.execute("SELECT public_tag_id FROM nfc_tags ORDER BY id")
    ]

    # Snapshot de teste, sem banco real: exporta SQL e importa em OUTRO arquivo.
    sql_path.write_text("\n".join(source.iterdump()) + "\n", encoding="utf-8")
    snapshot_hash = sha256(sql_path.read_bytes()).hexdigest()
    restored = sqlite3.connect(str(restore_path))
    restored.executescript(sql_path.read_text(encoding="utf-8"))
    restored.execute("PRAGMA foreign_keys=ON")
    invariant_checks(restored)
    assert {table: count(restored, table) for table in tables} == before
    assert [
        row[0] for row in restored.execute("SELECT public_tag_id FROM nfc_tags ORDER BY id")
    ] == original_tag_ids

    # Apenas no DESTINO: executar as instrucoes SQL reais de expurgo do Worker.
    removed = []
    for rid in ("rst_a", "rst_b"):
        candidates = restored.execute(CANDIDATES, (rid, MONTH_CUTOFF)).fetchall()
        for request_id, retention_month, status in candidates:
            assert retention_month < MONTH_CUTOFF and status != "PENDING"
            assert restored.execute(
                DELETE_OLD, (request_id, rid, MONTH_CUTOFF)
            ).rowcount == 1
            removed.append(request_id)
    assert set(removed) == {"req_old_closed_a", "req_old_attended_b"}
    assert {
        row[0] for row in restored.execute("SELECT id FROM service_requests")
    } == {"req_old_pending_a", "req_new_closed_a"}
    assert {
        row[0] for row in restored.execute("SELECT request_id FROM request_participants")
    } == {"req_old_pending_a", "req_new_closed_a"}
    assert {
        row[0] for row in restored.execute("SELECT request_id FROM request_events")
    } == {"req_old_pending_a", "req_new_closed_a"}
    assert restored.execute(DELETE_AUDIT, (AUDIT_CUTOFF,)).rowcount == 1
    assert count(restored, "audit_logs") == 1

    # Contencao simulada APENAS na copia restaurada. NAO existe automacao
    # remota de revogacao neste PR: requer aprovacao e procedimento separado.
    restored.execute(
        "UPDATE client_sessions SET revoked_at=? WHERE revoked_at IS NULL", (RECOVERY,)
    )
    restored.execute(
        "UPDATE auth_sessions SET revoked_at=? WHERE revoked_at IS NULL", (RECOVERY,)
    )
    restored.execute("UPDATE admin_sessions SET revoked_at=? WHERE revoked_at IS NULL", (RECOVERY,))
    restored.execute("UPDATE tables SET access_epoch=access_epoch+1")
    restored.commit()
    assert restored.execute(
        "SELECT COUNT(*) FROM client_sessions WHERE revoked_at IS NULL"
    ).fetchone()[0] == 0
    assert restored.execute(
        "SELECT COUNT(*) FROM auth_sessions WHERE revoked_at IS NULL"
    ).fetchone()[0] == 0
    assert restored.execute(
        "SELECT MIN(access_epoch) FROM tables"
    ).fetchone()[0] >= 2
    invariant_checks(restored)

    # A origem nao pode ser alterada pelo procedimento de recuperacao.
    assert {table: count(source, table) for table in tables} == before
    assert source.execute(
        "SELECT COUNT(*) FROM service_requests WHERE id='req_old_closed_a'"
    ).fetchone()[0] == 1
    assert sha256(sql_path.read_bytes()).hexdigest() == snapshot_hash
    assert source_path.resolve() != restore_path.resolve()
    restored.close()
    source.close()

print("CR-03 LOCAL: PASS — exportacao SQL, importacao em copia isolada, contagens e FKs.")
print("CR-03 LOCAL: PASS — expurgo fechado/30 dias, preservacao de pendentes e vinculos; contencao de sessoes.")
print("LIMITE: nao houve exportacao, importacao, validacao de Time Travel nem restauracao real em Cloudflare D1.")
