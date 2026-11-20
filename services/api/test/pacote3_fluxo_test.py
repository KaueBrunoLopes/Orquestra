"""P3: isolamento, outbox temporária e fechamento real do SQL em SQLite isolado.
Não acessa a D1 remota nem necessita migration.
"""
from pathlib import Path
import re,sqlite3,json
ROOT=Path(__file__).resolve().parents[3]
API=(ROOT/"services/api/src/index.ts").read_text(encoding="utf-8")
def sql(pattern,label):
 x=re.search(pattern,API,re.S)
 assert x,label
 return x.group(1)

MENU_PRED=sql(r"const validCurrentVisit=\x60(EXISTS\(.*?\))\x60;", "predicado menu-view")
MENU_SELECT=sql(r"const menuRows=await all\(db,\x60(SELECT json_extract\(e\.payload.*?GROUP BY json_extract\(e\.payload,'\$\.payload\.occupancyId'\))\x60", "consulta menu da outbox")
BILL_ATTENDED=sql(r"const operations:Prepared\[\]=\[db\.prepare\(\x60(UPDATE service_requests SET status='ATTENDED'.*?)\x60\)\.bind\(at,auth\.id", "bill attended")
BILL_CLOSE=sql(r"operations\.push\(db\.prepare\(\x60(UPDATE service_requests SET status='CLOSED'.*?close_reason='BILL_COMPLETED'.*?)\x60\)\s*\.bind\(at,request\.table_session_id", "bill closes pending")
BILL_LOG=sql(r"operations\.push\(db\.prepare\(\x60(INSERT INTO request_events\(id,restaurant_id,request_id,action,occurred_at,actor_type,actor_ref\).*?close_reason='BILL_COMPLETED')\x60\)\s*\.bind\(at,'BILL_COMPLETED'", "bill logs closed pending")
BILL_OCC=sql(r"operations\.push\(db\.prepare\(\x60(UPDATE table_sessions SET closed_at=\?,close_reason='BILL_COMPLETED'.*?)\x60\)\s*\.bind\(at,request\.table_session_id", "bill releases")
BILL_REVOKE=sql(r"operations\.push\(db\.prepare\(\x60(UPDATE client_sessions SET revoked_at=\? WHERE table_session_id=\?.*?close_reason='BILL_COMPLETED'.*?)\x60\)\s*\.bind\(at,request\.table_session_id", "bill invalidates clients")
assert "if(!changes(results[0]))fail(409,'MENU_VIEW_UNAVAILABLE')" in API
assert "newEvent(db,client.restaurant_id,'menu.viewed'" in API
assert "new Date(today()-120_000).toISOString()" in API
assert "ts.menu_viewed_at" not in API, "No D1 migration is needed"

db=sqlite3.connect(":memory:")
db.row_factory=sqlite3.Row
db.execute("PRAGMA foreign_keys=ON")
for migration in sorted((ROOT/"database/migrations").glob("*.sql")):
 db.executescript(migration.read_text(encoding="utf-8"))
assert "menu_viewed_at" not in [x[1] for x in db.execute("PRAGMA table_info(table_sessions)")]
AT="2026-11-20T12:00:00.000Z"
AFTER="2026-11-20T12:02:00.000Z"
for rid in ("rst_a","rst_b"):
 db.execute("INSERT INTO restaurants(id,slug,name,menu_url,created_at) VALUES(?,?,?,?,?)",(rid,rid,rid,"https://example.com/menu",AT))
 db.execute("INSERT INTO restaurant_event_counters(restaurant_id,last_version) VALUES(?,0)",(rid,))
for tid,rid in (("tbl_a","rst_a"),("tbl_a_other","rst_a"),("tbl_b","rst_b")):
 db.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)",(tid,rid,tid,AT))
for tag,tid,rid in (("tag_a1","tbl_a","rst_a"),("tag_a2","tbl_a","rst_a"),("tag_other","tbl_a_other","rst_a"),("tag_b","tbl_b","rst_b")):
 db.execute("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)",(tag,rid,tid,"public-tag-"+tag+"-permanent-identifier",AT))
for occ,tid,rid in (("occ_a","tbl_a","rst_a"),("occ_other","tbl_a_other","rst_a"),("occ_b","tbl_b","rst_b")):
 db.execute("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)",(occ,rid,tid,AT))
for cli,occ,rid,tag in (("cli_a1","occ_a","rst_a","tag_a1"),("cli_a2","occ_a","rst_a","tag_a2"),("cli_other","occ_other","rst_a","tag_other"),("cli_b","occ_b","rst_b","tag_b")):
 db.execute("INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at,nfc_tag_id,tag_access_epoch) VALUES(?,?,?,?,?,?,?,?)",
  (cli,rid,occ,"digest_"+cli,1,AT,tag,1))
sequence=0
def menu_click(occ,tenant,cli,time=AT):
 global sequence
 sequence+=1
 event="evt_menu_"+str(sequence)
 payload=json.dumps({"eventId":event,"restaurantId":tenant,"type":"menu.viewed","occurredAt":time,
                     "payload":{"tableId":"tbl_a" if tenant=="rst_a" else "tbl_b","occupancyId":occ,"viewedAt":time}})
 with db:
  changed=db.execute("INSERT INTO restaurant_event_counters(restaurant_id,last_version) SELECT ?,1 WHERE ("+MENU_PRED+") ON CONFLICT(restaurant_id) DO UPDATE SET last_version=last_version+1",
    (tenant,cli,occ,tenant)).rowcount
  db.execute("INSERT INTO event_outbox(id,restaurant_id,event_type,event_version,payload,created_at) SELECT ?,?,'menu.viewed',last_version,?,? FROM restaurant_event_counters WHERE restaurant_id=? AND ("+MENU_PRED+")",
    (event,tenant,payload,time,tenant,cli,occ,tenant))
 return changed

assert db.execute("SELECT COUNT(*) FROM service_requests").fetchone()[0]==0
assert menu_click("occ_a","rst_a","cli_a1")==1
assert menu_click("occ_a","rst_b","cli_a1")==0, "cross tenant"
assert menu_click("occ_a","rst_a","cli_b")==0, "other tenant client"
db.execute("UPDATE nfc_tags SET status='BLOCKED' WHERE id='tag_a1'")
assert menu_click("occ_a","rst_a","cli_a1")==0, "blocked tag"
assert menu_click("occ_a","rst_a","cli_a2",AFTER)==1, "second tag remains valid"
db.execute("UPDATE nfc_tags SET status='ACTIVE' WHERE id='tag_a1'")
db.execute("UPDATE restaurants SET menu_url=NULL WHERE id='rst_a'")
assert menu_click("occ_a","rst_a","cli_a1")==0, "no menu"
db.execute("UPDATE restaurants SET menu_url='https://example.com/menu' WHERE id='rst_a'")
db.execute("UPDATE tables SET status='BLOCKED' WHERE id='tbl_a'")
assert menu_click("occ_a","rst_a","cli_a2")==0, "blocked table"
db.execute("UPDATE tables SET status='ACTIVE' WHERE id='tbl_a'")

rows=db.execute(MENU_SELECT,("rst_a","2026-11-20T11:59:00.000Z")).fetchall()
assert len(rows)==1 and rows[0]["occupancy_id"]=="occ_a" and rows[0]["menu_viewed_at"]==AFTER
assert not db.execute(MENU_SELECT,("rst_a","2026-11-20T12:03:00.000Z")).fetchall(), "TTL 120 s"
assert not db.execute(MENU_SELECT,("rst_b","2026-11-20T11:59:00.000Z")).fetchall(), "other restaurant"
assert db.execute("SELECT COUNT(*) FROM service_requests").fetchone()[0]==0, "menu is not a service request"

# Regressão real: quando garçom é chamado e atendido, o indicador não reaparece.
MENU_START="2026-11-20T12:03:00.000Z"
CALL_START="2026-11-20T12:03:20.000Z"
ATTEND_AT="2026-11-20T12:03:30.000Z"
MENU_AGAIN="2026-11-20T12:03:40.000Z"
def menu_shown(occ,since="2026-11-20T12:02:59.000Z"):
 return [row["menu_viewed_at"] for row in db.execute(MENU_SELECT,("rst_a",since)) if row["occupancy_id"]==occ]

assert menu_click("occ_other","rst_a","cli_other",MENU_START)==1
assert menu_shown("occ_other")==[MENU_START]
db.execute("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",
  ("req_menu_waiter","rst_a","occ_other","WAITER","PENDING","2026-11",CALL_START))
assert not menu_shown("occ_other"), "chamar garçom encerra o indicador"
db.execute("UPDATE service_requests SET status='ATTENDED',completed_at=? WHERE id='req_menu_waiter'",(ATTEND_AT,))
assert not menu_shown("occ_other"), "chamado atendido NÃO pode reexibir menu"
assert menu_click("occ_other","rst_a","cli_other",MENU_AGAIN)==1
assert menu_shown("occ_other")==[MENU_AGAIN], "novo clique explícito pode exibir novamente"

# Mesmo quando o cliente clica no menu enquanto o garçom ainda está pendente,
# a conclusão posterior encerra a atividade anterior.
CALL_2="2026-11-20T12:04:00.000Z"
MENU_DURING="2026-11-20T12:04:10.000Z"
ATTEND_2="2026-11-20T12:04:20.000Z"
db.execute("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",
  ("req_menu_waiter_2","rst_a","occ_other","WAITER","PENDING","2026-11",CALL_2))
assert not menu_shown("occ_other"), "novo chamado invalida a visualização anterior"
assert menu_click("occ_other","rst_a","cli_other",MENU_DURING)==1
assert menu_shown("occ_other")==[MENU_DURING], "evento temporário permanece somente enquanto não ocorrer atendimento posterior"
db.execute("UPDATE service_requests SET status='ATTENDED',completed_at=? WHERE id='req_menu_waiter_2'",(ATTEND_2,))
assert not menu_shown("occ_other"), "atendimento posterior ao clique também apaga indicador"
assert not db.execute(MENU_SELECT,("rst_b","2026-11-20T12:02:59.000Z")).fetchall(), "sem vazamento entre restaurantes"

for rid,typ,occ,tenant in (("req_a_w","WAITER","occ_a","rst_a"),("req_a_b","BILL","occ_a","rst_a"),("req_b_w","WAITER","occ_b","rst_b")):
 db.execute("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",(rid,tenant,occ,typ,"PENDING","2026-11",AT))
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
assert db.execute("SELECT closed_at FROM table_sessions WHERE id='occ_a'").fetchone()[0]==AFTER
assert db.execute("SELECT COUNT(*) FROM client_sessions WHERE table_session_id='occ_a' AND revoked_at=?", (AFTER,)).fetchone()[0]==2
assert db.execute("SELECT COUNT(*) FROM client_sessions WHERE table_session_id='occ_b' AND revoked_at IS NULL").fetchone()[0]==1
assert menu_click("occ_a","rst_a","cli_a2")==0, "old session cannot send activity after close"
db.execute("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)",("occ_a_new","rst_a","tbl_a","2026-11-20T12:04:00.000Z"))
assert menu_click("occ_a_new","rst_a","cli_a1")==0, "old session cannot touch new visit"
assert not any(row["occupancy_id"]=="occ_a_new" for row in db.execute(MENU_SELECT,("rst_a","2026-11-20T11:59:00.000Z"))), "new visit starts without menu"
assert db.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
assert not db.execute("PRAGMA foreign_key_check").fetchall()
print("P3 PASS: outbox temporária sem schema novo, duas tags/tenants isoladas, conta encerra pendências e revoga NFC.")
print("LIMITAÇÃO: SQLite local não é prova de E2E autenticado Cloudflare.")
