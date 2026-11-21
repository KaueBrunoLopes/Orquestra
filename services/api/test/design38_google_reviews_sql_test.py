"""3.8-C: D1/SQLite isolado; convite só após BILL e cookie ligado à tag correta."""
import sqlite3
from pathlib import Path

ROOT=Path(__file__).resolve().parents[3]
API=(ROOT/"services/api/src/index.ts").read_text(encoding="utf-8")
db=sqlite3.connect(":memory:")
db.row_factory=sqlite3.Row
db.execute("PRAGMA foreign_keys=ON")
for path in sorted((ROOT/"database/migrations").glob("*.sql")):
 db.executescript(path.read_text(encoding="utf-8"))

NOW="2026-11-21T14:00:00.000Z"
URL="https://g.page/r/Valid_Restaurant/review"
for rid in ("rst_a","rst_b"):
 db.execute("INSERT INTO restaurants(id,slug,name,status,created_at) VALUES(?,?,?,?,?)",(rid,rid,rid,"ACTIVE",NOW))
 tid="tbl_"+rid;tag="nfc_"+rid;occ="occ_"+rid;cli="cli_"+rid
 db.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)",(tid,rid,"Mesa 01",NOW))
 db.execute("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)",
            (tag,rid,tid,"public_"+rid+"_abcdefghijklmnopqrstuv",NOW))
 db.execute("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)",(occ,rid,tid,NOW))
 db.execute("INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at,nfc_tag_id,tag_access_epoch) VALUES(?,?,?,?,1,?,?,1)",
            (cli,rid,occ,"digest_"+rid,NOW,tag))

tag_snapshot=db.execute("SELECT public_tag_id,access_epoch FROM nfc_tags ORDER BY id").fetchall()
sql="INSERT INTO restaurant_google_review_settings(restaurant_id,enabled,review_url,version,updated_at) VALUES(?,?,?,1,?) ON CONFLICT(restaurant_id) DO UPDATE SET enabled=excluded.enabled,review_url=excluded.review_url,version=restaurant_google_review_settings.version+1,updated_at=excluded.updated_at WHERE restaurant_google_review_settings.version=?"
# Exige que o UPSERT da API use exatamente a mesma condição de concorrência.
assert "WHERE restaurant_google_review_settings.version=?" in API
db.execute(sql,("rst_a",1,URL,NOW,0))
assert db.execute("SELECT changes()").fetchone()[0]==1
db.execute(sql,("rst_a",0,URL,NOW,1))
assert db.execute("SELECT changes()").fetchone()[0]==1
db.execute(sql,("rst_a",1,"https://g.page/r/Other/review",NOW,1))
assert db.execute("SELECT changes()").fetchone()[0]==0
assert db.execute("SELECT enabled FROM restaurant_google_review_settings WHERE restaurant_id='rst_a'").fetchone()[0]==0
db.execute(sql,("rst_a",1,URL,NOW,2))
assert db.execute("SELECT changes()").fetchone()[0]==1
assert db.execute("SELECT COUNT(*) FROM restaurant_google_review_settings WHERE restaurant_id='rst_b'").fetchone()[0]==0

for invalid in [
 ("UPDATE restaurant_google_review_settings SET enabled=2 WHERE restaurant_id='rst_a'",()),
 ("UPDATE restaurant_google_review_settings SET review_url=? WHERE restaurant_id='rst_a'",("x"*501,)),
 ("UPDATE restaurant_google_review_settings SET enabled=1,review_url='' WHERE restaurant_id='rst_a'",()),
]:
 try: db.execute(*invalid)
 except sqlite3.IntegrityError: pass
 else: raise AssertionError("Constraint inválida permitida: "+invalid[0])

try: db.execute(sql,("missing",1,URL,NOW,0))
except sqlite3.IntegrityError: pass
else: raise AssertionError("FK do restaurante não aplicada")

marker="SELECT cs.revoked_at,ts.closed_at,ts.close_reason"
assert API.count(marker)==1,"SQL de elegibilidade deve ser extraído do Worker"
query=marker+API.split(marker,1)[1].split("`",1)[0]
assert "cs.token_digest=?" in query and "n.public_tag_id=?" in query
assert "bill.type='BILL' AND bill.status='ATTENDED'" in query
assert "gr.restaurant_id=cs.restaurant_id" in query

def look(digest,tenant):
 tag="public_"+tenant+"_abcdefghijklmnopqrstuv"
 return db.execute(query,(digest,tag)).fetchone()

# Solicitar conta apenas PENDING não dá direito ao convite.
db.execute("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",
 ("req_bill_a","rst_a","occ_rst_a","BILL","PENDING","2026-11",NOW))
row=look("digest_rst_a","rst_a")
assert row is not None and row["bill_attended"]==0
# Só conclusão efetiva libera o convite.
db.execute("UPDATE service_requests SET status='ATTENDED',completed_at=? WHERE id='req_bill_a'",(NOW,))
db.execute("UPDATE table_sessions SET closed_at=?,close_reason='BILL_COMPLETED' WHERE id='occ_rst_a'",(NOW,))
db.execute("UPDATE client_sessions SET revoked_at=? WHERE id='cli_rst_a'",(NOW,))
row=look("digest_rst_a","rst_a")
assert row["bill_attended"]==1 and row["close_reason"]=="BILL_COMPLETED"
assert row["revoked_at"]==NOW and row["closed_at"]==NOW
assert row["enabled"]==1 and row["review_url"]==URL

# A mesma tag sem cookie/cookie diferente nunca recebe o link do restaurante A.
assert look("digest_invalido","rst_a") is None
assert look("digest_rst_a","rst_b") is None
assert look("digest_rst_b","rst_a") is None

# Restaurante B não possui URL configurada e não herda a de A.
db.execute("UPDATE table_sessions SET closed_at=?,close_reason='BILL_COMPLETED' WHERE id='occ_rst_b'",(NOW,))
db.execute("UPDATE client_sessions SET revoked_at=? WHERE id='cli_rst_b'",(NOW,))
db.execute("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at,completed_at) VALUES(?,?,?,?,?,?,?,?)",
 ("req_bill_b","rst_b","occ_rst_b","BILL","ATTENDED","2026-11",NOW,NOW))
row=look("digest_rst_b","rst_b")
assert row is not None and row["enabled"] is None and row["review_url"] is None

# Restaurantes suspensos ou tags bloqueadas não podem expor o convite.
db.execute("UPDATE restaurants SET status='SUSPENDED' WHERE id='rst_a'")
assert look("digest_rst_a","rst_a") is None
db.execute("UPDATE restaurants SET status='ACTIVE' WHERE id='rst_a'")
db.execute("UPDATE nfc_tags SET status='BLOCKED' WHERE restaurant_id='rst_a'")
assert look("digest_rst_a","rst_a") is None
db.execute("UPDATE nfc_tags SET status='ACTIVE' WHERE restaurant_id='rst_a'")

assert db.execute("SELECT public_tag_id,access_epoch FROM nfc_tags ORDER BY id").fetchall()==tag_snapshot
assert db.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
assert not db.execute("PRAGMA foreign_key_check").fetchall()
print("3.8-C PASS — migração aditiva, versão, isolamento, sessão encerrada, BILL concluído e NFC intacto")
