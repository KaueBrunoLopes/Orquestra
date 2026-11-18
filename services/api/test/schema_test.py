"""SQLite integration smoke tests for D1 migrations. Uses Python stdlib only."""
from pathlib import Path
import sqlite3
from datetime import datetime,timezone

root=Path(__file__).resolve().parents[3]
con=sqlite3.connect(':memory:')
con.execute('PRAGMA foreign_keys=ON')
for path in sorted((root/'database/migrations').glob('*.sql')):
    con.executescript(path.read_text())
now='2027-01-20T12:00:00.000Z'
con.execute('INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)',('r1','test-one','Restaurante Um',now))
con.execute('INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)',('r2','test-two','Restaurante Dois',now))
for r,t in [('r1','t1'),('r2','t2')]:
    con.execute('INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)',(t,r,'01',now))
con.execute('INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)',('nfc1','r1','t1','permanent-public-tag-identifier-123',now))

# NFC ID não pode ser atualizado.
try:
    con.execute('UPDATE nfc_tags SET public_tag_id=? WHERE id=?',('changed-123','nfc1'))
    raise AssertionError('changed physical tag URL')
except sqlite3.IntegrityError: pass

# Apenas uma ocupação ativa por mesa.
con.execute('INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)',('occ1','r1','t1',now))
try:
    con.execute('INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)',('occ2','r1','t1',now))
    raise AssertionError('duplicate occupancy')
except sqlite3.IntegrityError: pass

# Apenas uma requisição do mesmo tipo, pendente, por ocupação.
con.execute('INSERT INTO service_requests(id,restaurant_id,table_session_id,type,retention_month,created_at) VALUES(?,?,?,?,?,?)',('q1','r1','occ1','WAITER','2027-01',now))
try:
    con.execute('INSERT INTO service_requests(id,restaurant_id,table_session_id,type,retention_month,created_at) VALUES(?,?,?,?,?,?)',('q2','r1','occ1','WAITER','2027-01',now))
    raise AssertionError('duplicate pending')
except sqlite3.IntegrityError: pass
con.execute('INSERT INTO service_requests(id,restaurant_id,table_session_id,type,retention_month,created_at) VALUES(?,?,?,?,?,?)',('q3','r1','occ1','BILL','2027-01',now))

# Nenhum registro de outro restaurante pode referenciar ocupação da unidade errada.
try:
    con.execute('INSERT INTO service_requests(id,restaurant_id,table_session_id,type,retention_month,created_at) VALUES(?,?,?,?,?,?)',('q4','r2','occ1','WAITER','2027-01',now))
    raise AssertionError('cross-tenant FK')
except sqlite3.IntegrityError: pass

# Após atender, novo chamado do mesmo tipo pode ser aberto em sessão ainda ativa.
con.execute("UPDATE service_requests SET status='ATTENDED',completed_at=? WHERE id='q1'",(now,))
con.execute('INSERT INTO service_requests(id,restaurant_id,table_session_id,type,retention_month,created_at) VALUES(?,?,?,?,?,?)',('q5','r1','occ1','WAITER','2027-01',now))

# Exclusão de chamado fechado deve remover dependências; pendente deve permanecer.
con.execute('INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at) VALUES(?,?,?,?,?,?)',('cli1','r1','occ1','digest-abc',1,now))
con.execute('INSERT INTO request_participants(restaurant_id,request_id,client_session_id,joined_at) VALUES(?,?,?,?)',('r1','q1','cli1',now))
con.execute('INSERT INTO request_events(id,restaurant_id,request_id,action,occurred_at,actor_type) VALUES(?,?,?,?,?,?)',('evt1','r1','q1','ATTENDED',now,'SYSTEM'))
con.execute("DELETE FROM service_requests WHERE status<>'PENDING' AND retention_month < '2027-02'")
assert con.execute("SELECT COUNT(*) FROM service_requests WHERE id='q1'").fetchone()[0]==0
assert con.execute("SELECT COUNT(*) FROM request_events WHERE request_id='q1'").fetchone()[0]==0
assert con.execute("SELECT COUNT(*) FROM request_participants WHERE request_id='q1'").fetchone()[0]==0
assert con.execute("SELECT COUNT(*) FROM service_requests WHERE id='q3'").fetchone()[0]==1

print('Schema and SQLite constraints: PASS (NFC immutable, occupancy, concurrent requests, tenants, cascade, retention)')
