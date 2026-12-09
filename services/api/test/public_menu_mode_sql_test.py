from pathlib import Path
import sqlite3
db=sqlite3.connect(':memory:')
db.execute('PRAGMA foreign_keys=ON')
root=Path(__file__).resolve().parents[3]
files=sorted((root/'database/migrations').glob('*.sql'))
for p in files:
 if p.name.startswith('0037'): break
 db.executescript(p.read_text())
for n in ('a','b'):
 db.execute("INSERT INTO restaurants(id,slug,name,created_at,menu_url) VALUES(?,?,?,?,?)",(n,n,n,'2026-12-07T00:00:00Z','https://example.com/menu'))
db.executescript((root/'database/migrations/0037_public_menu_mode.sql').read_text())
assert db.execute("SELECT public_menu_mode FROM restaurants ORDER BY id").fetchall()==[('AUTO',),('AUTO',)]
db.execute("UPDATE restaurants SET public_menu_mode='EXTERNAL' WHERE id='a'")
assert db.execute("SELECT public_menu_mode,menu_url FROM restaurants WHERE id='b'").fetchone()==('AUTO','https://example.com/menu')
try: db.execute("UPDATE restaurants SET public_menu_mode='INVALID' WHERE id='a'")
except sqlite3.IntegrityError: pass
else: raise AssertionError('invalid mode accepted')
assert db.execute('PRAGMA foreign_key_check').fetchall()==[]
print('UX17: migration additive, mode constraint, tenant isolation and existing links OK')
