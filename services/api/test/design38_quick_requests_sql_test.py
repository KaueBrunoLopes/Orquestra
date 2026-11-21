"""3.8-B: schema real D1 em SQLite descartável, dedupe, isolamento e vida da ocupação."""
import json
import sqlite3
from pathlib import Path
folder=Path(__file__).resolve().parents[3]/"database"/"migrations"
db=sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
for path in sorted(folder.glob("*.sql")):
 db.executescript(path.read_text(encoding="utf8"))

at="2026-11-20T22:00:00Z"
for tenant in ("rst_a","rst_b"):
 db.execute("INSERT INTO restaurants(id,slug,name,status,created_at) VALUES(?,?,?,?,?)",(tenant,tenant,tenant,"ACTIVE",at))
 db.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)",("tbl_"+tenant,tenant,"01",at))
 db.execute("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at,table_label_snapshot) VALUES(?,?,?,?,?)",
            ("occ_"+tenant,tenant,"tbl_"+tenant,at,"01"))
 db.execute("INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at) VALUES(?,?,?,?,?,?)",
            ("cli_"+tenant,tenant,"occ_"+tenant,"token_"+tenant,1,at))
 catalog=[{"id":"qi_water","label":"Água","enabled":True},{"id":"qi_ice","label":"Gelo","enabled":False}]
 db.execute("INSERT INTO restaurant_quick_catalog(restaurant_id,content_json,version,updated_at) VALUES(?,?,?,?)",
            (tenant,json.dumps(catalog,ensure_ascii=False),1,at))
db.execute("INSERT INTO quick_requests(id,restaurant_id,table_session_id,item_id,item_label,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",
 ("qreq_a1","rst_a","occ_rst_a","qi_water","Água","2026-11",at))
db.execute("INSERT INTO quick_request_participants(restaurant_id,request_id,client_session_id,joined_at) VALUES(?,?,?,?)",
 ("rst_a","qreq_a1","cli_rst_a",at))
try:
 db.execute("INSERT INTO quick_requests(id,restaurant_id,table_session_id,item_id,item_label,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",
 ("qreq_a2","rst_a","occ_rst_a","qi_water","Água","2026-11",at))
except sqlite3.IntegrityError:
 pass
else:
 raise AssertionError("Duplicação pendente de mesmo item na ocupação foi aceita.")
db.execute("INSERT INTO quick_requests(id,restaurant_id,table_session_id,item_id,item_label,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",
 ("qreq_a3","rst_a","occ_rst_a","qi_ice","Gelo","2026-11",at))
db.execute("INSERT INTO quick_requests(id,restaurant_id,table_session_id,item_id,item_label,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",
 ("qreq_b1","rst_b","occ_rst_b","qi_water","Água","2026-11",at))
try:
 db.execute("INSERT INTO quick_request_participants(restaurant_id,request_id,client_session_id,joined_at) VALUES(?,?,?,?)",
 ("rst_b","qreq_a1","cli_rst_b",at))
except sqlite3.IntegrityError:
 pass
else:
 raise AssertionError("Participante de outro restaurante associado ao chamado alheio.")
# Atendimento mantém histórico e reabre a possibilidade de um novo pedido do mesmo item.
db.execute("UPDATE quick_requests SET status='ATTENDED',completed_at=? WHERE id='qreq_a1'",(at,))
db.execute("INSERT INTO quick_request_events(id,restaurant_id,request_id,action,occurred_at,actor_type) VALUES(?,?,?,?,?,?)",
 ("qev_1","rst_a","qreq_a1","ATTENDED",at,"RESTAURANT"))
db.execute("INSERT INTO quick_requests(id,restaurant_id,table_session_id,item_id,item_label,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",
 ("qreq_a4","rst_a","occ_rst_a","qi_water","Água","2026-11",at))
# Desativar opção não remove o snapshot/estado de um pedido já registrado.
db.execute("UPDATE restaurant_quick_catalog SET content_json=?,version=2 WHERE restaurant_id='rst_a'",
 (json.dumps([{"id":"qi_water","label":"Água","enabled":False}]),))
assert db.execute("SELECT item_label FROM quick_requests WHERE id='qreq_a4'").fetchone()[0]=="Água"
# A liberação da mesa deverá deixar todos os pendentes dessa ocupação encerrados.
db.execute("UPDATE table_sessions SET closed_at=?,close_reason='BILL_COMPLETED' WHERE id='occ_rst_a'",(at,))
db.execute("UPDATE quick_requests SET status='CLOSED',closed_at=?,close_reason='BILL_COMPLETED' WHERE restaurant_id='rst_a' AND table_session_id='occ_rst_a' AND status='PENDING'",(at,))
assert db.execute("SELECT COUNT(*) FROM quick_requests WHERE restaurant_id='rst_a' AND status='PENDING'").fetchone()[0]==0
assert db.execute("SELECT COUNT(*) FROM quick_requests WHERE restaurant_id='rst_b' AND status='PENDING'").fetchone()[0]==1
# FK, JSON e exclusão em cascata dos participantes/eventos após expurgo.
db.execute("DELETE FROM quick_requests WHERE id='qreq_a1'")
assert db.execute("SELECT COUNT(*) FROM quick_request_participants WHERE request_id='qreq_a1'").fetchone()[0]==0
assert db.execute("SELECT COUNT(*) FROM quick_request_events WHERE request_id='qreq_a1'").fetchone()[0]==0
try:
 db.execute("UPDATE restaurant_quick_catalog SET content_json='nao-e-json' WHERE restaurant_id='rst_a'")
except sqlite3.IntegrityError:
 pass
else:
 raise AssertionError("Catálogo inválido não foi bloqueado.")
assert db.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
assert not db.execute("PRAGMA foreign_key_check").fetchall()
print("3.8-B OK: tabelas aditivas, pendência única, isolamento, status, snapshots, FK e cascata")
