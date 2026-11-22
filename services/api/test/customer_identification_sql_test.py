"""3.9: esquema SQLite real, dois restaurantes fictícios, integridade e encerramento.
Sem banco remoto, sem dados pessoais reais e sem alterações em produção.
"""
import sqlite3
from pathlib import Path

ROOT=Path(__file__).resolve().parents[3]
db=sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
for filename in sorted((ROOT/"database/migrations").glob("*.sql")):
 db.executescript(filename.read_text(encoding="utf-8"))

at="2026-11-21T22:00:00.000Z"
for suffix in ("a","b"):
 restaurant="rst_"+suffix
 table="tbl_"+suffix
 occupancy="occ_"+suffix
 client="cli_"+suffix
 db.execute("INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)",
            (restaurant,"rest-"+suffix,"Restaurante "+suffix,at))
 db.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)",
            (table,restaurant,"Mesa 1",at))
 db.execute("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)",
            (occupancy,restaurant,table,at))
 db.execute("INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at) VALUES(?,?,?,?,?,?)",
            (client,restaurant,occupancy,"d"*63+suffix,1,at))

assert db.execute("SELECT COUNT(*) FROM restaurant_customer_settings").fetchone()[0]==0, "OFF por padrão"
for suffix in ("a","b"):
 rest="rst_"+suffix
 customer="cust_"+suffix
 db.execute("INSERT INTO restaurant_customer_settings(restaurant_id,enabled,updated_at) VALUES(?,?,?)",(rest,1,at))
 db.execute("INSERT INTO restaurant_customers(id,restaurant_id,name_cipher,phone_cipher,phone_lookup_digest,first_seen_at,last_seen_at,visit_count) VALUES(?,?,?,?,?,?,?,?)",
            (customer,rest,"aes.name."+suffix,"aes.phone."+suffix,"hmac-"+suffix,at,at,1))
 db.execute("INSERT INTO customer_identifications(restaurant_id,client_session_id,table_session_id,customer_id,status,created_at) VALUES(?,?,?,?,?,?)",
            (rest,"cli_"+suffix,"occ_"+suffix,customer,"IDENTIFIED",at))
 db.execute("INSERT INTO customer_visits(id,restaurant_id,customer_id,occupancy_digest,created_at) VALUES(?,?,?,?,?)",
            ("visit_"+suffix,rest,customer,"hmac.occ."+suffix,at))

assert db.execute("SELECT COUNT(*) FROM restaurant_customers WHERE restaurant_id='rst_a'").fetchone()[0]==1
assert db.execute("SELECT COUNT(*) FROM restaurant_customers WHERE restaurant_id='rst_b'").fetchone()[0]==1
try:
 db.execute("INSERT INTO customer_identifications(restaurant_id,client_session_id,table_session_id,customer_id,status,created_at) VALUES(?,?,?,?,?,?)",
            ("rst_a","cli_b","occ_a","cust_a","IDENTIFIED",at))
 raise AssertionError("Falha de FK: cliente de outro restaurante aceito")
except sqlite3.IntegrityError:
 pass
try:
 db.execute("INSERT INTO restaurant_customers(id,restaurant_id,name_cipher,phone_cipher,phone_lookup_digest,first_seen_at,last_seen_at) VALUES(?,?,?,?,?,?,?)",
            ("cust_duplicate","rst_a","cipher-a","cipher-phone-a","hmac-a",at,at))
 raise AssertionError("Falha de deduplicação por telefone dentro do restaurante")
except sqlite3.IntegrityError:
 pass
# O mesmo digest hipotético pode existir em outro tenant, pois o índice é composto.
db.execute("INSERT INTO restaurant_customers(id,restaurant_id,name_cipher,phone_cipher,phone_lookup_digest,first_seen_at,last_seen_at) VALUES(?,?,?,?,?,?,?)",
           ("cust_b2","rst_b","cipher-b","cipher-phone-b","hmac-a",at,at))

db.execute("UPDATE table_sessions SET closed_at=? WHERE id='occ_a'",(at,))
db.execute("DELETE FROM customer_identifications WHERE rowid IN("
           "SELECT ci.rowid FROM customer_identifications ci "
           "JOIN client_sessions cs ON cs.id=ci.client_session_id AND cs.restaurant_id=ci.restaurant_id "
           "JOIN table_sessions ts ON ts.id=ci.table_session_id AND ts.restaurant_id=ci.restaurant_id "
           "WHERE cs.revoked_at IS NOT NULL OR ts.closed_at IS NOT NULL LIMIT 100)")
assert db.execute("SELECT COUNT(*) FROM customer_identifications WHERE restaurant_id='rst_a'").fetchone()[0]==0
assert db.execute("SELECT COUNT(*) FROM customer_identifications WHERE restaurant_id='rst_b'").fetchone()[0]==1
assert db.execute("SELECT COUNT(*) FROM restaurant_customers WHERE restaurant_id='rst_a'").fetchone()[0]==1, "Cadastro sobrevive ao encerramento"
db.execute("DELETE FROM client_sessions WHERE id='cli_a'")
db.execute("DELETE FROM table_sessions WHERE id='occ_a'")
assert db.execute("SELECT COUNT(*) FROM customer_visits WHERE restaurant_id='rst_a'").fetchone()[0]==1, "Agregação sem FK de ocupação"
db.execute("DELETE FROM customer_visits WHERE restaurant_id='rst_a'")
db.execute("DELETE FROM restaurant_customers WHERE restaurant_id='rst_a'")
assert db.execute("SELECT COUNT(*) FROM restaurant_customers WHERE restaurant_id='rst_b'").fetchone()[0]==2
assert db.execute("PRAGMA foreign_key_check").fetchall()==[]
print("PASS: 3.9 schema tenant isolamento, dedup, visita e eliminação simulados")
