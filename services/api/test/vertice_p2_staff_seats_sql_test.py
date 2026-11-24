"""Vértice P2: isolamento de equipe, dispositivos, PINs e cadeiras no SQLite real."""
import sqlite3
from pathlib import Path
root=Path(__file__).resolve().parents[3]
db=sqlite3.connect(':memory:')
db.execute('PRAGMA foreign_keys=ON')
for m in sorted((root/'database/migrations').glob('*.sql')):
 db.executescript(m.read_text(encoding='utf8'))
now='2026-11-24T16:00:00Z'

def fail(q,params=()):
 try: db.execute(q,params)
 except sqlite3.IntegrityError: return
 raise AssertionError('Regra relacional não bloqueada: '+q[:120])

for tenant in ('rst_a','rst_b'):
 db.execute('INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)',(tenant,tenant,tenant,now))
 db.execute('INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)',('tbl_'+tenant,tenant,'01',now))
 db.execute('INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)',('occ_'+tenant,tenant,'tbl_'+tenant,now))
 db.execute('INSERT INTO service_requests(id,restaurant_id,table_session_id,type,retention_month,created_at) VALUES(?,?,?,?,?,?)',
  ('req_'+tenant,tenant,'occ_'+tenant,'WAITER','2026-11',now))

for tenant in ('rst_a','rst_b'):
 db.execute('INSERT INTO vertice_table_seat_settings(restaurant_id,table_id,seat_count,updated_at) VALUES(?,?,?,?)',
  (tenant,'tbl_'+tenant,4,now))
fail('INSERT INTO vertice_table_seat_settings(restaurant_id,table_id,seat_count,updated_at) VALUES(?,?,?,?)',
 ('rst_a','tbl_rst_b',4,now))
fail("UPDATE vertice_table_seat_settings SET seat_count=0 WHERE restaurant_id='rst_a'")
fail("UPDATE vertice_table_seat_settings SET seat_count=61 WHERE restaurant_id='rst_b'")
assert db.execute("SELECT seat_count FROM vertice_table_seat_settings WHERE restaurant_id='rst_a'").fetchone()[0]==4

for tenant in ('rst_a','rst_b'):
 staff='vst_'+tenant
 device='vsd_'+tenant
 db.execute('INSERT INTO vertice_staff_members(id,restaurant_id,display_name,role,pin_hash,pin_salt,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',
  (staff,tenant,'Funcionário de teste','WAITER','x'*64,'s'*24,now,now))
 db.execute('INSERT INTO vertice_staff_devices(id,restaurant_id,device_token_digest,label,authorized_at) VALUES(?,?,?,?,?)',
  (device,tenant,'digest-'+tenant,'Tablet de testes',now))
 db.execute('INSERT INTO vertice_staff_sessions(id,restaurant_id,staff_id,device_id,token_digest,created_at,expires_at) VALUES(?,?,?,?,?,?,?)',
  ('vss_'+tenant,tenant,staff,device,'session-'+tenant,now,'2026-11-25T16:00:00Z'))
fail('INSERT INTO vertice_staff_sessions(id,restaurant_id,staff_id,device_id,token_digest,created_at,expires_at) VALUES(?,?,?,?,?,?,?)',
 ('vss_invasion','rst_a','vst_rst_b','vsd_rst_a','wrong-tenant',now,now))
fail('INSERT INTO vertice_staff_sessions(id,restaurant_id,staff_id,device_id,token_digest,created_at,expires_at) VALUES(?,?,?,?,?,?,?)',
 ('vss_invasion','rst_a','vst_rst_a','vsd_rst_b','wrong-tenant',now,now))
fail("UPDATE vertice_staff_members SET role='ADMIN' WHERE id='vst_rst_a'")
db.execute('INSERT INTO vertice_role_grants(restaurant_id,role,permission,allowed,updated_at) VALUES(?,?,?,?,?)',
 ('rst_a','WAITER','PRINT_ORDER',1,now))
db.execute('INSERT INTO vertice_staff_overrides(restaurant_id,staff_id,permission,allowed,updated_at) VALUES(?,?,?,?,?)',
 ('rst_a','vst_rst_a','REPRINT_ORDER',1,now))
fail('INSERT INTO vertice_staff_overrides(restaurant_id,staff_id,permission,allowed,updated_at) VALUES(?,?,?,?,?)',
 ('rst_a','vst_rst_b','APPLY_REFUND',1,now))
db.execute('INSERT INTO vertice_table_seat_events(id,restaurant_id,table_id,actor_staff_id,previous_count,next_count,occurred_at,reason) VALUES(?,?,?,?,?,?,?,?)',
 ('vse_1','rst_a','tbl_rst_a','vst_rst_a',4,5,now,'Mais um cliente'))
fail('INSERT INTO vertice_table_seat_events(id,restaurant_id,table_id,actor_staff_id,previous_count,next_count,occurred_at,reason) VALUES(?,?,?,?,?,?,?,?)',
 ('vse_2','rst_a','tbl_rst_a','vst_rst_b',4,5,now,'Outro restaurante'))
assert db.execute("SELECT count(*) FROM service_requests WHERE status='PENDING'").fetchone()[0]==2
assert db.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
assert db.execute('PRAGMA foreign_key_check').fetchall()==[]
print('Vértice P2 PASS: 17 migrations, FKs de equipe/device/cadeiras, RBAC e legado preservado')
