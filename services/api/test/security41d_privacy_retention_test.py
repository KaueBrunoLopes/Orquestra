"""4.1-D: SQL real de expurgo incremental, somente SQLite descartável.

Aprova limpeza após expurgo de chamados e preservação de pendências, tag
permanente, visitas recentes e isolamento de restaurantes. Nunca acessa D1 remoto.
"""
import re
import sqlite3
from pathlib import Path

ROOT=Path(__file__).resolve().parents[3]
SOURCE=(ROOT/"services/api/src/privacyRetention.ts").read_text(encoding="utf-8")
API=(ROOT/"services/api/src/index.ts").read_text(encoding="utf-8")
assert "await cleanupInactiveSessions(db);" in API
assert API.index("await cleanupInactiveSessions(db);")>API.index("DELETE FROM quick_requests WHERE id=?")
assert "maxRowsPerTask:100" in SOURCE

def query(name):
    match=re.search(r"name:'"+re.escape(name)+r"',\s*sql:(.*?),\s*args:",SOURCE,re.S)
    assert match is not None,"Tarefa não encontrada: "+name
    parts=re.findall(r"'([^']*)'",match.group(1))
    assert len(parts)>=2,name
    result="".join(parts)
    assert "LIMIT )" in result, "Limite da tarefa deixou de ser dinâmico: "+name
    return result.replace("LIMIT )","LIMIT 100)")

SQL={name:query(name) for name in (
    "expired_operator_sessions","expired_admin_sessions",
    "consumed_recovery_codes","inactive_guest_sessions","closed_table_occupancies"
)}
assert all("LIMIT 100" in q for q in SQL.values())

db=sqlite3.connect(":memory:")
db.row_factory=sqlite3.Row
db.execute("PRAGMA foreign_keys=ON")
for f in sorted((ROOT/"database/migrations").glob("*.sql")):
    db.executescript(f.read_text(encoding="utf-8"))

NOW="2026-11-21T15:00:00.000Z"
OLD="2026-05-01T00:00:00.000Z"
RECENT="2026-11-20T15:00:00.000Z"
FUTURE="2027-01-01T00:00:00.000Z"
C30="2026-10-22T15:00:00.000Z"
C90="2026-08-23T15:00:00.000Z"

for t in ("a","b"):
    db.execute("INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)",
               ("rst_"+t,"rest-"+t,t.upper(),OLD))
    db.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)",
               ("tbl_"+t,"rst_"+t,"Mesa 1",OLD))
    db.execute("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)",
               ("tag_"+t,"rst_"+t,"tbl_"+t,"tag-"+t+"-abcdefghijklmnopqrstuvwxyz012345",OLD))
    db.execute("INSERT INTO restaurant_accounts(id,restaurant_id,password_hash) VALUES(?,?,?)",
               ("acc_"+t,"rst_"+t,"hash-placeholder"))
    db.execute("INSERT INTO auth_sessions(id,restaurant_id,account_id,token_digest,created_at,expires_at,last_seen_at,revoked_at) VALUES(?,?,?,?,?,?,?,?)",
               ("operator-old-"+t,"rst_"+t,"acc_"+t,"d-op-old-"+t,OLD,OLD,OLD,OLD))
    db.execute("INSERT INTO auth_sessions(id,restaurant_id,account_id,token_digest,created_at,expires_at,last_seen_at) VALUES(?,?,?,?,?,?,?)",
               ("operator-current-"+t,"rst_"+t,"acc_"+t,"d-op-current-"+t,RECENT,FUTURE,RECENT))
for occ,t,closed in (
    ("occ_a_old","a",OLD),("occ_a_recent","a",RECENT),("occ_a_live","a",None),
    ("occ_b_live","b",None)
):
    db.execute("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at,closed_at) VALUES(?,?,?,?,?)",
               (occ,"rst_"+t,"tbl_"+t,OLD,closed))
for sid,t,occ,revoked in (
    ("guest_a_old","a","occ_a_old",OLD),
    ("guest_a_recent","a","occ_a_recent",RECENT),
    ("guest_a_live","a","occ_a_live",None),
    ("guest_b_live","b","occ_b_live",None)
):
    db.execute("INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at,revoked_at) VALUES(?,?,?,?,1,?,?)",
               (sid,"rst_"+t,occ,"digest-"+sid,OLD,revoked))
db.execute("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at,completed_at) VALUES(?,?,?,?,?,?,?,?)",
           ("req_old","rst_a","occ_a_old","WAITER","ATTENDED","2026-05",OLD,OLD))
db.execute("INSERT INTO request_participants(restaurant_id,request_id,client_session_id,joined_at) VALUES(?,?,?,?)",
           ("rst_a","req_old","guest_a_old",OLD))
db.execute("INSERT INTO request_events(id,restaurant_id,request_id,action,occurred_at,actor_type) VALUES(?,?,?,?,?,?)",
           ("event_old","rst_a","req_old","ATTENDED",OLD,"SYSTEM"))
db.execute("INSERT INTO quick_requests(id,restaurant_id,table_session_id,item_id,item_label,status,retention_month,created_at,completed_at) VALUES(?,?,?,?,?,?,?,?,?)",
           ("quick_old","rst_a","occ_a_old","qi_water","Água","ATTENDED","2026-05",OLD,OLD))
db.execute("INSERT INTO quick_request_participants(restaurant_id,request_id,client_session_id,joined_at) VALUES(?,?,?,?)",
           ("rst_a","quick_old","guest_a_old",OLD))
db.execute("INSERT INTO quick_request_events(id,restaurant_id,request_id,action,occurred_at,actor_type) VALUES(?,?,?,?,?,?)",
           ("qevent_old","rst_a","quick_old","ATTENDED",OLD,"SYSTEM"))
db.execute("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",
           ("req_pending","rst_a","occ_a_live","WAITER","PENDING","2026-05",OLD))
db.execute("INSERT INTO request_participants(restaurant_id,request_id,client_session_id,joined_at) VALUES(?,?,?,?)",
           ("rst_a","req_pending","guest_a_live",OLD))

for i in range(105):
    db.execute("INSERT INTO admin_accounts(id,email_normalized,password_hash,totp_secret_enc,created_at) VALUES(?,?,?,?,?)",
               ("adm"+str(i),"a"+str(i)+"@example.invalid","hash-placeholder","secret-fake",OLD))
    db.execute("INSERT INTO admin_sessions(id,admin_id,token_digest,expires_at,revoked_at,mfa_verified) VALUES(?,?,?,?,?,0)",
               ("as-old-"+str(i),"adm"+str(i),"d-admin-"+str(i),OLD,OLD))
db.execute("INSERT INTO admin_sessions(id,admin_id,token_digest,expires_at,mfa_verified) VALUES(?,?,?,?,0)",
           ("as-new","adm0","d-admin-new",FUTURE))
db.execute("INSERT INTO admin_recovery_codes(admin_id,code_digest,used_at) VALUES(?,?,?)",
           ("adm0","used-old",OLD))
db.execute("INSERT INTO admin_recovery_codes(admin_id,code_digest) VALUES(?,?)",
           ("adm0","unused-kept"))
db.execute("INSERT INTO admin_recovery_codes(admin_id,code_digest,used_at) VALUES(?,?,?)",
           ("adm0","used-recent",RECENT))

tags_before=[tuple(row) for row in db.execute("SELECT id,public_tag_id FROM nfc_tags ORDER BY id")]
def count(table,where="1=1"):
    return db.execute("SELECT count(*) FROM "+table+" WHERE "+where).fetchone()[0]
def cleanup():
    with db:
        db.execute(SQL["expired_operator_sessions"],(C30,C30))
        db.execute(SQL["expired_admin_sessions"],(C30,C30))
        db.execute(SQL["consumed_recovery_codes"],(C30,))
        db.execute(SQL["inactive_guest_sessions"],(C30,C30))
        db.execute(SQL["closed_table_occupancies"],(C90,))

# Proteção: enquanto participantes ainda referenciam a sessão, não descartar.
cleanup()
assert count("client_sessions","id='guest_a_old'")==1
assert count("table_sessions","id='occ_a_old'")==1
assert count("admin_sessions","id LIKE 'as-old-%'")==5,"primeiro ciclo deve apagar apenas 100 de 105"
assert count("admin_sessions","id='as-new'")==1
assert count("admin_recovery_codes","code_digest='used-old'")==0
assert count("admin_recovery_codes","code_digest='unused-kept'")==1
assert count("admin_recovery_codes","code_digest='used-recent'")==1
assert count("auth_sessions","id='operator-current-a'")==1

# O cron existente elimina solicitações finalizadas antigas e dependências
# em cascata; só então a limpeza de sessões/ocupações se torna elegível.
delete_request=re.search(r"DELETE FROM service_requests WHERE id=\? AND restaurant_id=\? AND status<>'PENDING' AND retention_month<\?",API)
delete_quick=re.search(r"DELETE FROM quick_requests WHERE id=\? AND restaurant_id=\? AND status<>'PENDING' AND retention_month<\?",API)
assert delete_request and delete_quick
db.execute(delete_request.group(0),("req_old","rst_a","2026-11"))
db.execute(delete_quick.group(0),("quick_old","rst_a","2026-11"))
assert count("request_events","id='event_old'")==0
assert count("quick_request_events","id='qevent_old'")==0
assert count("request_participants","request_id='req_old'")==0
assert count("quick_request_participants","request_id='quick_old'")==0
cleanup()
assert count("client_sessions","id='guest_a_old'")==0
assert count("table_sessions","id='occ_a_old'")==0
assert count("admin_sessions","id LIKE 'as-old-%'")==0
assert count("client_sessions","id='guest_a_recent'")==1
assert count("table_sessions","id='occ_a_recent'")==1
assert count("service_requests","id='req_pending'")==1
assert count("table_sessions","id='occ_a_live'")==1
assert count("client_sessions","id='guest_a_live'")==1
assert count("table_sessions","id='occ_b_live'")==1
assert count("client_sessions","id='guest_b_live'")==1
assert count("auth_sessions","id='operator-current-b'")==1
assert tags_before==[tuple(row) for row in db.execute("SELECT id,public_tag_id FROM nfc_tags ORDER BY id")]
assert db.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
assert not db.execute("PRAGMA foreign_key_check").fetchall()
print("4.1-D PASS: limpeza incremental e segura, dependências respeitadas, tokens e tags permanentes preservados.")
print("ESCOPO: SQL do Worker/migrations em SQLite descartável, sem D1 remoto, sem validar backups.")
