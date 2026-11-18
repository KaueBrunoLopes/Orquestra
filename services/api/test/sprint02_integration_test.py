"""Sprint 02: invariantes SQL de sessão por NFC, concorrência de chamados e recuperação MFA.
Testes em SQLite local; não substituem testes E2E no runtime Cloudflare D1.
"""
from pathlib import Path
from hashlib import sha256
import sqlite3

root = Path(__file__).resolve().parents[3]
db = sqlite3.connect(':memory:', isolation_level=None)
db.execute('PRAGMA foreign_keys = ON')
for migration in sorted((root / 'database/migrations').glob('*.sql')):
    db.executescript(migration.read_text())
at = '2027-01-20T12:00:00Z'

def setup(restaurant, table, tag, token):
    db.execute('INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)',
               (restaurant,restaurant,restaurant,at))
    db.execute('INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)',
               (table,restaurant,table,at))
    db.execute('INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)',
               (tag,restaurant,table,token,at))

setup('r1','ta','nfa','tag-aaaaaaaaaaaaaaaaaaaaaaaaaa')
db.execute('INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)',('tb','r1','tb',at))
db.execute('INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)',
           ('nfb','r1','tb','tag-bbbbbbbbbbbbbbbbbbbbbbbbbb',at))
setup('r2','tc','nfc','tag-cccccccccccccccccccccccccc')
for table, occupancy in [('ta','oa'),('tb','ob'),('tc','oc')]:
    restaurant = 'r1' if table!='tc' else 'r2'
    db.execute('INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)',
               (occupancy,restaurant,table,at))
for cid,rid,oid in [('ca','r1','oa'),('cb','r1','oa'),('cc','r1','ob'),('cd','r2','oc')]:
    db.execute('INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at) VALUES(?,?,?,?,?,?)',
               (cid,rid,oid,'digest-'+cid,1,at))
# Query utilizada no backend para autorizar a tag da ABA em relação à mesa da sessão.
auth_tag = '''SELECT n.id FROM nfc_tags n WHERE n.public_tag_id=? AND n.table_id=?
              AND n.restaurant_id=? AND n.status='ACTIVE' '''
assert db.execute(auth_tag,('tag-aaaaaaaaaaaaaaaaaaaaaaaaaa','ta','r1')).fetchone()
assert not db.execute(auth_tag,('tag-bbbbbbbbbbbbbbbbbbbbbbbbbb','ta','r1')).fetchone(), 'Abas de mesas diferentes não podem compartilhar autorização'
assert not db.execute(auth_tag,('tag-cccccccccccccccccccccccccc','ta','r1')).fetchone(), 'Tag de outro restaurante não pode autorizar'
# Concorrência simulada: dois participantes, uma requisição operacional pendente.
request_sql = '''INSERT OR IGNORE INTO service_requests(id,restaurant_id,table_session_id,type,retention_month,created_at)
                VALUES(?,?,?,?,?,?)'''
db.execute(request_sql,('qa','r1','oa','WAITER','2027-01',at))
db.execute(request_sql,('qb','r1','oa','WAITER','2027-01',at))
assert db.execute("SELECT COUNT(*) FROM service_requests WHERE table_session_id='oa' AND status='PENDING' AND type='WAITER'").fetchone()[0]==1
for participant in ['ca','cb']:
    db.execute('INSERT INTO request_participants(restaurant_id,request_id,client_session_id,joined_at) VALUES(?,?,?,?)',
               ('r1','qa',participant,at))
assert db.execute("SELECT COUNT(*) FROM request_participants WHERE request_id='qa'").fetchone()[0]==2
assert db.execute("SELECT COUNT(*) FROM request_participants WHERE client_session_id='cc'").fetchone()[0]==0

# Recuperação MFA: código forte de uso único vinculado apenas à sessão que o consumiu.
db.execute('INSERT INTO admin_accounts(id,email_normalized,password_hash,totp_secret_enc,created_at) VALUES(?,?,?,?,?)',
           ('admin1','admin@example.org','hash','encrypted',at))
for session in ['s1','s2']:
    db.execute('INSERT INTO admin_sessions(id,admin_id,token_digest,expires_at,mfa_verified) VALUES(?,?,?,?,0)',
               (session,'admin1','digest-'+session,'2028-01-01T00:00:00Z'))
original_code='9F4C1D9A2E11E7B3AD5D8B62'
code_digest=sha256(original_code.encode()).hexdigest()
db.execute('INSERT INTO admin_recovery_codes(admin_id,code_digest) VALUES(?,?)',('admin1',code_digest))

consume_sql='''UPDATE admin_recovery_codes SET used_at=?,used_by_session_id=?
               WHERE admin_id=? AND code_digest=? AND used_at IS NULL'''
verify_sql='''UPDATE admin_sessions SET mfa_verified=1,expires_at=? WHERE id=? AND admin_id=? AND mfa_verified=0
              AND EXISTS(SELECT 1 FROM admin_recovery_codes WHERE admin_id=? AND code_digest=? AND used_by_session_id=?)'''
with db:
    use=db.execute(consume_sql,(at,'s1','admin1',code_digest))
    verify=db.execute(verify_sql,('2028-01-01T01:00:00Z','s1','admin1','admin1',code_digest,'s1'))
assert use.rowcount==1 and verify.rowcount==1
with db:
    replay=db.execute(consume_sql,(at,'s2','admin1',code_digest))
    bypass=db.execute(verify_sql,('2028-01-01T01:00:00Z','s2','admin1','admin1',code_digest,'s2'))
assert replay.rowcount==0 and bypass.rowcount==0, 'Código MFA reutilizado por outra sessão'
assert db.execute("SELECT mfa_verified FROM admin_sessions WHERE id='s1'").fetchone()[0]==1
assert db.execute("SELECT mfa_verified FROM admin_sessions WHERE id='s2'").fetchone()[0]==0
with db:
    db.execute("DELETE FROM admin_recovery_codes WHERE admin_id='admin1'")
    db.execute('INSERT INTO admin_recovery_codes(admin_id,code_digest) VALUES(?,?)',('admin1',sha256(b'NEW-CODE-123').hexdigest()))
assert db.execute('SELECT count(*) FROM admin_recovery_codes WHERE admin_id=? AND code_digest=?',('admin1',code_digest)).fetchone()[0]==0
print('Sprint 02 integration SQL: PASS (NFC scoping, tenant, shared requests, one-use MFA, rotation)')
