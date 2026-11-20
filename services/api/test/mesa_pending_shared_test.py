"""P1.1/P1.2: escopo de pendencias WAITER e BILL por ocupacao, sem expor participantes.

Usa as migracoes reais e extrai SELECTs da API Worker; somente SQLite local.
Nao e E2E Cloudflare/HTTP.
"""
import re
import sqlite3
from pathlib import Path

ROOT=Path(__file__).resolve().parents[3]
SOURCE=(ROOT/"services/api/src/index.ts").read_text(encoding="utf-8")
MATCH=re.search(
    r"const pending=await all\(db,`([^`]+)`,\s*client\.restaurant_id,client\.table_session_id\);",
    SOURCE, re.S)
assert MATCH,"Consulta de pendencias por tipo/tenant/ocupacao ausente"
PENDING_SQL=MATCH.group(1)
assert "restaurant_id=?" in PENDING_SQL and "table_session_id=?" in PENDING_SQL
assert "type IN ('WAITER','BILL')" in PENDING_SQL and "status='PENDING'" in PENDING_SQL
assert "client_session_id" not in PENDING_SQL, "Aviso compartilhado nao depende de participante"
assert "SELECT type" in PENDING_SQL, "API so pode expor o tipo de chamado, nao dados de terceiros"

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
def pending(rid,occ):
    return {row[0] for row in db.execute(PENDING_SQL,(rid,occ)).fetchall()}
def personal(cid,rid):
    return db.execute(PERSONAL_SQL,(cid,rid)).fetchall()
def insert_request(rid,occ,request_id,typ="WAITER"):
    return db.execute(
      "INSERT OR IGNORE INTO service_requests(id,restaurant_id,table_session_id,type,retention_month,created_at) VALUES(?,?,?,?,?,?)",
      (request_id,rid,occ,typ,"2026-11",AT)).rowcount

assert pending("rst_a","occ_tbl_a")==set()
assert insert_request("rst_a","occ_tbl_a","req_waiter_a")==1
assert insert_request("rst_a","occ_tbl_a","req_duplicate")==0
db.execute("INSERT INTO request_participants(restaurant_id,request_id,client_session_id,joined_at) VALUES('rst_a','req_waiter_a','cli_a1',?)",(AT,))
assert pending("rst_a","occ_tbl_a")=={"WAITER"}
assert pending("rst_a","occ_tbl_a2")==set()
assert pending("rst_b","occ_tbl_b")==set()
assert not personal("cli_a2","rst_a"),"Outra tag so recebe status agregado, nao IDs de outros clientes"
assert len(personal("cli_a1","rst_a"))==1
assert not personal("cli_other_tenant","rst_b")
db.execute("INSERT INTO request_participants(restaurant_id,request_id,client_session_id,joined_at) VALUES('rst_a','req_waiter_a','cli_a2',?)",(AT,))
assert db.execute("SELECT count(*) FROM service_requests WHERE restaurant_id='rst_a' AND table_session_id='occ_tbl_a' AND type='WAITER' AND status='PENDING'").fetchone()[0]==1
assert len(personal("cli_a2","rst_a"))==1
# Conta independente do garcom; mesma regra de um pendente por tipo.
assert insert_request("rst_a","occ_tbl_a","req_bill","BILL")==1
assert insert_request("rst_a","occ_tbl_a","req_duplicate_bill","BILL")==0
assert pending("rst_a","occ_tbl_a")=={"WAITER","BILL"}
assert pending("rst_a","occ_tbl_a2")==set()
assert pending("rst_b","occ_tbl_b")==set()
# Ao atender garcom, conta permanece pendente; ao atender conta, nenhum tipo fica bloqueado.
db.execute("UPDATE service_requests SET status='ATTENDED',completed_at=? WHERE id='req_waiter_a'",(AT,))
assert pending("rst_a","occ_tbl_a")=={"BILL"}
assert insert_request("rst_a","occ_tbl_a","req_waiter_new")==1
assert pending("rst_a","occ_tbl_a")=={"WAITER","BILL"}
db.execute("UPDATE service_requests SET status='ATTENDED',completed_at=? WHERE id='req_bill'",(AT,))
assert pending("rst_a","occ_tbl_a")=={"WAITER"}
# Em producao, concluir BILL encerra a ocupacao e as pendencias restantes.
db.execute("UPDATE service_requests SET status='CLOSED',closed_at=?,close_reason='BILL_COMPLETED' WHERE table_session_id=? AND status='PENDING'",(AT,"occ_tbl_a"))
db.execute("UPDATE table_sessions SET closed_at=?,close_reason='BILL_COMPLETED' WHERE id=?",(AT,"occ_tbl_a"))
assert pending("rst_a","occ_tbl_a")==set()
db.execute("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES('occ_tbl_a_new','rst_a','tbl_a',?)",(AT,))
assert pending("rst_a","occ_tbl_a_new")==set()
assert insert_request("rst_a","occ_tbl_a_new","req_bill_next_visit","BILL")==1
assert pending("rst_a","occ_tbl_a_new")=={"BILL"}
assert not db.execute("PRAGMA foreign_key_check").fetchall()
assert db.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
print("P1.2 WAITER/BILL: PASS — bloqueio por tipo, pendencias independentes, deduplicacao, isolamento e privacidade.")
print("LIMITE: consulta SQL local, sem navegador de duas tags nem runtime Cloudflare.")
