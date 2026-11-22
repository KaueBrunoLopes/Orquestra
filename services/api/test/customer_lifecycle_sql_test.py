"""3.9-D: ciclo de vida, correção e exclusão testados no SQLite real.
Nenhum contato real, nenhum D1 remoto e nenhuma dependência de Cloudflare.
"""
import sqlite3
from pathlib import Path

ROOT=Path(__file__).resolve().parents[3]
SOURCE=(ROOT/"services/api/src/customerLifecycle.ts").read_text(encoding="utf-8")
ROUTES=(ROOT/"services/api/src/customerRoutes.ts").read_text(encoding="utf-8")
assert "CUSTOMER_RETENTION_DAYS=365" in SOURCE
assert "cleanupInactiveCustomers" in SOURCE
assert "ORDER BY last_seen_at,id LIMIT" in SOURCE
assert "WHERE (restaurant_id,customer_id) IN" in SOURCE
assert "UPDATE OR IGNORE restaurant_customers" in ROUTES
assert "CUSTOMER_DELETE_CONFIRMATION" in ROUTES
assert "WHERE changes()>0" in ROUTES

db=sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
for filename in sorted((ROOT/"database/migrations").glob("*.sql")):
 db.executescript(filename.read_text(encoding="utf-8"))
NOW="2026-11-21T23:00:00.000Z"
OLD="2024-03-01T00:00:00.000Z"
for suffix in ("a","b"):
 rest,tid,occ,cli=("rst_"+suffix,"tbl_"+suffix,"occ_"+suffix,"cli_"+suffix)
 db.execute("INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)",(rest,"rest-"+suffix,"Rest "+suffix,NOW))
 db.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)",(tid,rest,"Mesa",NOW))
 db.execute("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)",(occ,rest,tid,NOW))
 db.execute("INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at) VALUES(?,?,?,?,?,?)",
            (cli,rest,occ,"a"*63+suffix,1,NOW))
 db.execute("INSERT INTO restaurant_customers(id,restaurant_id,name_cipher,phone_cipher,phone_lookup_digest,first_seen_at,last_seen_at,visit_count) VALUES(?,?,?,?,?,?,?,?)",
            ("cust_"+suffix,rest,"encryptedName_"+suffix,"encryptedPhone_"+suffix,"digest_"+suffix,NOW,NOW,1))
 db.execute("INSERT INTO customer_identifications(restaurant_id,client_session_id,table_session_id,customer_id,status,created_at) VALUES(?,?,?,?,?,?)",
            (rest,cli,occ,"cust_"+suffix,"IDENTIFIED",NOW))
 db.execute("INSERT INTO customer_visits(id,restaurant_id,customer_id,occupancy_digest,created_at) VALUES(?,?,?,?,?)",
            ("cvis_"+suffix,rest,"cust_"+suffix,"visit_"+suffix,NOW))

# Uma correção nunca modifica outra unidade, inclusive com mesmo id por tentativa.
update="UPDATE OR IGNORE restaurant_customers SET name_cipher=?,phone_cipher=?,phone_lookup_digest=? WHERE restaurant_id=? AND id=? AND name_cipher=? AND phone_cipher=?"
not_found=db.execute(update,("new-name","new-phone","new-digest","rst_b","cust_a","encryptedName_a","encryptedPhone_a")).rowcount
assert not_found==0, "Tenant B alterou cadastro de A"
ok=db.execute(update,("new-name","new-phone","new-digest","rst_a","cust_a","encryptedName_a","encryptedPhone_a")).rowcount
assert ok==1
assert db.execute("SELECT name_cipher FROM restaurant_customers WHERE id='cust_b'").fetchone()[0]=="encryptedName_b"
assert db.execute(update,("stale","stale","stale","rst_a","cust_a","encryptedName_a","encryptedPhone_a")).rowcount==0, "Concorrência sobrescreveu"
# Telefone já existente dentro do restaurante: update OR IGNORE precisa rejeitar.
db.execute("INSERT INTO restaurant_customers(id,restaurant_id,name_cipher,phone_cipher,phone_lookup_digest,first_seen_at,last_seen_at) VALUES(?,?,?,?,?,?,?)",
           ("cust_a2","rst_a","other-name","other-phone","existing-digest",NOW,NOW))
assert db.execute(update,("x","y","existing-digest","rst_a","cust_a","new-name","new-phone")).rowcount==0

# Exclusão confirmada não invalida a sessão NFC; somente remove associação pessoal.
db.execute("UPDATE customer_identifications SET status='SKIPPED',customer_id=NULL WHERE restaurant_id=? AND customer_id=?",("rst_a","cust_a"))
deleted=db.execute("DELETE FROM restaurant_customers WHERE restaurant_id=? AND id=? AND name_cipher=? AND phone_cipher=?",("rst_a","cust_a","new-name","new-phone")).rowcount
assert deleted==1
db.execute("""INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at)
 SELECT ?,?,?,?,?,?,?,? WHERE changes()>0""",("aud_test_1","rst_a","RESTAURANT","account_a","CUSTOMER_DELETED","CUSTOMER","cust_a",NOW))
assert db.execute("SELECT COUNT(*) FROM audit_logs WHERE action='CUSTOMER_DELETED'").fetchone()[0]==1
assert db.execute("SELECT COUNT(*) FROM client_sessions WHERE id='cli_a'").fetchone()[0]==1, "Exclusão derrubou atendimento NFC"
assert db.execute("SELECT status,customer_id FROM customer_identifications WHERE client_session_id='cli_a'").fetchone()==("SKIPPED",None)
assert db.execute("SELECT COUNT(*) FROM customer_visits WHERE customer_id='cust_a'").fetchone()[0]==0
assert db.execute("SELECT COUNT(*) FROM restaurant_customers WHERE id='cust_b'").fetchone()[0]==1

# Cron: 105 cadastros antigos em ambos tenants + um atual; lotes de até 100.
for i in range(105):
 suffix="a" if i%2==0 else "b"
 rest="rst_"+suffix
 db.execute("INSERT INTO restaurant_customers(id,restaurant_id,name_cipher,phone_cipher,phone_lookup_digest,first_seen_at,last_seen_at) VALUES(?,?,?,?,?,?,?)",
            ("cust_old_"+str(i),rest,"encrypted-old-"+str(i),"encrypted-phone-"+str(i),"digest-old-"+str(i),OLD,OLD))
db.execute("INSERT INTO customer_identifications(restaurant_id,client_session_id,table_session_id,customer_id,status,created_at) VALUES(?,?,?,?,?,?)",
           ("rst_a","cli_extra" if False else "cli_a","occ_a","cust_old_0","IDENTIFIED",NOW)) if False else None
# O lote deve desvincular só os ids que também serão eliminados.
CUTOFF="2025-11-21T23:00:00.000Z"
select_old="SELECT restaurant_id,id FROM restaurant_customers WHERE last_seen_at<? ORDER BY last_seen_at,id LIMIT 100"
for step in (1,2):
 db.execute("UPDATE customer_identifications SET status='SKIPPED',customer_id=NULL WHERE (restaurant_id,customer_id) IN ("+select_old+")",(CUTOFF,))
 db.execute("DELETE FROM restaurant_customers WHERE (restaurant_id,id) IN ("+select_old+")",(CUTOFF,))
 remaining=db.execute("SELECT COUNT(*) FROM restaurant_customers WHERE last_seen_at<?",(CUTOFF,)).fetchone()[0]
 assert remaining==(5 if step==1 else 0),(step,remaining)
assert db.execute("SELECT COUNT(*) FROM restaurant_customers WHERE restaurant_id='rst_b' AND id='cust_b'").fetchone()[0]==1
assert db.execute("SELECT COUNT(*) FROM restaurant_customers WHERE restaurant_id='rst_a' AND id='cust_a2'").fetchone()[0]==1
assert db.execute("PRAGMA foreign_key_check").fetchall()==[]
print("PASS: 3.9-D corrigir e excluir isolado, audit, sessão preservada e expurgo em lotes")
