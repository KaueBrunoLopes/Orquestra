"""ORQUESTRA 4.2-B — ensaio OFFLINE de snapshot/restauração SQLite sintético.

Sem parâmetros, rede, wrangler, Cloudflare, credenciais, dados reais ou arquivos
persistentes. Usa TODAS as migrations e duas organizações fictícias.
Este teste NÃO demonstra restauração D1 Time Travel ou backup remoto real.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
import sqlite3
import hashlib

ROOT=Path(__file__).resolve().parents[1]
MIGRATIONS=ROOT/"database/migrations"
AT="2026-11-21T12:00:00.000Z"

def load_schema(db):
    db.execute("PRAGMA foreign_keys=ON")
    migrations=sorted(MIGRATIONS.glob("*.sql"))
    assert len(migrations)>=13, "O teste precisa abranger o schema atual inteiro"
    for migration in migrations:
        db.executescript(migration.read_text(encoding="utf-8"))
    return len(migrations)

def insert_fake_restaurant(db,suffix):
    restaurant="rst_"+suffix
    table="tbl_"+suffix
    visit="visit_"+suffix
    tag="nfc_"+suffix
    db.execute(
        "INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)",
        (restaurant,"ficticio-"+suffix,"Restaurante Fictício "+suffix,AT))
    db.execute(
        "INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)",
        (table,restaurant,"Mesa sintética",AT))
    db.execute(
        "INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)",
        (tag,restaurant,table,"tag_sintetica_"+suffix+"_abcdefghijklmnop",AT))
    db.execute(
        "INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)",
        (visit,restaurant,table,AT))
    db.execute(
        "INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",
        ("req_"+suffix,restaurant,visit,"WAITER","PENDING","2026-11",AT))
    db.execute(
        "INSERT INTO quick_requests(id,restaurant_id,table_session_id,item_id,item_label,status,retention_month,created_at) VALUES(?,?,?,?,?,?,?,?)",
        ("quick_"+suffix,restaurant,visit,"qi_water","Água","PENDING","2026-11",AT))
    return restaurant

def validate(db):
    assert db.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
    assert not db.execute("PRAGMA foreign_key_check").fetchall()
    assert db.execute("SELECT COUNT(*) FROM restaurants").fetchone()[0]==2
    assert db.execute("SELECT COUNT(*) FROM tables").fetchone()[0]==2
    assert db.execute("SELECT COUNT(*) FROM nfc_tags").fetchone()[0]==2
    assert db.execute("SELECT COUNT(*) FROM table_sessions WHERE closed_at IS NULL").fetchone()[0]==2
    assert db.execute("SELECT COUNT(*) FROM service_requests WHERE status='PENDING'").fetchone()[0]==2
    assert db.execute("SELECT COUNT(*) FROM quick_requests WHERE status='PENDING'").fetchone()[0]==2
    for suffix in ("a","b"):
        row=db.execute(
            "SELECT n.restaurant_id,t.restaurant_id,r.name FROM nfc_tags n "
            "JOIN tables t ON t.id=n.table_id JOIN restaurants r ON r.id=n.restaurant_id "
            "WHERE n.id=?",("nfc_"+suffix,)).fetchone()
        assert row is not None and row[0]==row[1]=="rst_"+suffix
    assert db.execute("SELECT last_status FROM platform_job_health "
                      "WHERE name='hourly_maintenance'").fetchone()[0]=="NOT_OBSERVED"
    assert db.execute("SELECT enabled FROM tooru_contact_settings WHERE id=1").fetchone()[0]==0

def run():
    with TemporaryDirectory(prefix="orquestra-local-drill-") as folder:
        folder=Path(folder)
        source_path=folder/"synthetic-source.sqlite3"
        backup_path=folder/"synthetic-snapshot.sqlite3"
        restore_path=folder/"synthetic-restored.sqlite3"
        with sqlite3.connect(source_path) as source:
            migrations=load_schema(source)
            insert_fake_restaurant(source,"a")
            insert_fake_restaurant(source,"b")
            source.commit()
            validate(source)
            with sqlite3.connect(backup_path) as backup:
                source.backup(backup)
            assert backup_path.exists() and backup_path.stat().st_size>0
            checksum=hashlib.sha256(backup_path.read_bytes()).hexdigest()
            with sqlite3.connect(backup_path) as snapshot:
                snapshot.execute("PRAGMA foreign_keys=ON")
                validate(snapshot)
                with sqlite3.connect(restore_path) as restored:
                    restored.execute("PRAGMA foreign_keys=ON")
                    snapshot.backup(restored)
                    validate(restored)
                    assert restored.execute("SELECT COUNT(*) FROM sqlite_master "
                                            "WHERE type='table'").fetchone()==source.execute(
                                             "SELECT COUNT(*) FROM sqlite_master WHERE type='table'"
                                            ).fetchone()
                    # A prova final: a cópia restaurada não altera a fonte.
                    restored.execute("UPDATE platform_job_health SET last_status='FAILED' "
                                     "WHERE name='hourly_maintenance'")
                    restored.commit()
                    assert source.execute("SELECT last_status FROM platform_job_health "
                                          "WHERE name='hourly_maintenance'").fetchone()[0]=="NOT_OBSERVED"
        assert len(checksum)==64
        print(f"4.2-B PASS: {migrations} migrations; 2 tenants sintéticos; snapshot e restauração "
              "local em banco distinto; FKs e dados operacionais íntegros.")
        print("LIMITAÇÃO: não foi criado backup D1 real, exportado dado remoto ou executado restore Cloudflare.")

if __name__=="__main__":
    run()
