"""P1.1: escopo de pendencia WAITER compartilhada, sem exposicao de participantes.

Usa as migracoes reais e extrai SELECTs da API Worker; somente SQLite local.
Nao e E2E Cloudflare/HTTP.
"""
import re
import sqlite3
from pathlib import Path

ROOT=Path(__file__).resolve().parents[3]
SOURCE=(ROOT/"services/api/src/index.ts").read_text(encoding="utf-8")
MATCH=re.search(
    r"const waiter=await one\(db,`([^`]+)`,\s*client\.restaurant_id,client\.table_session_id\);",
    SOURCE, re.S)
assert MATCH,"Consulta agregada de garcom por tenant/ocupacao ausente"
PENDING_SQL=MATCH.group(1)
assert "restaurant_id=?" in PENDING_SQL and "table_session_id=?" in PENDING_SQL
assert "type='WAITER'" in PENDING_SQL and "status='PENDING'" in PENDING_SQL
assert "client_session_id" not in PENDING_SQL, "Aviso compartilhado nao depende de participante"
assert "SELECT 1" in PENDING_SQL, "API nao deve expor ID ou dados de terceiros"

MATCH_ROWS=re.search(
    r"const rows=await all\(db,`(SELECT r\.id,r\.type,r\.status[^`]+)`,client\.id,client\.restaurant_id\);",
    SOURCE,re.S)
assert MATCH_ROWS,"Consulta historica individual nao encontrada"
PERSONAL_SQL=MATCH_ROWS.group(1)

db=sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
for migration in sorted((ROOT/"database/migrations").glob("*.sql")):
    db.executescript(migration.read_text(encoding="utf-8"))
AT="2026-11-20T12:00:00Z"
for rid in ("rst_a","rst_b"):
    db.execute("INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)",(rid,rid,rid,AT))
for tid,rid in (("tbl_a","rst_a"),("tbl_a2","rst_a"),("tbl_b","rst_b")):
    db.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)",(tid,rid,tid,AT))
    db.execute("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)",
               ("nfc_"+tid,rid,tid,"tag-"+tid*5,AT))
    db.execute("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)",
               ("occ_"+tid,rid,tid,AT))
for cid,rid,occ in (("cli_a1","rst_a","occ_tbl_a"),("cli_a2","rst_a","occ_tbl_a"),
                     ("cli_other_table","rst_a","occ_tbl_a2"),("cli_other_tenant","rst_b","occ_tbl_b")):
    db.execute("INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at) VALUES(?,?,?,?,1,?)",
               (cid,rid,occ,"digest-"+cid,AT))
def waiter(rid,occ):
    return db.execute(PENDING_SQL,(rid,occ)).fetchone() is not None
def personal(cid,rid):
    return db.execute(PERSONAL_SQL,(cid,rid)).fetchall()
def insert_request(rid,occ,request_id,typ="WAITER"):
    return db.execute(
      "INSERT OR IGNORE INTO service_requests(id,restaurant_id,table_session_id,type,retention_month,created_at) VALUES(?,?,?,?,?,?)",
      (request_id,rid,occ,typ,"2026-11",AT)).rowcount

assert not waiter("rst_a","occ_tbl_a")
assert insert_request("rst_a","occ_tbl_a","req_waiter_a")==1
assert insert_request("rst_a","occ_tbl_a","req_duplicate")==0
db.execute("INSERT INTO request_participants(restaurant_id,request_id,client_session_id,joined_at) VALUES('rst_a','req_waiter_a','cli_a1',?)",(AT,))
assert waiter("rst_a","occ_tbl_a")
assert not waiter("rst_a","occ_tbl_a2")
assert not waiter("rst_b","occ_tbl_b")
assert not personal("cli_a2","rst_a"),"Outra tag deve ver somente a pendencia agregada, nao IDs pessoais"
assert len(personal("cli_a1","rst_a"))==1
assert not personal("cli_other_tenant","rst_b")
db.execute("INSERT INTO request_participants(restaurant_id,request_id,client_session_id,joined_at) VALUES('rst_a','req_waiter_a','cli_a2',?)",(AT,))
assert db.execute("SELECT count(*) FROM service_requests WHERE restaurant_id='rst_a' AND table_session_id='occ_tbl_a' AND type='WAITER' AND status='PENDING'").fetchone()[0]==1
assert len(personal("cli_a2","rst_a"))==1
# Contas continuam separadas do garcom e preservam a prioridade ja definida.
assert insert_request("rst_a","occ_tbl_a","req_bill","BILL")==1
db.execute("UPDATE service_requests SET status='ATTENDED',completed_at=? WHERE id='req_waiter_a'",(AT,))
assert not waiter("rst_a","occ_tbl_a")
assert insert_request("rst_a","occ_tbl_a","req_waiter_new")==1
assert waiter("rst_a","occ_tbl_a")
assert not db.execute("PRAGMA foreign_key_check").fetchall()
assert db.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
print("P1.1 WAITER: PASS — deduplicacao, aviso por ocupacao, isolamento e privacidade local.")
print("LIMITACAO: nao houve teste HTTP/autenticacao, Cloudflare D1 remoto ou dois celulares.")
