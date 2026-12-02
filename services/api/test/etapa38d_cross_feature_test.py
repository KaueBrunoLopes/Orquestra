"""3.8-D P0: integração cruzada SQLite em memória, extraindo SQL real do Worker.
Apenas teste local: não prova HTTP, navegador ou Cloudflare.
"""
from pathlib import Path
import sqlite3
import re

ROOT=Path(__file__).resolve().parents[3]
API=(ROOT/"services/api/src/index.ts").read_text(encoding="utf8")
tick=chr(96)
route=API[API.index("matched=p.match(/^\\/api\\/v1\\/restaurant\\/requests\\/"):API.index("return json({status:'ATTENDED',tableReleased:bill&&!financialMode});")]
blocks=re.findall(r"operations\.push\(db\.prepare\(\x60([^\x60]+)\x60\)\s*\.bind\(",route,re.S)
def sql(fragment):
 matches=[s for s in blocks if fragment in s]
 assert len(matches)==1,(fragment,len(matches))
 return matches[0]
attend=re.search(r"const operations:Prepared\[\]=\[db\.prepare\(\x60([^\x60]+)\x60\)\.bind\(at,auth\.id",route,re.S)
assert attend,"SQL que atende BILL não localizado"
sql_attend=attend.group(1)
sql_wait=sql("UPDATE service_requests SET status='CLOSED'")
sql_log_wait=sql("SELECT 'rev_'||")
sql_quick=sql("UPDATE quick_requests SET status='CLOSED'")
sql_log_quick=sql("INSERT INTO quick_request_events")
sql_close=sql("UPDATE table_sessions SET closed_at=?")
sql_revoke=sql("UPDATE client_sessions SET revoked_at=?")
own_sql=re.search(r"const rows=await all\(db,\x60(SELECT r\.id,r\.type,r\.status[^\x60]+)\x60,client\.id,client\.restaurant_id\);",API,re.S)
assert own_sql and "JOIN request_participants" in own_sql.group(1)
own_sql=own_sql.group(1)
marker="SELECT cs.revoked_at,ts.closed_at,ts.close_reason,"
assert API.count(marker)==1
after_sql=marker+API.split(marker,1)[1].split(tick,1)[0]

db=sqlite3.connect(":memory:")
db.row_factory=sqlite3.Row
db.execute("PRAGMA foreign_keys=ON")
for file in sorted((ROOT/"database/migrations").glob("*.sql")):
 db.executescript(file.read_text(encoding="utf8"))
AT="2026-11-21T12:00:00.000Z"
DONE="2026-11-21T12:05:00.000Z"
LINK="https://g.page/r/Restaurante_A/review"
for t in ("a","b"):
 rid="rst_"+t
 db.execute("INSERT INTO restaurants(id,slug,name,status,created_at) VALUES(?,?,?,?,?)",(rid,rid,rid,"ACTIVE",AT))
 db.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)",("tbl_"+t,rid,"Mesa 1",AT))
 db.execute("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)",("occ_"+t,rid,"tbl_"+t,AT))
for tag,t,cid in (("tag_a1","a","cli_a1"),("tag_a2","a","cli_a2"),("tag_b","b","cli_b")):
 rid="rst_"+t
 db.execute("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)",
            (tag,rid,"tbl_"+t,"public_"+tag+"_abcdefghijklmnopqrstuv",AT))
 db.execute("INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at,nfc_tag_id,tag_access_epoch) VALUES(?,?,?,?,1,?,?,1)",
            (cid,rid,"occ_"+t,"digest_"+cid,AT,tag))
db.execute("INSERT INTO restaurant_google_review_settings(restaurant_id,enabled,review_url,version,updated_at) VALUES(?,1,?,1,?)",
           ("rst_a",LINK,AT))
for req,t,typ in (("req_bill_a","a","BILL"),("req_wait_a","a","WAITER"),("req_wait_b","b","WAITER")):
 db.execute("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",
            (req,"rst_"+t,"occ_"+t,typ,"PENDING","2026-11",AT))
for req,cid in (("req_bill_a","cli_a1"),("req_wait_a","cli_a2")):
 db.execute("INSERT INTO request_participants(restaurant_id,request_id,client_session_id,joined_at) VALUES(?,?,?,?)",
            ("rst_a",req,cid,AT))
for req,t,item,status in (("q_water_a","a","Água","PENDING"),("q_ice_a","a","Gelo","ATTENDED"),("q_water_b","b","Água","PENDING")):
 db.execute("INSERT INTO quick_requests(id,restaurant_id,table_session_id,item_id,item_label,status,retention_month,created_at,completed_at) VALUES(?,?,?,?,?,?,?,?,?)",
            (req,"rst_"+t,"occ_"+t,"qi_water" if item=="Água" else "qi_ice",item,status,"2026-11",AT,AT if status=="ATTENDED" else None))

def own(cid,t):
 return [r["type"] for r in db.execute(own_sql,(cid,"rst_"+t))]
def after(digest,tag):
 return db.execute(after_sql,(digest,"public_"+tag+"_abcdefghijklmnopqrstuv")).fetchone()
assert own("cli_a1","a")==["BILL"]
assert own("cli_a2","a")==["WAITER"]
assert own("cli_b","b")==[]
assert after("digest_cli_a1","tag_a1")["bill_attended"]==0
assert after("digest_cli_a1","tag_b") is None
urls_before=[tuple(r) for r in db.execute("SELECT id,public_tag_id,access_epoch FROM nfc_tags ORDER BY id")]

with db:
 assert db.execute(sql_attend,(DONE,"operator_a","req_bill_a","rst_a")).rowcount==1
 assert db.execute(sql_wait,(DONE,"occ_a","rst_a","req_bill_a","req_bill_a","operator_a",DONE)).rowcount==1
 assert db.execute(sql_log_wait,(DONE,"BILL_COMPLETED","occ_a","rst_a","req_bill_a",DONE)).rowcount==1
 assert db.execute(sql_quick,(DONE,"occ_a","rst_a","req_bill_a","operator_a",DONE)).rowcount==1
 assert db.execute(sql_log_quick,(DONE,"BILL_COMPLETED","occ_a","rst_a",DONE)).rowcount==1
 assert db.execute(sql_close,(DONE,"occ_a","rst_a","req_bill_a","operator_a",DONE)).rowcount==1
 assert db.execute(sql_revoke,(DONE,"occ_a","rst_a","occ_a",DONE)).rowcount==2

def state(table,key):
 return db.execute("SELECT status FROM "+table+" WHERE id=?",(key,)).fetchone()[0]
assert state("service_requests","req_bill_a")=="ATTENDED"
assert state("service_requests","req_wait_a")=="CLOSED"
assert state("service_requests","req_wait_b")=="PENDING"
assert state("quick_requests","q_water_a")=="CLOSED"
assert state("quick_requests","q_ice_a")=="ATTENDED"
assert state("quick_requests","q_water_b")=="PENDING"
assert db.execute("SELECT count(*) FROM request_events WHERE request_id='req_wait_a' AND action='CLOSED'").fetchone()[0]==1
assert db.execute("SELECT count(*) FROM quick_request_events WHERE request_id='q_water_a' AND action='CLOSED'").fetchone()[0]==1
assert db.execute("SELECT count(*) FROM client_sessions WHERE restaurant_id='rst_a' AND revoked_at=?",(DONE,)).fetchone()[0]==2
assert db.execute("SELECT count(*) FROM client_sessions WHERE restaurant_id='rst_b' AND revoked_at IS NULL").fetchone()[0]==1
assert db.execute("SELECT close_reason FROM table_sessions WHERE id='occ_a'").fetchone()[0]=="BILL_COMPLETED"
assert db.execute(sql_attend,(DONE,"operator_other","req_bill_a","rst_a")).rowcount==0

row=after("digest_cli_a1","tag_a1")
assert row is not None and row["bill_attended"]==1 and row["review_url"]==LINK
assert row["closed_at"]==DONE and row["revoked_at"]==DONE
assert after("digest_cli_b","tag_b")["review_url"] is None
db.execute("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)",
           ("occ_a_new","rst_a","tbl_a","2026-11-21T12:10:00.000Z"))
db.execute("INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at,nfc_tag_id,tag_access_epoch) VALUES(?,?,?,?,1,?,?,1)",
           ("cli_new","rst_a","occ_a_new","digest_new",DONE,"tag_a1"))
assert own("cli_new","a")==[]
fresh=after("digest_new","tag_a1")
assert fresh is not None and fresh["closed_at"] is None and fresh["bill_attended"]==0
assert urls_before==[tuple(r) for r in db.execute("SELECT id,public_tag_id,access_epoch FROM nfc_tags ORDER BY id")]
assert db.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
assert not db.execute("PRAGMA foreign_key_check").fetchall()
print("3.8-D PASS: conta+garçom+rápidos, participação, Google, isolamento e NFC; SQLite local.")
print("E2E navegador/Cloudflare: NÃO EXECUTADO.")
