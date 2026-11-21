"""Verifica em SQLite real a consulta read-only usada no painel do Admin.
Não consulta homologação, não altera D1 e não mede autorização por usuário.
"""
import re, sqlite3
from pathlib import Path

root=Path(__file__).resolve().parents[3]
source=(root/"services/api/src/adminSystemStatus.ts").read_text(encoding="utf8")
match=re.search(r"ADMIN_TENANT_LINKS_SQL=String\.raw\x60(.+?)\x60;",source,re.S)
assert match, "Consulta SQL de produção não encontrada"
sql=match.group(1)
db=sqlite3.connect(":memory:")
db.row_factory=sqlite3.Row
for migration in sorted((root/"database/migrations").glob("*.sql")):
 db.executescript(migration.read_text(encoding="utf8"))
at="2026-11-20T00:00:00.000Z"
for rid in ["rst_a","rst_b"]:
 db.execute("INSERT INTO restaurants(id,slug,name,status,created_at) VALUES(?,?,?,?,?)",
            (rid,rid,"Restaurante "+rid,"ACTIVE",at))
for table_id,rid in [("tbl_a","rst_a"),("tbl_b","rst_b")]:
 db.execute("INSERT INTO tables(id,restaurant_id,label,status,created_at) VALUES(?,?,?,?,?)",
            (table_id,rid,"01","ACTIVE",at))
db.execute("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,status,created_at) VALUES(?,?,?,?,?,?)",
           ("tag_a","rst_a","tbl_a","public_tag_a_123456789012345","ACTIVE",at))
db.execute("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)",
           ("sess_a","rst_a","tbl_a",at))
db.execute("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",
           ("req_a","rst_a","sess_a","WAITER","PENDING","2026-11",at))
def probe():
 return dict(db.execute(sql).fetchone())
expected={"orphan_tables":0,"mismatched_tags":0,"mismatched_sessions":0,"mismatched_requests":0,"mismatched_quick_requests":0,"mismatched_quick_participants":0,"orphan_quick_catalog":0}
assert probe()==expected,probe()

# Somente no banco de ensaio: inserir vínculo de tag com tenant incompatível,
# simulando corrupção que as FKs reais normalmente impediriam.
db.commit()
db.execute("PRAGMA foreign_keys=OFF")
db.execute("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,status,created_at) VALUES(?,?,?,?,?,?)",
           ("tag_wrong","rst_a","tbl_b","public_tag_b_123456789012345","ACTIVE",at))
row=probe()
assert row["mismatched_tags"]==1,row
assert row["orphan_tables"]==0,row

db.execute("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",
           ("req_wrong","rst_b","sess_a","BILL","PENDING","2026-11",at))
assert probe()["mismatched_requests"]==1
db.execute("INSERT INTO quick_requests(id,restaurant_id,table_session_id,item_id,item_label,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",
           ("qreq_wrong","rst_b","sess_a","qi_water","Água","2026-11",at))
assert probe()["mismatched_quick_requests"]==1

db.close()
print("OK: consultas reais com vínculos íntegros e divergências detectadas (SQLite descartável)")
