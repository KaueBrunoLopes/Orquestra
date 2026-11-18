"""Verifica migração 0004 em banco existente sem apagar tags e histórico."""
from pathlib import Path
import sqlite3
root=Path(__file__).resolve().parents[3]
con=sqlite3.connect(':memory:')
con.execute('PRAGMA foreign_keys=ON')
for name in ['0001_initial.sql','0002_security.sql','0003_mfa_recovery.sql']:
    con.executescript((root/'database/migrations'/name).read_text())
con.execute("INSERT INTO restaurants(id,slug,name,created_at) VALUES('rst_1','rest-um','Restaurante 1','2026-11-18T12:00:00Z')")
con.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES('tbl_1','rst_1','01','2026-11-18T12:00:00Z')")
con.execute("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES('nfc_1','rst_1','tbl_1','id-permanente-1234567890123456','2026-11-18T12:00:00Z')")
con.executescript((root/'database/migrations/0004_branding.sql').read_text())
r=con.execute('SELECT cover_url,primary_color,accent_color,welcome_message FROM restaurants WHERE id=?',('rst_1',)).fetchone()
assert r==(None,'#8B0F14','#F4EDE4','Como podemos ajudar?'),r
con.execute("UPDATE restaurants SET cover_url='https://cdn.exemplo.com/capa.webp',primary_color='#123456' WHERE id='rst_1'")
assert con.execute("SELECT public_tag_id FROM nfc_tags WHERE id='nfc_1'").fetchone()[0]=='id-permanente-1234567890123456'
assert con.execute('PRAGMA foreign_key_check').fetchall()==[]
print('Branding migration: PASS — existing restaurant preserved; NFC URL unchanged')
