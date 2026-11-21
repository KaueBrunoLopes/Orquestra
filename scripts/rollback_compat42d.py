"""ORQUESTRA 4.2-D R04 — dry-run de rollback de código/contratos SQL.

Usa somente SQLite local com dados fictícios. As queries são contratos
capturados do Worker da homologação no commit cadfbcd42bd98c28d5536c67d05d726344edae37
(versão anterior aos PRs 80–82). NÃO reimplanta o Worker antigo, não executa
Wrangler, não acessa contas Cloudflare e não reverte uma migração D1.
"""
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
import sqlite3
import re
from free_first_restore_drill import load_schema,insert_fake_restaurant,validate

ROOT=Path(__file__).resolve().parents[1]
MIGRATIONS=ROOT/"database/migrations"
BASELINE_COMMIT="cadfbcd42bd98c28d5536c67d05d726344edae37"
# Query REAL do Worker de homologação anterior ao endurecimento 4.2-D.
OLDER_DASH_TABLES="""SELECT t.id,t.label,t.status,ts.id AS occupancy_id,ts.opened_at,
     ((SELECT COUNT(*) FROM service_requests r WHERE r.table_session_id=ts.id AND r.status='PENDING')
      +(SELECT COUNT(*) FROM quick_requests q WHERE q.table_session_id=ts.id AND q.status='PENDING')) AS pending_count
     FROM tables t LEFT JOIN table_sessions ts ON ts.table_id=t.id AND ts.closed_at IS NULL
     WHERE t.restaurant_id=? ORDER BY t.label"""
OLDER_DASH_REQUESTS="""SELECT r.id,r.table_session_id,r.type,r.created_at,t.id AS table_id,t.label AS table_label FROM service_requests r
    JOIN table_sessions ts ON ts.id=r.table_session_id JOIN tables t ON t.id=ts.table_id
    WHERE r.restaurant_id=? AND r.status='PENDING'
    ORDER BY CASE WHEN r.type='BILL' THEN 0 ELSE 1 END,r.created_at LIMIT 250"""
OLDER_DASH_QUICK="""SELECT q.id,q.table_session_id,'QUICK' AS type,q.item_id AS itemId,q.item_label AS itemLabel,q.created_at,
    t.id AS table_id,t.label AS table_label FROM quick_requests q
    JOIN table_sessions ts ON ts.id=q.table_session_id AND ts.restaurant_id=q.restaurant_id
    JOIN tables t ON t.id=ts.table_id AND t.restaurant_id=q.restaurant_id
    WHERE q.restaurant_id=? AND q.status='PENDING'
    ORDER BY q.created_at LIMIT 250"""
OLDER_ADMIN_LIST="""SELECT id,slug,name,status,timezone,menu_url,logo_url,cover_url,primary_color,accent_color,welcome_message,welcome_subtitle FROM restaurants ORDER BY name LIMIT 200"""
OLDER_VERSION="""SELECT last_version FROM restaurant_event_counters WHERE restaurant_id=?"""
OLDER_TAGS="""SELECT id,public_tag_id,status,retired_at,access_epoch FROM nfc_tags WHERE restaurant_id=?"""

def verify_migration_safety():
    migrations=sorted(MIGRATIONS.glob("[0-9][0-9][0-9][0-9]_*.sql"))
    assert len(migrations)>=13,"Schema perdeu alguma das 13 migrações de referência"
    ids=[int(m.name[:4]) for m in migrations]
    assert ids==list(range(1,len(ids)+1)),"Migrações não contínuas"
    for migration in migrations[1:]:
        sql=migration.read_text(encoding="utf-8")
        # A versão antiga não pode ser implantada se migração eliminar/renomear
        # tabelas ou colunas das quais ela depende. O backfill 0005 é legítimo.
        stripped=re.sub(r"/\*.*?\*/|--[^\n]*","",sql,flags=re.S)
        assert not re.search(
            r"\b(?:DROP\s+(?:TABLE|COLUMN|INDEX)|ALTER\s+TABLE\s+\w+\s+RENAME\b|"
            r"DELETE\s+FROM\b|TRUNCATE\b)\b",stripped,re.I
        ),"Migração possivelmente destrutiva: "+migration.name
    return len(migrations)

def verify_baseline_queries(db,tenant):
    rows=db.execute(OLDER_DASH_TABLES,(tenant,)).fetchall()
    assert len(rows)==1 and rows[0][0]=="tbl_"+tenant[-1]
    assert rows[0][-1]==2,"Chamados de garçom e solicitação rápida não contabilizados"
    req=db.execute(OLDER_DASH_REQUESTS,(tenant,)).fetchall()
    quick=db.execute(OLDER_DASH_QUICK,(tenant,)).fetchall()
    assert len(req)==len(quick)==1
    assert req[0][0]=="req_"+tenant[-1]
    assert quick[0][0]=="quick_"+tenant[-1]
    assert db.execute(OLDER_TAGS,(tenant,)).fetchone()[1].startswith("tag_sintetica_")
    assert db.execute(OLDER_VERSION,(tenant,)).fetchone() is None
    assert len(db.execute(OLDER_ADMIN_LIST).fetchall())==2

def run():
    count=verify_migration_safety()
    with TemporaryDirectory(prefix="orquestra-rollback-42d-") as folder:
        root=Path(folder)
        src=root/"current-schema.sqlite3"
        rollback=root/"previous-worker-against-current-schema.sqlite3"
        with closing(sqlite3.connect(src)) as db:
            db.execute("PRAGMA foreign_keys=ON")
            assert load_schema(db)==count
            insert_fake_restaurant(db,"a")
            insert_fake_restaurant(db,"b")
            db.commit()
            validate(db)
            with closing(sqlite3.connect(rollback)) as isolated:
                db.backup(isolated)
                isolated.execute("PRAGMA foreign_keys=ON")
                verify_baseline_queries(isolated,"rst_a")
                verify_baseline_queries(isolated,"rst_b")
                # Ações "antigas" de atendimento via SQL (SOMENTE no clone) e
                # liberação de uma mesa não tocam o outro estabelecimento.
                isolated.execute(
                    "UPDATE service_requests SET status='ATTENDED',completed_at=? "
                    "WHERE id=? AND restaurant_id=? AND status='PENDING'",
                    ("2026-11-21T21:40:00Z","req_a","rst_a")
                )
                isolated.execute(
                    "UPDATE quick_requests SET status='ATTENDED',completed_at=? "
                    "WHERE id=? AND restaurant_id=? AND status='PENDING'",
                    ("2026-11-21T21:40:00Z","quick_a","rst_a")
                )
                isolated.commit()
                assert isolated.execute(OLDER_DASH_TABLES,("rst_a",)).fetchone()[-1]==0
                assert isolated.execute(OLDER_DASH_TABLES,("rst_b",)).fetchone()[-1]==2
                assert not isolated.execute("PRAGMA foreign_key_check").fetchall()
                assert isolated.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
            # O fonte não sofre alterações nem mesmo no rollback de laboratório.
            assert db.execute("SELECT status FROM service_requests WHERE id='req_a'").fetchone()[0]=="PENDING"
            assert db.execute("SELECT status FROM quick_requests WHERE id='quick_a'").fetchone()[0]=="PENDING"
    print(f"4.2-D R04 PASS local: {count} migrações aditivas, contratos SQL da referência {BASELINE_COMMIT[:8]}, 2 tenants, clone independente, integridade e isolamento.")
    print("LIMITAÇÃO: não foi implantado Worker antigo, verificado deploy remoto, executado Time Travel nem restaurado D1 real.")
if __name__=="__main__":
    run()
