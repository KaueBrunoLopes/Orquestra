"""CR-01: isolamento multi-restaurante com SQL REAL extraido do Worker.
Usa somente SQLite em memoria + migracoes versionadas. Nao acessa D1 remoto.
Nao e um teste HTTP ponta a ponta, nem substitui revisao do runtime Cloudflare.
"""
from pathlib import Path
import re
import sqlite3

ROOT = Path(__file__).resolve().parents[3]
SOURCE = (ROOT / "services/api/src/index.ts").read_text(encoding="utf-8")
AT = "2026-11-20T12:00:00Z"
LATER = "2027-11-20T12:00:00Z"

def extract(pattern, name):
    match = re.search(pattern, SOURCE, re.S)
    assert match is not None, f"Query do Worker nao encontrada ou mudou: {name}"
    sql = match.group(1)
    assert "?" in sql, f"Query de {name} perdeu parametrizacao"
    return sql

# Cada consulta abaixo vem literalmente da implementacao — nao de uma copia mantida a mao.
DASH_TABLES = extract(r"const tables=await all\(db,`([^`]+)`,auth\.restaurant_id\)", "dashboard tables")
DASH_REQUESTS = extract(r"const requests=await all\(db,`([^`]+)`,auth\.restaurant_id\)", "dashboard requests")
CLIENT_REQUESTS = extract(r"const rows=await all\(db,`([^`]+)`,client\.id,client\.restaurant_id\)", "client requests")
AUTH_TAG = extract(r"const tag=await one\(db,`([^`]+)`,publicTagId,row\.table_id,row\.restaurant_id\)", "client tag authorization")
COMPLETE_LOOKUP = extract(r"const request=await one\(db,`([^`]+)`,matched\[1\],auth\.restaurant_id\)", "complete request lookup")
COMPLETE_WRITE = extract(r"const operations:Prepared\[\]=\[db\.prepare\(`([^`]+)`\)\.bind\(at,auth\.id,request\.id,auth\.restaurant_id\)", "complete request write")
HISTORY = extract(r"const standardRows=await all\(db,`([^`]+)`,auth\.restaurant_id,month\)", "history and CSV")
QUICK_HISTORY = extract(r"const quickRows=await all\(db,`([^`]+)`,auth\.restaurant_id,month\)", "quick history and CSV")
QUICK_DASH = extract(r"const quickPending=await all\(db,`([^`]+)`,auth\.restaurant_id\)", "quick dashboard")
RELEASE_LOOKUP = extract(r"const at=now\(\);const row=await one\(db,'([^']+)',matched\[1\],auth\.restaurant_id\)", "release table lookup")
SESSIONS = extract(r"sessions:await all\(db,'([^']+)',auth\.restaurant_id,now\(\)\)", "restaurant sessions")
REVOKE_SESSION = extract(r"db\.prepare\('([^']+)'\)\.bind\(at,target,auth\.restaurant_id,at\)", "revoke restaurant session")
SETTINGS = extract(r"const settings=await one\(db,'([^']+)',auth\.restaurant_id\)", "settings")

db = sqlite3.connect(":memory:")
db.row_factory = sqlite3.Row
db.execute("PRAGMA foreign_keys=ON")
for migration in sorted((ROOT / "database/migrations").glob("*.sql")):
    db.executescript(migration.read_text(encoding="utf-8"))

for rid, slug in (("rst_a", "rest-a"), ("rst_b", "rest-b")):
    db.execute("INSERT INTO restaurants(id,slug,name,status,created_at) VALUES(?,?,?,'ACTIVE',?)",
               (rid, slug, slug, AT))

for table, restaurant, label in (("tbl_a1","rst_a","A-01"), ("tbl_a2","rst_a","A-02"), ("tbl_b1","rst_b","B-01")):
    db.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)",
               (table, restaurant, label, AT))

for tag, restaurant, table, token in (
    ("nfc_a1","rst_a","tbl_a1","tag-a-aaaaaaaaaaaaaaaaaaaaaaaaa"),
    ("nfc_b1","rst_b","tbl_b1","tag-b-bbbbbbbbbbbbbbbbbbbbbbbbb")):
    db.execute("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)",
               (tag, restaurant, table, token, AT))

for occ, restaurant, table in (
    ("occ_a1","rst_a","tbl_a1"),("occ_a2","rst_a","tbl_a2"),("occ_b1","rst_b","tbl_b1")):
    db.execute("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)",
               (occ, restaurant, table, AT))

for cli, restaurant, occ in (
    ("cli_a_owner","rst_a","occ_a1"),("cli_a_other","rst_a","occ_a1"),
    ("cli_a_second","rst_a","occ_a2"),("cli_b","rst_b","occ_b1")):
    db.execute("INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at) VALUES(?,?,?,?,1,?)",
               (cli, restaurant, occ, "sha-"+cli, AT))

for request, restaurant, occ, typ, status in (
    ("req_a1","rst_a","occ_a1","WAITER","PENDING"),
    ("req_a2","rst_a","occ_a2","BILL","ATTENDED"),
    ("req_b1","rst_b","occ_b1","WAITER","PENDING")):
    db.execute("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at,completed_at) VALUES(?,?,?,?,?,'2026-11',?,?)",
               (request, restaurant, occ, typ, status, AT, AT if status=="ATTENDED" else None))

for restaurant, request, cli in (("rst_a","req_a1","cli_a_owner"),("rst_a","req_a2","cli_a_second"),("rst_b","req_b1","cli_b")):
    db.execute("INSERT INTO request_participants(restaurant_id,request_id,client_session_id,joined_at) VALUES(?,?,?,?)",
               (restaurant, request, cli, AT))

for restaurant, account, session in (("rst_a","acc_a","rs_a"),("rst_b","acc_b","rs_b")):
    db.execute("INSERT INTO restaurant_accounts(id,restaurant_id,password_hash) VALUES(?,?,?)", (account,restaurant,"hash-test"))
    db.execute("INSERT INTO auth_sessions(id,restaurant_id,account_id,token_digest,created_at,expires_at,last_seen_at) VALUES(?,?,?,?,?,?,?)",
               (session,restaurant,account,"session-"+session,AT,LATER,AT))

for restaurant, sound in (("rst_a","classic"),("rst_b","soft")):
    db.execute("INSERT INTO restaurant_settings(restaurant_id,sound_enabled,sound_id,updated_at) VALUES(?,?,?,?)",
               (restaurant,1,sound,AT))

def values(sql, params, col):
    return [row[col] for row in db.execute(sql, params).fetchall()]

# Dashboard: tabelas e fila nao vazam entre restaurantes.
assert set(values(DASH_TABLES,("rst_a",),"id")) == {"tbl_a1","tbl_a2"}
assert set(values(DASH_TABLES,("rst_b",),"id")) == {"tbl_b1"}
assert set(values(DASH_REQUESTS,("rst_a",),"id")) == {"req_a1"}
assert set(values(DASH_REQUESTS,("rst_b",),"id")) == {"req_b1"}

# Um participante nao le chamados de outra mesa, outro participante ou outro tenant.
assert values(CLIENT_REQUESTS,("cli_a_owner","rst_a"),"id") == ["req_a1"]
assert values(CLIENT_REQUESTS,("cli_a_other","rst_a"),"id") == []
assert values(CLIENT_REQUESTS,("cli_a_owner","rst_b"),"id") == []
assert values(CLIENT_REQUESTS,("cli_b","rst_b"),"id") == ["req_b1"]
assert values(CLIENT_REQUESTS,("cli_b","rst_a"),"id") == []

# Consultas rápidas integradas não podem enxergar outro tenant, mesmo com mesmo item_id.
for qid,rest,occ,status in (
    ("qreq_a1","rst_a","occ_a1","ATTENDED"),("qreq_b1","rst_b","occ_b1","PENDING")
):
 db.execute("INSERT INTO quick_requests(id,restaurant_id,table_session_id,item_id,item_label,status,retention_month,created_at,completed_at) VALUES(?,?,?,?,?,?,?,?,?)",
            (qid,rest,occ,"qi_water","Água",status,"2026-11",AT,AT if status=="ATTENDED" else None))
assert values(QUICK_HISTORY,("rst_a","2026-11"),"id_chamado")==["qreq_a1"]
assert values(QUICK_HISTORY,("rst_b","2026-11"),"id_chamado")==[]
assert values(QUICK_DASH,("rst_a",),"id")==[]
assert values(QUICK_DASH,("rst_b",),"id")==["qreq_b1"]

# Uma tag de B nao autoriza cookie de A nem vice-versa.
assert values(AUTH_TAG,("tag-a-aaaaaaaaaaaaaaaaaaaaaaaaa","tbl_a1","rst_a"),"id") == ["nfc_a1"]
assert values(AUTH_TAG,("tag-b-bbbbbbbbbbbbbbbbbbbbbbbbb","tbl_a1","rst_a"),"id") == []
assert values(AUTH_TAG,("tag-a-aaaaaaaaaaaaaaaaaaaaaaaaa","tbl_b1","rst_b"),"id") == []

# Conclusao de chamado: conhecimento do ID estrangeiro nao basta para autorizar.
assert values(COMPLETE_LOOKUP,("req_b1","rst_a"),"id") == []
assert values(COMPLETE_LOOKUP,("req_a1","rst_a"),"id") == ["req_a1"]
affected = db.execute(COMPLETE_WRITE, (AT,"rs_a","req_b1","rst_a")).rowcount
assert affected == 0
assert values("SELECT status FROM service_requests WHERE id=?",("req_b1",),"status") == ["PENDING"]

# Liberacao de mesa, historico/CSV, configuracoes, dispositivos e revogacoes.
assert values(RELEASE_LOOKUP,("tbl_b1","rst_a"),"id") == []
assert values(RELEASE_LOOKUP,("tbl_a1","rst_a"),"id") == ["tbl_a1"]
assert values(HISTORY,("rst_a","2026-11"),"id_chamado") == ["req_a2"]
assert values(HISTORY,("rst_b","2026-11"),"id_chamado") == []
assert values(QUICK_HISTORY,("rst_a","2026-11"),"id_chamado") == ["qreq_a1"]
assert values(QUICK_DASH,("rst_a",),"id") == []
assert values(SETTINGS,("rst_a",),"sound_id") == ["classic"]
assert values(SETTINGS,("rst_b",),"sound_id") == ["soft"]
assert values(SESSIONS,("rst_a",AT),"id") == ["rs_a"]
assert values(SESSIONS,("rst_b",AT),"id") == ["rs_b"]
affected = db.execute(REVOKE_SESSION, (AT,"rs_b","rst_a",AT)).rowcount
assert affected == 0
assert values("SELECT revoked_at FROM auth_sessions WHERE id=?",("rs_b",),"revoked_at") == [None]

# FKs compostas impedem vincular uma chamada de A a participante de B.
for statement, params in (
    ("INSERT INTO request_participants(restaurant_id,request_id,client_session_id,joined_at) VALUES(?,?,?,?)",
     ("rst_a","req_a1","cli_b",AT)),
    ("INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at) VALUES(?,?,?,?,1,?)",
     ("cli_fake","rst_b","occ_a1","sha-fake",AT)),
):
    try:
        db.execute(statement, params)
        raise AssertionError("FK deveria impedir vinculo entre restaurantes")
    except sqlite3.IntegrityError:
        pass

db.close()
print("CR-01: PASS — consultas reais de dashboard, clientes, historico, mutacoes, sessao e FK isolam tenants em SQLite.")
print("LIMITACAO: E2E HTTP/Cloudflare real ainda nao executado; WebSocket possui teste dedicado hub.test.ts.")
