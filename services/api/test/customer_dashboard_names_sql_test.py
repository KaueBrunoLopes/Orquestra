"""3.9-F — teste real SQLite das duas consultas de nomes do painel.
Valida isolamento A/B, deduplicação, múltiplos celulares e encerramento de mesa.
Não consulta D1 remoto e não cria dados reais.
"""
import sqlite3
import re
from pathlib import Path

ROOT=Path(__file__).resolve().parents[3]
SOURCE=(ROOT/"services/api/src/customerDashboardNames.ts").read_text(encoding="utf-8")
queries=re.findall(r"db\.prepare\(`(SELECT .*?)`\)\.bind\(",SOURCE,re.S)
assert len(queries)==2, f"Esperadas duas consultas operacionais D1, obtidas {len(queries)}"
identities_sql,participants_sql=queries
assert "customer_identifications" in identities_sql
assert "customer_identifications" not in participants_sql
assert "quick_request_participants" in participants_sql
assert "request_participants" in participants_sql

db=sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
for path in sorted((ROOT/"database/migrations").glob("*.sql")):
 db.executescript(path.read_text(encoding="utf-8"))
at="2026-11-21T22:00:00.000Z"
month="2026-11"
for unit in ("a","b"):
 tenant="rst_"+unit
 table="tbl_"+unit
 occ="occ_"+unit
 db.execute("INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)",
            (tenant,tenant,"Rest "+unit,at))
 db.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)",
            (table,tenant,"Mesa 1",at))
 db.execute("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)",
            (occ,tenant,table,at))
 db.execute("INSERT INTO restaurant_customer_settings(restaurant_id,enabled,updated_at) VALUES(?,?,?)",(tenant,1,at))
 for n in (1,2) if unit=="a" else (1,):
  session=f"cli_{unit}_{n}"
  cid=f"cust_{unit}_{n}"
  db.execute("INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at) VALUES(?,?,?,?,?,?)",
             (session,tenant,occ,unit*63+str(n),1,at))
  db.execute("INSERT INTO restaurant_customers(id,restaurant_id,name_cipher,phone_cipher,phone_lookup_digest,first_seen_at,last_seen_at) VALUES(?,?,?,?,?,?,?)",
             (cid,tenant,"encrypted_name_"+unit+str(n),"encrypted_phone_"+unit+str(n),"digest_"+unit+str(n),at,at))
  db.execute("INSERT INTO customer_identifications(restaurant_id,client_session_id,table_session_id,customer_id,status,created_at) VALUES(?,?,?,?,?,?)",
             (tenant,session,occ,cid,"IDENTIFIED",at))
 db.execute("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,retention_month,created_at) VALUES(?,?,?,?,?,?)",
            ("req_"+unit,tenant,occ,"WAITER",month,at))
 db.execute("INSERT INTO request_participants(restaurant_id,request_id,client_session_id,joined_at) VALUES(?,?,?,?)",
            (tenant,"req_"+unit,"cli_"+unit+"_1",at))
 if unit=="a":
  db.execute("INSERT INTO request_participants(restaurant_id,request_id,client_session_id,joined_at) VALUES(?,?,?,?)",
             (tenant,"req_a","cli_a_2",at))
  db.execute("INSERT INTO quick_requests(id,restaurant_id,table_session_id,item_id,item_label,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",
             ("qreq_a",tenant,occ,"qi_water","Água",month,at))
  db.execute("INSERT INTO quick_request_participants(restaurant_id,request_id,client_session_id,joined_at) VALUES(?,?,?,?)",
             (tenant,"qreq_a","cli_a_2",at))

ids_a=db.execute(identities_sql,("rst_a",)).fetchall()
ids_b=db.execute(identities_sql,("rst_b",)).fetchall()
assert {r[1] for r in ids_a}=={"cli_a_1","cli_a_2"}, ids_a
assert {r[1] for r in ids_b}=={"cli_b_1"},ids_b

part_a=db.execute(participants_sql,("rst_a","rst_a")).fetchall()
part_b=db.execute(participants_sql,("rst_b","rst_b")).fetchall()
assert set(part_a)=={("req_a","cli_a_1"),("req_a","cli_a_2"),("qreq_a","cli_a_2")},part_a
assert part_b==[("req_b","cli_b_1")],part_b

# Opt-out: também apaga nomes no dashboard imediatamente após desligar.
db.execute("UPDATE restaurant_customer_settings SET enabled=0 WHERE restaurant_id='rst_a'")
assert db.execute(identities_sql,("rst_a",)).fetchall()==[]
db.execute("UPDATE restaurant_customer_settings SET enabled=1 WHERE restaurant_id='rst_a'")

# Exclusão não apaga solicitação nem assume identidade de outro celular.
db.execute("UPDATE customer_identifications SET status='SKIPPED',customer_id=NULL WHERE client_session_id='cli_a_2'")
assert {r[1] for r in db.execute(identities_sql,("rst_a",))}=={"cli_a_1"}
assert set(db.execute(participants_sql,("rst_a","rst_a")))==set(part_a)
# Mesa encerrou: nenhum nome de visita anterior permanece no card.
db.execute("UPDATE table_sessions SET closed_at=? WHERE id='occ_a'",(at,))
assert db.execute(identities_sql,("rst_a",)).fetchall()==[]
assert db.execute(participants_sql,("rst_a","rst_a")).fetchall()==[]
assert {r[1] for r in db.execute(identities_sql,("rst_b",))}=={"cli_b_1"}
assert db.execute("PRAGMA foreign_key_check").fetchall()==[]
print("PASS 3.9-F: nomes no painel apenas para visitas ativas/tenant, com participantes e opt-out")
