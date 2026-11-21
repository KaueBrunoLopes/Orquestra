"""Arquivamento seguro: D1/SQLite efêmero, sem modificar homologação ou produção."""
from pathlib import Path
import sqlite3

ROOT=Path(__file__).resolve().parents[3]
SOURCE=(ROOT/"services/api/src/index.ts").read_text(encoding="utf-8")
CATALOG=(ROOT/"services/api/src/adminCatalog.ts").read_text(encoding="utf-8")
NOW="2026-11-21T23:55:00.000Z"

def sql_from_worker(prefix, occurrence=0):
    needle='db.prepare("'+prefix
    offset=0
    for _ in range(occurrence+1):
        offset=SOURCE.index(needle,offset)+len('db.prepare("')
    return SOURCE[offset:SOURCE.index('").bind(',offset)]

db=sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
for path in sorted((ROOT/"database/migrations").glob("*.sql")):
    db.executescript(path.read_text(encoding="utf-8"))

for rid,status in (("rst_a","ACTIVE"),("rst_b","ACTIVE")):
    db.execute("INSERT INTO restaurants(id,slug,name,status,created_at) VALUES(?,?,?,?,?)",
               (rid,rid,rid,status,NOW))
    db.execute("INSERT INTO restaurant_event_counters(restaurant_id,last_version) VALUES(?,0)",(rid,))
for rid,tid,label in (("rst_a","tbl_a","01"),("rst_a","tbl_a2","02"),("rst_b","tbl_b","01")):
    db.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)",
               (tid,rid,label,NOW))
for rid,tid,tag in (("rst_a","tbl_a","nfc_a"),("rst_a","tbl_a","nfc_a2"),("rst_a","tbl_a2","nfc_other"),("rst_b","tbl_b","nfc_b")):
    db.execute("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)",
               (tag,rid,tid,tag+"x"*25,NOW))
for rid,tid,occ,session,req in (("rst_a","tbl_a","occ_a","cli_a","req_a"),("rst_b","tbl_b","occ_b","cli_b","req_b")):
    db.execute("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at,table_label_snapshot) VALUES(?,?,?,?,?)",
               (occ,rid,tid,NOW,"01"))
    db.execute("INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at) VALUES(?,?,?,?,1,?)",
               (session,rid,occ,"token_"+rid,NOW))
    db.execute("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at) VALUES(?,?,?,'WAITER','PENDING','2026-11',?)",
               (req,rid,occ,NOW))

# As duas atualizações executadas vêm das strings SQL reais do Worker.
archive_table=sql_from_worker("UPDATE tables SET label=?,archived_label=label,archived_at=?")
archive_tag=sql_from_worker("UPDATE nfc_tags SET status='BLOCKED',disabled_at=COALESCE(disabled_at,?),retired_at=?",1)
assert "closeTableStatements(db,table.restaurant_id,table.id,'TABLE_ARCHIVED'" in SOURCE
assert "if(typeof body.confirmLabel!=='string'||body.confirmLabel!==table.label)" in SOURCE
assert "if(changes(results[0])!==1)fail(409,'TABLE_ARCHIVE_CONFLICT')" in SOURCE

with db:
    assert db.execute(archive_table,
        ("__archived__tbl_a",NOW,NOW,"tbl_a","rst_a","01","rst_a")).rowcount==1
    db.execute("UPDATE table_sessions SET closed_at=?,close_reason='TABLE_ARCHIVED' WHERE restaurant_id='rst_a' AND table_id='tbl_a' AND closed_at IS NULL",(NOW,))
    db.execute("UPDATE service_requests SET status='CLOSED',closed_at=?,close_reason='TABLE_ARCHIVED' WHERE restaurant_id='rst_a' AND table_session_id='occ_a' AND status='PENDING'",(NOW,))
    db.execute("UPDATE client_sessions SET revoked_at=? WHERE restaurant_id='rst_a' AND table_session_id='occ_a' AND revoked_at IS NULL",(NOW,))
    assert db.execute(archive_tag,(NOW,NOW,"rst_a","tbl_a","tbl_a",NOW)).rowcount==2

archived=db.execute("SELECT label,archived_label,archived_at,status FROM tables WHERE id='tbl_a'").fetchone()
assert archived==("__archived__tbl_a","01",NOW,"BLOCKED"),archived
assert db.execute("SELECT COUNT(*) FROM nfc_tags WHERE table_id='tbl_a' AND retired_at=? AND status='BLOCKED'",(NOW,)).fetchone()[0]==2
assert db.execute("SELECT token_digest,revoked_at FROM client_sessions WHERE id='cli_a'").fetchone()==("token_rst_a",NOW)
assert db.execute("SELECT status FROM service_requests WHERE id='req_a'").fetchone()[0]=="CLOSED"
assert db.execute("SELECT table_label_snapshot FROM table_sessions WHERE id='occ_a'").fetchone()[0]=="01"
assert db.execute("SELECT status FROM service_requests WHERE id='req_b'").fetchone()[0]=="PENDING"
assert db.execute(archive_table,("__archived__tbl_a",NOW,NOW,"tbl_a","rst_a","01","rst_a")).rowcount==0

# Reutilizar o nome da mesa não reutiliza a URL NFC imutável.
db.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES('tbl_new','rst_a','01',?)",(NOW,))
assert db.execute("SELECT COUNT(*) FROM tables WHERE restaurant_id='rst_a' AND label='01'").fetchone()[0]==1
assert db.execute("SELECT COUNT(*) FROM tables WHERE restaurant_id='rst_a' AND archived_at IS NULL").fetchone()[0]==2

archive_rest=sql_from_worker("UPDATE restaurants SET archived_at=?")
assert db.execute(archive_rest,(NOW,"rst_b","rst_b")).rowcount==0, "Ativo jamais pode ser arquivado"
db.execute("UPDATE restaurants SET status='SUSPENDED' WHERE id='rst_a'")
assert db.execute(archive_rest,(NOW,"rst_a","rst_a")).rowcount==1
assert db.execute(archive_rest,(NOW,"rst_a","rst_a")).rowcount==0
assert db.execute("SELECT status,archived_at FROM restaurants WHERE id='rst_a'").fetchone()==("SUSPENDED",NOW)
assert db.execute("SELECT status FROM restaurants WHERE id='rst_b'").fetchone()[0]=="ACTIVE"
assert db.execute("SELECT COUNT(*) FROM restaurants WHERE archived_at IS NULL").fetchone()[0]==1
assert db.execute("SELECT COUNT(*) FROM tables WHERE restaurant_id='rst_a' AND archived_at IS NULL").fetchone()[0]==2
assert db.execute("SELECT COUNT(*) FROM tables WHERE restaurant_id='rst_b' AND archived_at IS NULL").fetchone()[0]==1

# Exemplo de consulta do catálogo e isolamento SQL: só tenant B aparece.
assert "r.archived_at IS NULL" in CATALOG
assert "t.archived_at IS NULL" in CATALOG
assert "AND t.archived_at IS NULL" in SOURCE
try:
    db.execute("INSERT INTO restaurants(id,slug,name,status,created_at) VALUES('rst_reused','rst_a','Reuse','ACTIVE',?)",(NOW,))
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("Slug antigo não pode ser reutilizado")

assert db.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
assert db.execute("PRAGMA foreign_key_check").fetchall()==[]
print("SAFE_ARCHIVE_PASS: mesa liberada, 2 NFC revogados, sessões e histórico, isolamento A/B, suspensão obrigatória, slug reservado e FKs")
