"""A2: executar a consulta agregada real do Worker em SQLite local com esquema D1.
Sem acesso ao banco de homologação; valida sem dados pessoais e sem migrations novas.
"""
from pathlib import Path
import sqlite3,re
root=Path(__file__).resolve().parents[3]
source=(root/"services/api/src/adminOverview.ts").read_text(encoding="utf8")
match=re.search(r"export const ADMIN_OVERVIEW_SQL=String.raw\x60(.+?)\x60;",source,re.S)
assert match,"SQL da implementação não encontrado"
sql=match.group(1)
assert sql.count("?")==8
db=sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
for path in sorted((root/"database/migrations").glob("*.sql")):
 db.executescript(path.read_text(encoding="utf8"))
date="2026-11-20T03:00:00.000Z"
end="2026-11-21T03:00:00.000Z"
for rid,status in [("r_a","ACTIVE"),("r_b","ACTIVE"),("r_c","SUSPENDED")]:
 db.execute("INSERT INTO restaurants(id,slug,name,status,created_at) VALUES(?,?,?,?,?)",
  (rid,rid,rid,status,date))
for tid,rid,status,disabled in (
 ("t_a1","r_a","ACTIVE",None),
 ("t_a2","r_a","ACTIVE",None),
 ("t_a3","r_a","BLOCKED",None),
 ("t_a4","r_a","ACTIVE","2026-11-18T00:00:00Z"),
 ("t_b1","r_b","ACTIVE",None),
 ("t_c1","r_c","ACTIVE",None)):
 db.execute("INSERT INTO tables(id,restaurant_id,label,status,created_at,disabled_at) VALUES(?,?,?,?,?,?)",
  (tid,rid,tid,status,date,disabled))
for visit,tid,rid in (("v_a","t_a1","r_a"),("v_b","t_b1","r_b"),("v_c","t_c1","r_c")):
 db.execute("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)",
  (visit,rid,tid,date))
for rid,tenant,visit,status,created in (
 ("call_before","r_a","v_a","ATTENDED","2026-11-20T02:59:59.999Z"),
 ("call_start","r_a","v_a","ATTENDED",date),
 ("call_pending","r_b","v_b","PENDING","2026-11-20T14:20:00.000Z"),
 ("call_closed","r_c","v_c","CLOSED","2026-11-20T19:45:00.000Z"),
 ("call_end","r_a","v_a","ATTENDED",end)):
 db.execute("""INSERT INTO service_requests(
 id,restaurant_id,table_session_id,type,status,retention_month,created_at)
 VALUES(?,?,?,?,?,?,?)""",(rid,tenant,visit,"WAITER",status,"2026-11",created))
db.execute("INSERT INTO quick_requests(id,restaurant_id,table_session_id,item_id,item_label,status,retention_month,created_at) VALUES(?,?,?,?,?,?,?,?)",
 ("qreq_new","r_a","v_a","qi_water","Água","ATTENDED","2026-11",date))
row=db.execute(sql,(date,end,date,end,date,end,date,end)).fetchone()
assert row==(3,3,4,2),row
# Os suspensos contam como RESTAURANTES cadastrados, mas suas mesas não estão ativas.
db.execute("UPDATE restaurants SET status='SUSPENDED' WHERE id='r_b'")
assert db.execute(sql,(date,end,date,end,date,end,date,end)).fetchone()==(3,2,4,2)
# Nenhum chamado no período deve levar a taxa “—”, e não zero sem denominador.
tomorrow=db.execute(sql,("2026-11-22T03:00:00.000Z","2026-11-23T03:00:00.000Z")*4).fetchone()
assert tomorrow[2:]==(0,0)
assert db.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
assert not db.execute("PRAGMA foreign_key_check").fetchall()
print("A2 PASS: KPI real com 2 tenants ativos, 1 suspenso, mesas bloqueadas/desativadas e chamadas em fronteiras do dia")
