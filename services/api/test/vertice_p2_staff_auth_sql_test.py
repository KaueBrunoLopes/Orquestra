"""Vértice P2: migration 0018 (pareamento, bloqueio de PIN e auditoria da equipe) no SQLite real."""
import sqlite3
from pathlib import Path
root=Path(__file__).resolve().parents[3]
db=sqlite3.connect(':memory:')
db.execute('PRAGMA foreign_keys=ON')
migrations=sorted((root/'database/migrations').glob('*.sql'))
for m in migrations:
 db.executescript(m.read_text(encoding='utf8'))
assert any(m.name.startswith('0018_') for m in migrations)
now='2026-11-26T16:00:00Z'
later='2026-11-26T16:10:00Z'

def fail(q,params=()):
 try: db.execute(q,params)
 except sqlite3.IntegrityError: return
 raise AssertionError('Regra relacional não bloqueada: '+q[:120])

for t in ('rst_a','rst_b'):
 db.execute('INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)',(t,t,t,now))
 db.execute('INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)',('tbl_'+t,t,'01',now))
 db.execute('INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)',('occ_'+t,t,'tbl_'+t,now))
 db.execute('INSERT INTO vertice_staff_members(id,restaurant_id,display_name,role,pin_hash,pin_salt,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',
  ('vst_'+t,t,'Funcionário','WAITER','x'*64,'s'*22,now,now))
 db.execute('INSERT INTO vertice_staff_devices(id,restaurant_id,device_token_digest,label,authorized_at) VALUES(?,?,?,?,?)',
  ('vsd_'+t,t,'d'*63+t[-1],'Tablet',now))

# Colunas aditivas: padrão seguro para funcionários já existentes.
row=db.execute("SELECT failed_pin_attempts,locked_until FROM vertice_staff_members WHERE id='vst_rst_a'").fetchone()
assert row==(0,None),row
fail("UPDATE vertice_staff_members SET failed_pin_attempts=-1 WHERE id='vst_rst_a'")

# Pareamento: digest de 64 hex, consumo exige aparelho do MESMO restaurante.
db.execute('INSERT INTO vertice_device_pairings(id,restaurant_id,code_digest,label,created_at,expires_at) VALUES(?,?,?,?,?,?)',
 ('vdp_1','rst_a','a'*64,'Celular',now,later))
fail('INSERT INTO vertice_device_pairings(id,restaurant_id,code_digest,label,created_at,expires_at) VALUES(?,?,?,?,?,?)',
 ('vdp_dup','rst_a','a'*64,'Duplicado',now,later))
fail('INSERT INTO vertice_device_pairings(id,restaurant_id,code_digest,label,created_at,expires_at) VALUES(?,?,?,?,?,?)',
 ('vdp_short','rst_a','abc','Curto',now,later))
fail('INSERT INTO vertice_device_pairings(id,restaurant_id,code_digest,label,created_at,expires_at) VALUES(?,?,?,?,?,?)',
 ('bad_id','rst_a','b'*64,'Prefixo',now,later))
fail("UPDATE vertice_device_pairings SET consumed_at=? WHERE id='vdp_1'",(now,))
fail("UPDATE vertice_device_pairings SET consumed_at=?,device_id='vsd_rst_b' WHERE id='vdp_1'",(now,))
db.execute("UPDATE vertice_device_pairings SET consumed_at=?,device_id='vsd_rst_a' WHERE id='vdp_1'",(now,))

# Auditoria: tipos fechados, sem campo para segredo.
db.execute('INSERT INTO vertice_staff_audit(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at) VALUES(?,?,?,?,?,?,?,?)',
 ('vsa_1','rst_a','RESTAURANT','rs_1','STAFF_CREATED','STAFF','vst_rst_a',now))
fail('INSERT INTO vertice_staff_audit(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at) VALUES(?,?,?,?,?,?,?,?)',
 ('vsa_2','rst_a','HACKER',None,'STAFF_CREATED','STAFF',None,now))
fail('INSERT INTO vertice_staff_audit(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at) VALUES(?,?,?,?,?,?,?,?)',
 ('vsa_3','rst_a','SYSTEM',None,'X','STAFF',None,now))
fail('INSERT INTO vertice_staff_audit(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at) VALUES(?,?,?,?,?,?,?,?)',
 ('vsa_4','rst_inexistente','SYSTEM',None,'STAFF_LOGIN','SESSION',None,now))
cols={r[1] for r in db.execute('PRAGMA table_info(vertice_staff_audit)')}
assert not any('pin' in c or 'token' in c or 'secret' in c for c in cols),cols

# Legado intacto e banco íntegro.
assert db.execute('SELECT count(*) FROM table_sessions').fetchone()[0]==2
assert db.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
assert db.execute('PRAGMA foreign_key_check').fetchall()==[]
print(f'Vértice P2 auth PASS: {len(migrations)} migrations, pareamento de uso único, bloqueio de PIN e auditoria sem segredos')
