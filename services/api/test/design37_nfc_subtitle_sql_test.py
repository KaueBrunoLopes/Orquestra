"""A2: migrar somente schema aditivo; preservar tag e título antigo."""
import sqlite3
from pathlib import Path
root=Path(__file__).resolve().parents[3]
migrations=root/"database/migrations"
db=sqlite3.connect(':memory:')
db.execute('PRAGMA foreign_keys=ON')
for name in ['0001_initial.sql','0002_security.sql','0003_mfa_recovery.sql',
             '0004_branding.sql','0005_table_tag_management.sql']:
 db.executescript((migrations/name).read_text(encoding='utf8'))
at='2026-11-20T12:00:00Z'
db.execute("INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)",('rst_demo','demo','Restaurante',at))
db.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)",('tbl_demo','rst_demo','01',at))
db.execute("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)",
 ('nfc_demo','rst_demo','tbl_demo','id-permanente-1234567890123456',at))
before=db.execute("SELECT welcome_message FROM restaurants WHERE id='rst_demo'").fetchone()[0]
assert before=='Como podemos ajudar?'
db.executescript((migrations/'0006_nfc_welcome_subtitle.sql').read_text(encoding='utf8'))
default=db.execute("SELECT welcome_subtitle FROM restaurants WHERE id='rst_demo'").fetchone()[0]
assert default=='Acesse nosso cardápio, chame o garçom ou peça a conta com facilidade.'
text='Seu atendimento, do seu jeito.'
db.execute("UPDATE restaurants SET welcome_subtitle=? WHERE id='rst_demo'",(text,))
assert db.execute("SELECT welcome_subtitle FROM restaurants WHERE id='rst_demo'").fetchone()[0]==text
assert db.execute("SELECT welcome_message FROM restaurants WHERE id='rst_demo'").fetchone()[0]==before
assert db.execute("SELECT public_tag_id FROM nfc_tags WHERE id='nfc_demo'").fetchone()[0]=='id-permanente-1234567890123456'
assert db.execute("PRAGMA integrity_check").fetchone()[0]=='ok'
assert not db.execute("PRAGMA foreign_key_check").fetchall()
print('A2 PASS — coluna aditiva, default, personalização e URL NFC preservadas')
