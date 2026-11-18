"""Integration smoke: SQL statements following the Worker transaction patterns."""
from pathlib import Path
import sqlite3
from datetime import datetime, timedelta, timezone
ROOT=Path(__file__).resolve().parents[3]
db=sqlite3.connect(':memory:')
db.execute('PRAGMA foreign_keys=ON')
for file in sorted((ROOT/'database/migrations').glob('*.sql')):db.executescript(file.read_text())
at='2027-01-20T12:00:00Z'
db.execute('INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)',('r','restaurante','Restaurante',at))
db.execute('INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)',('t','r','01',at))
db.execute('INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)',('n','r','t','public-token-permanente-123',at))
db.execute('INSERT INTO restaurant_event_counters(restaurant_id,last_version) VALUES(?,?)',('r',0))
# Condição de evento só executa quando o registro alvo existe.
predicate='EXISTS(SELECT 1 FROM table_sessions WHERE id=? AND opened_at=?)'
insert_counter=f'''INSERT INTO restaurant_event_counters(restaurant_id,last_version)
 SELECT ?,1 WHERE ({predicate}) ON CONFLICT(restaurant_id) DO UPDATE SET last_version=last_version+1'''
insert_outbox=f'''INSERT INTO event_outbox(id,restaurant_id,event_type,event_version,payload,created_at)
 SELECT ?,?, ?, last_version, ?,? FROM restaurant_event_counters WHERE restaurant_id=? AND ({predicate})'''
with db:
  db.execute(insert_counter,('r','not-created',at))
  db.execute(insert_outbox,('event-0','r','table.occupied','{}',at,'r','not-created',at))
assert db.execute('SELECT last_version FROM restaurant_event_counters').fetchone()[0]==0
assert db.execute('SELECT COUNT(*) FROM event_outbox').fetchone()[0]==0
with db:
  db.execute('INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)',('occ','r','t',at))
  db.execute(insert_counter,('r','occ',at))
  db.execute(insert_outbox,('event-1','r','table.occupied','{}',at,'r','occ',at))
assert db.execute('SELECT last_version FROM restaurant_event_counters').fetchone()[0]==1
assert db.execute('SELECT event_version FROM event_outbox').fetchone()[0]==1

# Admitir até três sessões operacionais via escrita condicional; quarto login não grava.
db.execute('INSERT INTO restaurant_accounts(id,restaurant_id,password_hash) VALUES(?,?,?)',('a','r','hash-test'))
login_sql='''INSERT INTO auth_sessions(id,restaurant_id,account_id,token_digest,created_at,expires_at,last_seen_at)
 SELECT ?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM auth_sessions WHERE restaurant_id=? AND revoked_at IS NULL AND expires_at>?)<3'''
for i in range(4):
  row=db.execute(login_sql,(f's{i}','r','a',f'token{i}',at,'2027-01-21T12:00:00Z',at,'r',at))
  assert (row.rowcount==1)==(i<3)
assert db.execute('SELECT COUNT(*) FROM auth_sessions').fetchone()[0]==3

# Encerramento de conta: pedido de conta atendido, garçom fechado, ocupação liberada, clientes revogados.
db.execute('INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at) VALUES(?,?,?,?,?,?)',('cli','r','occ','client-digest',1,at))
for rid,typ in [('w','WAITER'),('b','BILL')]:
  db.execute('INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at) VALUES(?,?,?,?,?,?,?)',(rid,'r','occ',typ,'PENDING','2027-01',at))
completed='2027-01-20T12:05:00Z'
with db:
  db.execute("UPDATE service_requests SET status='ATTENDED',completed_at=?,completed_by_session_id=? WHERE id=? AND restaurant_id=? AND status='PENDING'",(completed,'s0','b','r'))
  db.execute("""UPDATE service_requests SET status='CLOSED',closed_at=?,close_reason='BILL_COMPLETED'
     WHERE table_session_id=? AND restaurant_id=? AND id<>? AND status='PENDING' AND EXISTS
     (SELECT 1 FROM service_requests WHERE id=? AND status='ATTENDED' AND completed_by_session_id=? AND completed_at=?)""",(completed,'occ','r','b','b','s0',completed))
  db.execute("""UPDATE table_sessions SET closed_at=?,close_reason='BILL_COMPLETED' WHERE id=? AND restaurant_id=? AND closed_at IS NULL
      AND EXISTS(SELECT 1 FROM service_requests WHERE id=? AND status='ATTENDED' AND completed_by_session_id=? AND completed_at=?)""",(completed,'occ','r','b','s0',completed))
  db.execute("""UPDATE client_sessions SET revoked_at=? WHERE table_session_id=? AND restaurant_id=? AND revoked_at IS NULL
      AND EXISTS(SELECT 1 FROM table_sessions WHERE id=? AND closed_at=? AND close_reason='BILL_COMPLETED')""",(completed,'occ','r','occ',completed))
assert db.execute("SELECT status FROM service_requests WHERE id='b'").fetchone()[0]=='ATTENDED'
assert db.execute("SELECT status FROM service_requests WHERE id='w'").fetchone()[0]=='CLOSED'
assert db.execute("SELECT closed_at FROM table_sessions WHERE id='occ'").fetchone()[0]==completed
assert db.execute("SELECT revoked_at FROM client_sessions WHERE id='cli'").fetchone()[0]==completed
print('D1 SQL transaction-pattern smoke: PASS (atomic conditional events, 3 sessions, bill closes table)')
