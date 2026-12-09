"""Pacote 1 — testes de regras reais das queries Worker em SQLite isolado.

Cobertura: identificacao historica, tags independentes, epoch por tag,
substituicao definitiva, bloqueio/desativacao de mesa, suspensao de tenant.
Nao acessa D1 remoto nem faz deploy. Usa migrações e SQL da API real.
"""
from pathlib import Path
import re
import sqlite3

ROOT=Path(__file__).resolve().parents[3]
SOURCE=(ROOT/"services/api/src/index.ts").read_text(encoding="utf-8")
NOW="2026-11-20T12:00:00Z"
MONTH="2026-11"
TAG_A1="tag-aaaaaaaaaaaaaaaaaaaaaaaaaaaa"
TAG_A2="tag-bbbbbbbbbbbbbbbbbbbbbbbbbbbb"
TAG_B1="tag-cccccccccccccccccccccccccccc"

def extract(pattern,name):
    x=re.search(pattern,SOURCE,re.S)
    assert x, f"SQL real nao encontrado: {name}"
    return x.group(1)

def prepared_sql(prefix,name):
    # Consultas novas usam SQL entre aspas duplas, sem interpolacao.
    marker='"'+prefix
    start=SOURCE.find(marker)
    assert start>=0, f"SQL da API nao localizado: {name}"
    begin=start+1
    end=SOURCE.find('"',begin)
    return SOURCE[begin:end]

OPEN=extract(r"db\.prepare\(\`(INSERT OR IGNORE INTO table_sessions[^\`]+)\`\)\.bind\(occupancyId","open NFC")
NEW_CLIENT=extract(r"db\.prepare\(\`(INSERT INTO client_sessions[^\`]+)\`\)\.bind\(clientId","client-session vinculada")
GET_CLIENT=extract(r"const row=await one\(db,\`(SELECT cs\.\*[^\`]+)\`,await digest\(token\)\)","client authorization")
RENAME=prepared_sql("UPDATE tables SET label=? WHERE","rename")
BLOCK_TAG=prepared_sql("UPDATE nfc_tags SET status='BLOCKED',disabled_at=?,access_epoch","block tag")
UNBLOCK_TAG=prepared_sql("UPDATE nfc_tags SET status='ACTIVE',disabled_at=NULL","unblock tag")
RESET_TAG=prepared_sql("UPDATE nfc_tags SET access_epoch=access_epoch+1","reset tag")
REPLACE_TAG=prepared_sql("UPDATE nfc_tags SET status='BLOCKED',disabled_at=?,retired_at=?","retire tag")
ISSUE_REPLACEMENT=prepared_sql("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) SELECT","new tag")
BLOCK_TABLE=prepared_sql("UPDATE tables SET status='BLOCKED',access_epoch","block table")
UNBLOCK_TABLE=prepared_sql("UPDATE tables SET status='ACTIVE' WHERE","unblock table")
DISABLE_TABLE=prepared_sql("UPDATE tables SET status='BLOCKED',disabled_at=?","disable table")
ENABLE_TABLE=prepared_sql("UPDATE tables SET status='ACTIVE',disabled_at=NULL","enable table")
CLOSE_OCC=extract(r"db\.prepare\(\`(UPDATE table_sessions[^\`]+)\`\)\.bind\(at,reason,restaurantId,tableId\)","close occupancy")
CLOSE_REQUESTS=extract(r"db\.prepare\(\`(UPDATE service_requests[^\`]+)\`\)\.bind\(at,reason,restaurantId,restaurantId,tableId,at,reason\)","close pending requests")
REVOKE_CLIENTS=extract(r"db\.prepare\(\`(UPDATE client_sessions[^\`]+)\`\)\.bind\(at,restaurantId,restaurantId,tableId,at,reason\)","revoke table clients")
SUSP_RESTAURANT=prepared_sql("UPDATE restaurants SET name=?","suspend restaurant")
SUSP_OCC=prepared_sql("UPDATE table_sessions SET closed_at=?,close_reason='RESTAURANT_SUSPENDED'","close restaurant tables")
SUSP_REQUESTS=prepared_sql("UPDATE service_requests SET status='CLOSED',closed_at=?,close_reason='RESTAURANT_SUSPENDED'","close restaurant requests")
SUSP_CLIENTS=prepared_sql("UPDATE client_sessions SET revoked_at=? WHERE restaurant_id=?","suspend clients")
SUSP_STAFF=extract(r'db\.prepare\("(UPDATE auth_sessions SET revoked_at=\? WHERE restaurant_id=\? AND revoked_at IS NULL)"\)\.bind\(at,id\)',"suspend staff")

db=sqlite3.connect(":memory:")
db.row_factory=sqlite3.Row
db.execute("PRAGMA foreign_keys=ON")
for migration in sorted((ROOT/"database/migrations").glob("*.sql")):
    db.executescript(migration.read_text(encoding="utf-8"))
assert db.execute("PRAGMA integrity_check").fetchone()[0]=="ok"

for rid in ("rst_a","rst_b"):
    db.execute("INSERT INTO restaurants(id,slug,name,status,created_at) VALUES(?,?,?,'ACTIVE',?)",
               (rid,rid,rid,NOW))
    db.execute("INSERT INTO restaurant_event_counters(restaurant_id,last_version) VALUES(?,0)",(rid,))
for table,rid,label in (("tbl_a","rst_a","A01"),("tbl_a2","rst_a","A02"),("tbl_b","rst_b","B01")):
    db.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)",
               (table,rid,label,NOW))
for tag,rid,table,token in (("nfc_a1","rst_a","tbl_a",TAG_A1),
                             ("nfc_a2","rst_a","tbl_a",TAG_A2),
                             ("nfc_b1","rst_b","tbl_b",TAG_B1)):
    db.execute("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)",
               (tag,rid,table,token,NOW))

def one(sql,args=()):
    return db.execute(sql,args).fetchone()

def open_table(table,rid,token,occ):
    result=db.execute(OPEN,(occ,rid,table,NOW,table,token)).rowcount
    assert result==1
open_table("tbl_a","rst_a",TAG_A1,"occ_a")
open_table("tbl_b","rst_b",TAG_B1,"occ_b")

def client(cid,table,tag):
    result=db.execute(NEW_CLIENT,(cid,"sha-"+cid,NOW,table,tag)).rowcount
    assert result==1
client("cli_a1","tbl_a",TAG_A1)
client("cli_a2","tbl_a",TAG_A2)
client("cli_b1","tbl_b",TAG_B1)

db.execute("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at) VALUES('req_a','rst_a','occ_a','WAITER','PENDING',?,?)",(MONTH,NOW))
db.execute("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at) VALUES('req_b','rst_b','occ_b','BILL','PENDING',?,?)",(MONTH,NOW))
db.execute("INSERT INTO restaurant_accounts(id,restaurant_id,password_hash) VALUES('acc_a','rst_a','hash')")
db.execute("INSERT INTO restaurant_accounts(id,restaurant_id,password_hash) VALUES('acc_b','rst_b','hash')")
db.execute("INSERT INTO auth_sessions(id,restaurant_id,account_id,token_digest,created_at,expires_at,last_seen_at) VALUES('auth_a','rst_a','acc_a','sha-auth-a',?,?,?)",(NOW,"2026-11-21T12:00:00Z",NOW))
db.execute("INSERT INTO auth_sessions(id,restaurant_id,account_id,token_digest,created_at,expires_at,last_seen_at) VALUES('auth_b','rst_b','acc_b','sha-auth-b',?,?,?)",(NOW,"2026-11-21T12:00:00Z",NOW))
db.commit()

# Renomear sem modificar o identificador interno, a URL ou o nome historico.
assert one("SELECT table_label_snapshot FROM table_sessions WHERE id='occ_a'")[0]=="A01"
original_url=one("SELECT public_tag_id FROM nfc_tags WHERE id='nfc_a1'")[0]
assert db.execute(RENAME,("A02","tbl_a","rst_a","rst_a","A02","tbl_a")).rowcount==0
assert db.execute(RENAME,("A10","tbl_a","rst_a","rst_a","A10","tbl_a")).rowcount==1
assert one("SELECT label FROM tables WHERE id='tbl_a'")[0]=="A10"
assert one("SELECT table_label_snapshot FROM table_sessions WHERE id='occ_a'")[0]=="A01"
assert one("SELECT public_tag_id FROM nfc_tags WHERE id='nfc_a1'")[0]==original_url

# Cada cliente pertence exatamente a uma tag. O bloqueio altera somente a tag A1.
a1=one(GET_CLIENT,("sha-cli_a1",))
a2=one(GET_CLIENT,("sha-cli_a2",))
assert a1["nfc_tag_id"]=="nfc_a1" and a2["nfc_tag_id"]=="nfc_a2"
assert a1["tag_access_epoch"]==1 and a2["tag_access_epoch"]==1
assert db.execute(BLOCK_TAG,(NOW,"nfc_a1","rst_a")).rowcount==1
assert tuple(one("SELECT status,access_epoch FROM nfc_tags WHERE id='nfc_a1'"))==("BLOCKED",2)
assert tuple(one("SELECT status,access_epoch FROM nfc_tags WHERE id='nfc_a2'"))==("ACTIVE",1)
assert one("SELECT status FROM tables WHERE id='tbl_a'")[0]=="ACTIVE"
blocked=one(GET_CLIENT,("sha-cli_a1",))
allowed=one(GET_CLIENT,("sha-cli_a2",))
assert blocked["session_tag_status"]=="BLOCKED"
assert allowed["session_tag_status"]=="ACTIVE"
assert allowed["tag_access_epoch"]==allowed["current_tag_epoch"]
assert db.execute(UNBLOCK_TAG,("nfc_a1","rst_a")).rowcount==1
old=one(GET_CLIENT,("sha-cli_a1",))
assert old["tag_access_epoch"]!=old["current_tag_epoch"], "Sessao anterior nao pode renascer"
assert db.execute(RESET_TAG,("nfc_a2","rst_a")).rowcount==1
old2=one(GET_CLIENT,("sha-cli_a2",))
assert old2["tag_access_epoch"]!=old2["current_tag_epoch"]
assert one("SELECT public_tag_id FROM nfc_tags WHERE id='nfc_a2'")[0]==TAG_A2

# Substituir A1 de forma definitiva; A2 permanece.
assert db.execute(REPLACE_TAG,(NOW,NOW,"nfc_a3","nfc_a1","rst_a")).rowcount==1
assert db.execute(ISSUE_REPLACEMENT,("nfc_a3","tag-dddddddddddddddddddddddddddd",NOW,"nfc_a1","rst_a",NOW,"nfc_a3")).rowcount==1
assert tuple(one("SELECT status,retired_at FROM nfc_tags WHERE id='nfc_a1'"))==("BLOCKED",NOW)
assert one("SELECT public_tag_id FROM nfc_tags WHERE id='nfc_a1'")[0]==TAG_A1
assert tuple(one("SELECT status,retired_at FROM nfc_tags WHERE id='nfc_a3'"))==("ACTIVE",None)
assert one("SELECT public_tag_id FROM nfc_tags WHERE id='nfc_a2'")[0]==TAG_A2
assert db.execute(UNBLOCK_TAG,("nfc_a1","rst_a")).rowcount==0

# Bloqueio global: encerra ocupacao e pendencias, sem alterar tags individuais.
db.execute(CLOSE_OCC,(NOW,"TABLE_BLOCKED","rst_a","tbl_a"))
db.execute(CLOSE_REQUESTS,(NOW,"TABLE_BLOCKED","rst_a","rst_a","tbl_a",NOW,"TABLE_BLOCKED"))
db.execute(REVOKE_CLIENTS,(NOW,"rst_a","rst_a","tbl_a",NOW,"TABLE_BLOCKED"))
assert db.execute(BLOCK_TABLE,("tbl_a","rst_a")).rowcount==1
assert one("SELECT status FROM service_requests WHERE id='req_a'")[0]=="CLOSED"
assert one("SELECT closed_at FROM table_sessions WHERE id='occ_a'")[0]==NOW
assert one("SELECT revoked_at FROM client_sessions WHERE id='cli_a2'")[0]==NOW
assert one("SELECT status FROM nfc_tags WHERE id='nfc_a2'")[0]=="ACTIVE"
assert db.execute(UNBLOCK_TABLE,("tbl_a","rst_a")).rowcount==1
assert one("SELECT closed_at FROM table_sessions WHERE id='occ_a'")[0]==NOW

# Desativacao distinta de bloqueio global: nenhuma exclusao, e ativar nao revive tags retiradas.
assert db.execute(DISABLE_TABLE,(NOW,"tbl_a","rst_a")).rowcount==1
assert tuple(one("SELECT status,disabled_at FROM tables WHERE id='tbl_a'"))==("BLOCKED",NOW)
assert db.execute(ENABLE_TABLE,("tbl_a","rst_a")).rowcount==1
assert tuple(one("SELECT status,disabled_at FROM tables WHERE id='tbl_a'"))==("ACTIVE",None)
assert one("SELECT retired_at FROM nfc_tags WHERE id='nfc_a1'")[0]==NOW
assert one("SELECT public_tag_id FROM nfc_tags WHERE id='nfc_a3'")[0]=="tag-dddddddddddddddddddddddddddd"

# Suspensao de rst_b: encerra todos os acessos daquela unidade, sem afetar rst_a.
assert db.execute(SUSP_RESTAURANT,("rst_b","SUSPENDED","America/Sao_Paulo",None,"AUTO",None,None,"#8B0F14","#F4EDE4","Como podemos ajudar?","Acesse nosso cardápio, chame o garçom ou peça a conta com facilidade.","rst_b")).rowcount==1
db.execute(SUSP_OCC,(NOW,"rst_b"))
db.execute(SUSP_REQUESTS,(NOW,"rst_b","rst_b",NOW))
db.execute(SUSP_CLIENTS,(NOW,"rst_b"))
db.execute(SUSP_STAFF,(NOW,"rst_b"))
assert one("SELECT status FROM restaurants WHERE id='rst_b'")[0]=="SUSPENDED"
assert one("SELECT status FROM service_requests WHERE id='req_b'")[0]=="CLOSED"
assert one("SELECT revoked_at FROM auth_sessions WHERE id='auth_b'")[0]==NOW
assert one("SELECT revoked_at FROM client_sessions WHERE id='cli_b1'")[0]==NOW
assert one("SELECT revoked_at FROM auth_sessions WHERE id='auth_a'")[0] is None
assert one("SELECT status FROM restaurants WHERE id='rst_a'")[0]=="ACTIVE"
assert one("SELECT status FROM nfc_tags WHERE id='nfc_b1'")[0]=="ACTIVE"
assert not db.execute("PRAGMA foreign_key_check").fetchall()
assert db.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
print("PACOTE 1: PASS — 6 fluxos, tenancy, tags independentes, historico e suspensao com SQL real.")
print("LIMITE: SQLite local nao substitui D1 remoto ou validacao HTTP/Cloudflare do painel.")
