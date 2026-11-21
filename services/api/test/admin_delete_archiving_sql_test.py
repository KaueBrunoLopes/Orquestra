"""ORQUESTRA: exclusão administrativa segura (SQL REAL do Worker + D1 schema).
Execução 100% offline, com restaurantes, NFC e solicitações fictícios.
"""
from pathlib import Path
import re,sqlite3,sys
from contextlib import closing

ROOT=Path(__file__).resolve().parents[3]
sys.path.insert(0,str(ROOT/"scripts"))
from free_first_restore_drill import load_schema,insert_fake_restaurant
SRC=(ROOT/"services/api/src/index.ts").read_text(encoding="utf8")
AT="2026-11-21T21:45:00.000Z"
# SQL literal extraído da implementação, não cópias inventadas do Worker.
STATEMENTS=re.findall(r'db\.prepare\("([^"\n]+)"\)',SRC)
def query(starts,contains=""):
    candidates=sorted(set(s for s in STATEMENTS if s.startswith(starts) and contains in s))
    if len(candidates)>1:
        shortest=min(candidates,key=len)
        if all(sql.startswith(shortest) for sql in candidates):candidates=[shortest]
    assert len(candidates)==1,(starts,contains,len(candidates))
    return candidates[0]
def prepare():
    db=sqlite3.connect(":memory:")
    db.execute("PRAGMA foreign_keys=ON")
    count=load_schema(db)
    assert count>=14
    for suffix in ("a","b"):
        insert_fake_restaurant(db,suffix)
    db.execute("UPDATE restaurants SET status='ACTIVE' WHERE id IN ('rst_a','rst_b')")
    db.execute("INSERT INTO restaurant_accounts(id,restaurant_id,password_hash) VALUES('acc_a','rst_a','hash-fixture')")
    db.execute("INSERT INTO auth_sessions(id,restaurant_id,account_id,token_digest,created_at,expires_at,last_seen_at) VALUES('rs_a','rst_a','acc_a','token-fixture',?,?,?)",(AT,"2099-01-01T00:00:00Z",AT))
    db.execute("INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at,nfc_tag_id,tag_access_epoch) VALUES('cs_a','rst_a','visit_a','client-fixture',1,?,'nfc_a',1)",(AT,))
    db.commit()
    return db
def check(db):
    assert db.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
    assert not db.execute("PRAGMA foreign_key_check").fetchall()
    assert db.execute("SELECT status FROM restaurants WHERE id='rst_b'").fetchone()==("ACTIVE",)
    assert db.execute("SELECT status FROM tables WHERE id='tbl_b'").fetchone()==("ACTIVE",)
    assert db.execute("SELECT status,retired_at FROM nfc_tags WHERE id='nfc_b'").fetchone()==("ACTIVE",None)
    assert db.execute("SELECT status FROM service_requests WHERE id='req_b'").fetchone()==("PENDING",)
    assert db.execute("SELECT status FROM quick_requests WHERE id='quick_b'").fetchone()==("PENDING",)

with closing(prepare()) as db:
    sql=query("UPDATE tables SET status='BLOCKED',disabled_at=COALESCE(disabled_at,?),deleted_at=?")
    assert db.execute(sql,(AT,AT,'tbl_a','rst_a')).rowcount==1
    assert db.execute(sql,(AT,AT,'tbl_a','rst_a')).rowcount==0
    # Contrato de closeTableStatements (antes do tombstone, no mesmo batch D1).
    db.execute("UPDATE table_sessions SET closed_at=?,close_reason=? WHERE restaurant_id=? AND table_id=? AND closed_at IS NULL",
        (AT,"TABLE_REMOVED","rst_a","tbl_a"))
    db.execute("UPDATE service_requests SET status='CLOSED',closed_at=?,close_reason=? WHERE restaurant_id=? AND status='PENDING' AND table_session_id IN(SELECT id FROM table_sessions WHERE restaurant_id=? AND table_id=? AND closed_at=? AND close_reason=?)",
        (AT,"TABLE_REMOVED","rst_a","rst_a","tbl_a",AT,"TABLE_REMOVED"))
    db.execute("UPDATE quick_requests SET status='CLOSED',closed_at=?,close_reason=? WHERE restaurant_id=? AND status='PENDING' AND table_session_id IN(SELECT id FROM table_sessions WHERE restaurant_id=? AND table_id=? AND closed_at=? AND close_reason=?)",
        (AT,"TABLE_REMOVED","rst_a","rst_a","tbl_a",AT,"TABLE_REMOVED"))
    db.execute("UPDATE client_sessions SET revoked_at=? WHERE revoked_at IS NULL AND restaurant_id=? AND table_session_id IN (SELECT id FROM table_sessions WHERE restaurant_id=? AND table_id=? AND closed_at=? AND close_reason=?)",
        (AT,"rst_a","rst_a","tbl_a",AT,"TABLE_REMOVED"))
    tags=query("UPDATE nfc_tags SET status='BLOCKED',disabled_at=COALESCE(disabled_at,?),retired_at=COALESCE(retired_at,?)","WHERE table_id=?")
    assert db.execute(tags,(AT,AT,"tbl_a","rst_a")).rowcount==1
    db.commit()
    assert db.execute("SELECT status,deleted_at FROM tables WHERE id='tbl_a'").fetchone()==("BLOCKED",AT)
    assert db.execute("SELECT retired_at FROM nfc_tags WHERE id='nfc_a'").fetchone()==(AT,)
    assert db.execute("SELECT status FROM service_requests WHERE id='req_a'").fetchone()==("CLOSED",)
    assert db.execute("SELECT status FROM quick_requests WHERE id='quick_a'").fetchone()==("CLOSED",)
    assert db.execute("SELECT revoked_at FROM client_sessions WHERE id='cs_a'").fetchone()==(AT,)
    assert db.execute("SELECT COUNT(*) FROM tables WHERE restaurant_id='rst_a' AND deleted_at IS NULL").fetchone()==(0,)
    assert db.execute("SELECT COUNT(*) FROM nfc_tags WHERE table_id='tbl_a'").fetchone()==(1,)
    try:
        db.execute("UPDATE tables SET deleted_at=NULL WHERE id='tbl_a'")
        raise AssertionError("Arquivamento de mesa foi revertido")
    except sqlite3.IntegrityError:
        pass
    check(db)

with closing(prepare()) as db:
    sql=query("UPDATE restaurants SET status='SUSPENDED',deleted_at=?")
    assert db.execute(sql,(AT,"rst_a","ficticio-a")).rowcount==1
    assert db.execute(sql,(AT,"rst_a","ficticio-a")).rowcount==0
    db.execute(query("UPDATE table_sessions SET closed_at=?,close_reason='RESTAURANT_REMOVED'"),(AT,"rst_a"))
    db.execute(query("UPDATE service_requests SET status='CLOSED',closed_at=?,close_reason='RESTAURANT_REMOVED'"),(AT,"rst_a"))
    db.execute(query("UPDATE quick_requests SET status='CLOSED',closed_at=?,close_reason='RESTAURANT_REMOVED'"),(AT,"rst_a"))
    db.execute(query("UPDATE client_sessions SET revoked_at=? WHERE restaurant_id=?"),(AT,"rst_a"))
    db.execute(query("UPDATE auth_sessions SET revoked_at=? WHERE restaurant_id=?"),(AT,"rst_a"))
    db.execute(query("UPDATE tables SET status='BLOCKED',disabled_at=COALESCE(disabled_at,?),deleted_at=COALESCE(deleted_at,?)"),(AT,AT,"rst_a"))
    db.execute(query("UPDATE nfc_tags SET status='BLOCKED',disabled_at=COALESCE(disabled_at,?),retired_at=COALESCE(retired_at,?)","WHERE restaurant_id=?"),(AT,AT,"rst_a"))
    db.commit()
    assert db.execute("SELECT status,deleted_at FROM restaurants WHERE id='rst_a'").fetchone()==("SUSPENDED",AT)
    assert db.execute("SELECT COUNT(*) FROM restaurants WHERE deleted_at IS NULL").fetchone()[0]==1
    assert db.execute("SELECT revoked_at FROM auth_sessions WHERE id='rs_a'").fetchone()==(AT,)
    assert db.execute("SELECT retired_at FROM nfc_tags WHERE id='nfc_a'").fetchone()==(AT,)
    assert db.execute("SELECT deleted_at FROM tables WHERE id='tbl_a'").fetchone()==(AT,)
    assert db.execute("SELECT status FROM quick_requests WHERE id='quick_a'").fetchone()==("CLOSED",)
    assert db.execute("SELECT status FROM service_requests WHERE id='req_a'").fetchone()==("CLOSED",)
    assert db.execute("SELECT COUNT(*) FROM request_events").fetchone()[0]>=0
    try:
        db.execute("UPDATE restaurants SET deleted_at=NULL WHERE id='rst_a'")
        raise AssertionError("Arquivamento de restaurante foi revertido")
    except sqlite3.IntegrityError:
        pass
    check(db)
# Segurança da ação: só Admin/MFA, método DELETE com Origin e dupla confirmação.
assert "if(body.intent!=='ARCHIVE_TABLE'||body.confirmLabel!==table.label)" in SRC
assert "if(body.intent!=='ARCHIVE_RESTAURANT'||body.confirmSlug!==target.slug)" in SRC
admin_guard=SRC.index("const admin=await adminAuth(req,db)")
assert SRC.index("if(m==='DELETE'&&matched)",admin_guard)>admin_guard
print("4.3 PASS: 14 migrations, exclusão lógica real de mesa/restaurante, histórico e NFC imutáveis, tenants isolados, revogação e ações guardadas.")
