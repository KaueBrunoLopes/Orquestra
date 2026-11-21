"""Pacote 3.5: exercita SQL da API com D1/SQLite isolado, sem Cloudflare remoto."""
import json,re,sqlite3
from pathlib import Path
ROOT=Path(__file__).resolve().parents[3]
source=(ROOT/"services/api/src/index.ts").read_text()
start="if(m==='POST'&&p==='/api/v1/restaurant/tables/release-all'){"
assert source.count(start)==1
block=source.split(start)[1].split(" matched=p.match(/^\\/api\\/v1\\/restaurant\\/tables\\/")[0]
queries=re.findall(r"db\.prepare\(\x60(.*?)\x60\)",block,re.S)
assert len(queries)==8,len(queries)
queries=[q.replace(chr(36)+"{sameBatch}","restaurant_id=? AND closed_at=? AND close_reason=?") for q in queries]
assert "body.confirmation!=='RELEASE_ALL_TABLES'" in block
assert "await restaurantAuth(req,db)" in block
assert "newEvent(db,auth.restaurant_id,'sync.required'" in block
assert "await throttle(db,'bulk-release'" in block

db=sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
for script in sorted((ROOT/"database/migrations").glob("*.sql")):
 db.executescript(script.read_text())
t0="2026-11-20T15:00:00.000Z"
t1="2026-11-20T15:05:00.000Z"
for rid in ("rst_a","rst_b"):
 db.execute("INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)",(rid,rid,rid,t0))
for tid,rid in (("tbl_1","rst_a"),("tbl_2","rst_a"),("tbl_free","rst_a"),("tbl_other","rst_b")):
 db.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)",(tid,rid,tid,t0))
 db.execute("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)",
  ("tag_"+tid,rid,tid,"permanent-"+tid+"-"+"a"*27,t0))
for oid,tid,rid in (("occ_1","tbl_1","rst_a"),("occ_2","tbl_2","rst_a"),("occ_other","tbl_other","rst_b")):
 db.execute("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)",(oid,rid,tid,t0))
 db.execute("INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at) VALUES(?,?,?,?,?,?)",
  ("cli_"+oid,rid,oid,"digest_"+oid,1,t0))
for req,occ,rid,typ,status in (
 ("r1","occ_1","rst_a","WAITER","PENDING"),("r2","occ_1","rst_a","BILL","PENDING"),
 ("r3","occ_2","rst_a","WAITER","PENDING"),("r4","occ_2","rst_a","BILL","ATTENDED"),
 ("r5","occ_other","rst_b","WAITER","PENDING")):
 db.execute("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",
 (req,rid,occ,typ,status,"2026-11",t0))
for qid,occ,rid in (("qreq_1","occ_1","rst_a"),("qreq_2","occ_2","rst_a"),("qreq_other","occ_other","rst_b")):
 db.execute("INSERT INTO quick_requests(id,restaurant_id,table_session_id,item_id,item_label,status,retention_month,created_at) VALUES(?,?,?,?,?,?,?,?)",
 (qid,rid,occ,"qi_water","Água","PENDING","2026-11",t0))
physical={id:tag for id,tag in db.execute("SELECT id,public_tag_id FROM nfc_tags")}

def release(rid,at,nonce):
 marker="TABLES_BULK_RELEASED:"+nonce
 with db:
  changed=db.execute(queries[0],(at,marker,rid)).rowcount
  closed=db.execute(queries[1],(at,rid,rid,at,marker)).rowcount
  logged=db.execute(queries[2],(at,"TABLES_BULK_RELEASED",rid,at,rid,at,marker)).rowcount
  quick_closed=db.execute(queries[3],(at,rid,rid,at,marker)).rowcount
  quick_logged=db.execute(queries[4],(at,"TABLES_BULK_RELEASED",rid,at,rid,at,marker)).rowcount
  revoked=db.execute(queries[5],(at,rid,rid,at,marker)).rowcount
  audited=db.execute(queries[6],("aud_"+nonce,rid,"op_a",rid,at,rid,at,marker,rid,at,marker)).rowcount
  # Evento condicional de newEvent no código: mesmo predicado do lote, uma emissão.
  if changed:
   db.execute("INSERT INTO restaurant_event_counters(restaurant_id,last_version) VALUES(?,1) ON CONFLICT(restaurant_id) DO UPDATE SET last_version=last_version+1",(rid,))
   ver=db.execute("SELECT last_version FROM restaurant_event_counters WHERE restaurant_id=?",(rid,)).fetchone()[0]
   db.execute("INSERT INTO event_outbox(id,restaurant_id,event_type,event_version,payload,created_at) VALUES(?,?,?,?,?,?)",
     ("evt_"+nonce,rid,"sync.required",ver,json.dumps({"reason":"TABLES_BULK_RELEASED"}),at))
  normalized=db.execute(queries[7],(rid,at,marker)).rowcount
 return (changed,closed,logged,quick_closed,quick_logged,revoked,audited,normalized)

assert release("rst_a",t1,"first")== (2,3,3,2,2,2,1,2)
assert db.execute("SELECT COUNT(*) FROM table_sessions WHERE restaurant_id='rst_a' AND closed_at IS NULL").fetchone()[0]==0
assert db.execute("SELECT COUNT(*) FROM table_sessions WHERE restaurant_id='rst_b' AND closed_at IS NULL").fetchone()[0]==1
assert db.execute("SELECT status FROM service_requests WHERE id='r4'").fetchone()[0]=="ATTENDED"
assert db.execute("SELECT status FROM service_requests WHERE id='r5'").fetchone()[0]=="PENDING"
assert db.execute("SELECT status FROM quick_requests WHERE id='qreq_other'").fetchone()[0]=="PENDING"
assert db.execute("SELECT COUNT(*) FROM quick_requests WHERE restaurant_id='rst_a' AND status='PENDING'").fetchone()[0]==0
assert db.execute("SELECT COUNT(*) FROM quick_request_events WHERE restaurant_id='rst_a' AND action='CLOSED'").fetchone()[0]==2
assert db.execute("SELECT COUNT(*) FROM request_events WHERE action='CLOSED' AND restaurant_id='rst_a'").fetchone()[0]==3
assert db.execute("SELECT COUNT(*) FROM client_sessions WHERE restaurant_id='rst_a' AND revoked_at=?", (t1,)).fetchone()[0]==2
assert db.execute("SELECT COUNT(*) FROM client_sessions WHERE restaurant_id='rst_b' AND revoked_at IS NULL").fetchone()[0]==1
assert {id:tag for id,tag in db.execute("SELECT id,public_tag_id FROM nfc_tags")}==physical
audits=db.execute("SELECT action,actor_type,metadata FROM audit_logs").fetchall()
assert len(audits)==1 and audits[0][0]=="TABLES_BULK_RELEASED" and audits[0][1]=="RESTAURANT"
assert json.loads(audits[0][2])["releasedTables"]==2
assert release("rst_a",t1,"second")== (0,0,0,0,0,0,0,0), "idempotente mesmo com data/hora iguais"
assert db.execute("SELECT COUNT(*) FROM audit_logs").fetchone()[0]==1
db.execute("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)",("occ_new","rst_a","tbl_1","2026-11-20T15:06:00.000Z"))
assert release("rst_a",t1,"third")== (1,0,0,0,0,0,1,1)
assert release("rst_a",t1,"fourth")== (0,0,0,0,0,0,0,0)
assert db.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
assert db.execute("PRAGMA foreign_key_check").fetchall()==[]
print("P3.5 PASS: liberação em massa, todas sessões, outras unidades, auditoria, URLs NFC e idempotência")
