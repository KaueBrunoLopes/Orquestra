"""Upgrade real do schema baseline 0015 com dados sintéticos anteriores à expansão.
Sem Cloudflare, secrets, rede ou alteração de ambiente. Exercita upgrade e leitura
do contrato antigo no clone, não promete rollback remoto do Worker.
"""
import sqlite3
from pathlib import Path
from free_first_restore_drill import insert_fake_restaurant, validate, AT
from rollback_compat42d import verify_baseline_queries

root = Path(__file__).resolve().parents[1]
migrations = sorted((root / "database/migrations").glob("*.sql"))
assert [int(p.name[:4]) for p in migrations] == list(range(1, len(migrations) + 1))
assert len(migrations) >= 30
source = sqlite3.connect(":memory:")
source.execute("PRAGMA foreign_keys=ON")
for p in migrations[:15]:
    source.executescript(p.read_text(encoding="utf-8"))
for suffix in ("a", "b"):
    rid = insert_fake_restaurant(source, suffix)
    source.execute("INSERT INTO restaurant_accounts(id,restaurant_id,password_hash) VALUES(?,?,?)", ("acc_"+suffix,rid,"synthetic"))
    source.execute("INSERT INTO auth_sessions(id,restaurant_id,account_id,token_digest,created_at,expires_at,last_seen_at) VALUES(?,?,?,?,?,?,?)",
                   ("auth_"+suffix,rid,"acc_"+suffix,("a" if suffix=="a" else "b")*64,AT,"2027-01-01T00:00:00.000Z",AT))
    source.execute("INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at,nfc_tag_id,tag_access_epoch) VALUES(?,?,?,?,1,?,?,1)",
                   ("guest_"+suffix,rid,"visit_"+suffix,("c" if suffix=="a" else "d")*64,AT,"nfc_"+suffix))
source.commit()
validate(source)
tables = ["restaurants","tables","nfc_tags","table_sessions","service_requests","quick_requests","restaurant_accounts","auth_sessions","client_sessions"]
# Colunas que existiam no baseline: migrações aditivas (ex.: 0036 quantity em quick_requests) podem acrescentar colunas,
# mas nenhum valor legado pode mudar.
legacy_columns = {table: [r[1] for r in source.execute("PRAGMA table_info("+table+")")] for table in tables}
def snapshot(db):
    return {table: db.execute("SELECT "+",".join(legacy_columns[table])+" FROM "+table+" ORDER BY id").fetchall() for table in tables}
before = snapshot(source)
target = sqlite3.connect(":memory:")
source.backup(target)
target.execute("PRAGMA foreign_keys=ON")
for p in migrations[15:]:
    target.executescript(p.read_text(encoding="utf-8"))
    assert target.execute("PRAGMA foreign_key_check").fetchall() == [], p.name
assert snapshot(target) == before, "legacy data changed during upgrade"
assert {r[0] for r in target.execute("SELECT quantity FROM quick_requests")} <= {1}, "pedidos antigos ficam com quantidade 1"
validate(target)
assert target.execute("SELECT COUNT(*) FROM vertice_restaurant_modules").fetchone()[0] == 0
for rid in ("rst_a","rst_b"):
    verify_baseline_queries(target,rid)
# The old application can still close an occupation while the new modules remain OFF.
target.execute("UPDATE table_sessions SET closed_at=?,close_reason='TABLE_MANUALLY_RELEASED' WHERE id='visit_a'", (AT,))
assert target.execute("SELECT closed_at FROM table_sessions WHERE id='visit_b'").fetchone()[0] is None
assert snapshot(source) == before
assert target.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
assert target.execute("PRAGMA foreign_key_check").fetchall() == []
source.close()
target.close()
print(f"PASS: upgrade 0015 -> {len(migrations):04d} preservou registros legados, sessoes, NFC, chamados, modulos OFF e isolamento.")
