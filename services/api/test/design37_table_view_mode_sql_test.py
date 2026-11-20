"""Etapa 3.7-B2 — migração aditiva e isolamento da preferência por restaurante."""
from pathlib import Path
import sqlite3

root=Path(__file__).resolve().parents[3]
folder=root/'database/migrations'
db=sqlite3.connect(':memory:')
db.execute('PRAGMA foreign_keys=ON')
for path in sorted(folder.glob('*.sql')):
 if path.name.startswith('0007_'):
  continue
 db.executescript(path.read_text(encoding='utf8'))

at='2026-11-20T22:00:00Z'
for rest in ['rest_a','rest_b']:
 db.execute('INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)',(rest,rest,rest,at))
 db.execute('INSERT INTO restaurant_settings(restaurant_id,sound_enabled,sound_id,updated_at) VALUES(?,?,?,?)',(rest,1,'soft',at))
 db.execute('INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)',('table_'+rest,rest,'01',at))
 db.execute('INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)',('tag_'+rest,rest,'table_'+rest,'tag-'+rest+'-abcdefghijklmnop',at))
before=db.execute('SELECT id,public_tag_id FROM nfc_tags ORDER BY id').fetchall()
db.executescript((folder/'0007_restaurant_table_view_mode.sql').read_text(encoding='utf8'))
assert db.execute("SELECT table_view_mode FROM restaurant_settings WHERE restaurant_id='rest_a'").fetchone()==('AUTO',)
assert db.execute("SELECT table_view_mode FROM restaurant_settings WHERE restaurant_id='rest_b'").fetchone()==('AUTO',)

db.execute("UPDATE restaurant_settings SET table_view_mode='COMPACT' WHERE restaurant_id='rest_a'")
assert db.execute("SELECT table_view_mode FROM restaurant_settings WHERE restaurant_id='rest_a'").fetchone()==('COMPACT',)
assert db.execute("SELECT table_view_mode FROM restaurant_settings WHERE restaurant_id='rest_b'").fetchone()==('AUTO',)
db.execute("UPDATE restaurant_settings SET table_view_mode='COMFORTABLE' WHERE restaurant_id='rest_a'")
assert db.execute("SELECT sound_enabled,sound_id,table_view_mode FROM restaurant_settings WHERE restaurant_id='rest_a'").fetchone()==(1,'soft','COMFORTABLE')

for invalid in ['INVALID','', 'compact']:
 try:
  db.execute("UPDATE restaurant_settings SET table_view_mode=? WHERE restaurant_id='rest_a'",(invalid,))
 except sqlite3.IntegrityError:
  pass
 else:
  raise AssertionError(f'modo inválido aceito: {invalid}')
assert db.execute("SELECT table_view_mode FROM restaurant_settings WHERE restaurant_id='rest_a'").fetchone()==('COMFORTABLE',)
assert db.execute('SELECT id,public_tag_id FROM nfc_tags ORDER BY id').fetchall()==before
assert db.execute('PRAGMA integrity_check').fetchone()==('ok',)
assert not db.execute('PRAGMA foreign_key_check').fetchall()
print('3.7-B2 OK: coluna aditiva, defaults, preferências isoladas, enum validado e NFC preservado')
