"""P3: SQL real sobre schema/migrations D1 em SQLite isolado.
Verifica atividade do menu, isolamento por tag/tenant, fechamento de conta e sessões.
Não modifica o banco D1 remoto.
"""
from pathlib import Path
import re,sqlite3
ROOT=Path(__file__).resolve().parents[3]
API=(ROOT/"services/api/src/index.ts").read_text(encoding="utf-8")

def sql(pattern,label):
 match=re.search(pattern,API,re.S)
 assert match,label
 return match.group(1)

MENU=sql(r"db\.prepare\(\x60(UPDATE table_sessions SET menu_viewed_at.*?)\x60\)\.bind\(at,client\.table_session_id", "menu update")
BILL_ATTENDED=sql(r"const operations:Prepared\[\]=\[db\.prepare\(\x60(UPDATE service_requests SET status='ATTENDED'.*?)\x60\)\.bind\(at,auth\.id", "bill attended")
BILL_CLOSE=sql(r"operations\.push\(db\.prepare\(\x60(UPDATE service_requests SET status='CLOSED'.*?close_reason='BILL_COMPLETED'.*?)\x60\)\s*\.bind\(at,request\.table_session_id", "bill closes pending")
BILL_LOG=sql(r"operations\.push\(db\.prepare\(\x60(INSERT INTO request_events\(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref\).*?close_reason='BILL_COMPLETED')\x60\)\s*\.bind\(at,'BILL_COMPLETED'", "bill logs closed pending")
BILL_OCC=sql(r"operations\.push\(db\.prepare\(\x60(UPDATE table_sessions SET closed_at=\?,close_reason='BILL_COMPLETED'.*?)\x60\)\s*\.bind\(at,request\.table_session_id", "bill releases")
BILL_REVOKE=sql(r"operations\.push\(db\.prepare\(\x60(UPDATE client_sessions SET revoked_at=\? WHERE table_session_id=\?.*?close_reason='BILL_COMPLETED'.*?)\x60\)\s*\.bind\(at,request\.table_session_id", "bill invalidates clients")
assert "menu_viewed_at" in API and "menu.viewed" in API
assert "if(!changes(results[0]))fail(409,'MENU_VIEW_UNAVAILABLE')" in API

db=sqlite3.connect(":memory:")
db.row_factory=sqlite3.Row
db.execute("PRAGMA foreign_keys=ON")
for migration in sorted((ROOT/"database/migrations").glob("*.sql")):
 db.executescript(migration.read_text(encoding="utf-8"))
assert "menu_viewed_at" in [x[1] for x in db.execute("PRAGMA table_info(table_sessions)")]

AT="2026-11-20T12:00:00.000Z"
AFTER="2026-11-20T12:02:00.000Z"
for rid in ("rst_a","rst_b"):
 db.execute("INSERT INTO restaurants(id,slug,name,menu_url,created_at) VALUES(?,?,?,?,?)",(rid,rid,rid,"https://example.com/menu",AT))
for tid,rid in (("tbl_a","rst_a"),("tbl_a_other","rst_a"),("tbl_b","rst_b")):
 db.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)",(tid,rid,tid,AT))
for tag,tid,rid in (("tag_a1","tbl_a","rst_a"),("tag_a2","tbl_a","rst_a"),("tag_other","tbl_a_other","rst_a"),("tag_b","tbl_b","rst_b")):
 db.execute("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)",(tag,rid,tid,"public-tag-"+tag+"-permanent-identifier",AT))
for occ,tid,rid in (("occ_a","tbl_a","rst_a"),("occ_other","tbl_a_other","rst_a"),("occ_b","tbl_b","rst_b")):
 db.execute("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)",(occ,rid,tid,AT))
for cli,occ,rid,tag in (("cli_a1","occ_a","rst_a","tag_a1"),("cli_a2","occ_a","rst_a","tag_a2"),("cli_other","occ_other","rst_a","tag_other"),("cli_b","occ_b","rst_b","tag_b")):
 db.execute("INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at,nfc_tag_id,tag_access_epoch) VALUES(?,?,?,?,?,?,?,?)",
  (cli,rid,occ,"digest_"+cli,1,AT,tag,1))

def view(occ,restaurant,cli,time=AT):
 return db.execute(MENU,(time,occ,restaurant,cli)).rowcount

assert db.execute("SELECT COUNT(*) FROM service_requests").fetchone()[0]==0
assert view("occ_a","rst_a","cli_a1")==1
assert db.execute("SELECT menu_viewed_at FROM table_sessions WHERE id='occ_a'").fetchone()[0]==AT
assert view("occ_a","rst_b","cli_a1")==0, "tenant parameter never crosses"
assert view("occ_a","rst_a","cli_b")==0, "foreign client never modifies"
assert db.execute("SELECT menu_viewed_at FROM table_sessions WHERE id='occ_other'").fetchone()[0] is None
assert db.execute("SELECT menu_viewed_at FROM table_sessions WHERE id='occ_b'").fetchone()[0] is None
db.execute("UPDATE nfc_tags SET status='BLOCKED' WHERE id='tag_a1'")
assert view("occ_a","rst_a","cli_a1")==0, "blocked tag cannot record"
assert view("occ_a","rst_a","cli_a2",AFTER)==1, "other tag on same table remains valid"
db.execute("UPDATE nfc_tags SET status='ACTIVE' WHERE id='tag_a1'")
db.execute("UPDATE restaurants SET menu_url=NULL WHERE id='rst_a'")
assert view("occ_a","rst_a","cli_a1")==0, "no menu configured"
db.execute("UPDATE restaurants SET menu_url='https://example.com/menu' WHERE id='rst_a'")
db.execute("UPDATE tables SET status='BLOCKED' WHERE id='tbl_a'")
assert view("occ_a","rst_a","cli_a2")==0, "blocked table refuses menu action"
db.execute("UPDATE tables SET status='ACTIVE' WHERE id='tbl_a'")
assert db.execute("SELECT COUNT(*) FROM service_requests").fetchone()[0]==0, "menu is never service request"

for rid,typ,occ,tenant in (("req_a_w","WAITER","occ_a","rst_a"),("req_a_b","BILL","occ_a","rst_a"),("req_b_w","WAITER","occ_b","rst_b")):
 db.execute("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",
   (rid,tenant,occ,typ,"PENDING","2026-11",AT))
with db:
 assert db.execute(BILL_ATTENDED,(AFTER,"op_a","req_a_b","rst_a")).rowcount==1
 assert db.execute(BILL_CLOSE,(AFTER,"occ_a","rst_a","req_a_b","req_a_b","op_a",AFTER)).rowcount==1
 assert db.execute(BILL_LOG,(AFTER,"BILL_COMPLETED","occ_a","rst_a","req_a_b",AFTER)).rowcount==1
 assert db.execute(BILL_OCC,(AFTER,"occ_a","rst_a","req_a_b","op_a",AFTER)).rowcount==1
 assert db.execute(BILL_REVOKE,(AFTER,"occ_a","rst_a","occ_a",AFTER)).rowcount==2
assert db.execute("SELECT status FROM service_requests WHERE id='req_a_b'").fetchone()[0]=="ATTENDED"
assert db.execute("SELECT status FROM service_requests WHERE id='req_a_w'").fetchone()[0]=="CLOSED"
assert db.execute("SELECT status FROM service_requests WHERE id='req_b_w'").fetchone()[0]=="PENDING"
assert db.execute("SELECT COUNT(*) FROM request_events WHERE request_id='req_a_w' AND action='CLOSED'").fetchone()[0]==1
assert db.execute("SELECT COUNT(*) FROM request_events WHERE request_id='req_a_b' AND action='CLOSED'").fetchone()[0]==0
assert db.execute("SELECT closed_at FROM table_sessions WHERE id='occ_a'").fetchone()[0]==AFTER
assert db.execute("SELECT COUNT(*) FROM client_sessions WHERE table_session_id='occ_a' AND revoked_at=?", (AFTER,)).fetchone()[0]==2
assert db.execute("SELECT COUNT(*) FROM client_sessions WHERE table_session_id='occ_b' AND revoked_at IS NULL").fetchone()[0]==1
assert view("occ_a","rst_a","cli_a2")==0, "old NFC session may not revive closed occupancy"

# Nova visita na mesma mesa começa sem herdar a atividade anterior.
db.execute("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)",("occ_a_new","rst_a","tbl_a","2026-11-20T12:04:00.000Z"))
assert db.execute("SELECT menu_viewed_at FROM table_sessions WHERE id='occ_a_new'").fetchone()[0] is None
assert view("occ_a_new","rst_a","cli_a1")==0, "previous visit client cannot touch new visit"
assert db.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
assert not db.execute("PRAGMA foreign_key_check").fetchall()
print("P3 PASS: menu isolado por tag, tenant e ocupação, sem chamados; conta encerra outras pendências, audita e revoga NFC; nova visita limpa.")
print("LIMITAÇÃO: SQLite local e testes de código não substituem D1 remoto com navegadores autenticados.")
