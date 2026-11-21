"""Ordem NFC: migração aditiva 0010, isolamento tenant e versões concorrentes."""
import json
import sqlite3
from pathlib import Path

root=Path(__file__).resolve().parents[3]
db=sqlite3.connect(':memory:')
db.execute('PRAGMA foreign_keys=ON')
for path in sorted((root/'database/migrations').glob('*.sql')):
 db.executescript(path.read_text(encoding='utf8'))
at='2026-11-21T09:00:00Z'
for rid in ['rest_a','rest_b']:
 db.execute('INSERT INTO restaurants(id,slug,name,status,created_at) VALUES(?,?,?,?,?)',(rid,rid,rid,'ACTIVE',at))
 db.execute('INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)',('tbl_'+rid,rid,'01',at))
 db.execute('INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)',
            ('tag_'+rid,rid,'tbl_'+rid,'nfc_'+rid+'_abcdefghijklmnopqrstuv',at))
tags=db.execute('SELECT id,public_tag_id FROM nfc_tags ORDER BY id').fetchall()
order=['QUICK','BILL','WAITER','MENU']
payload=json.dumps(order)
sql="""INSERT INTO restaurant_nfc_button_order(restaurant_id,order_json,version,updated_at)
VALUES(?,?,1,?) ON CONFLICT(restaurant_id) DO UPDATE
SET order_json=excluded.order_json,version=restaurant_nfc_button_order.version+1,updated_at=excluded.updated_at
WHERE restaurant_nfc_button_order.version=?"""
db.execute(sql,('rest_a',payload,at,0))
assert db.execute('SELECT changes()').fetchone()[0]==1
assert db.execute('SELECT version FROM restaurant_nfc_button_order WHERE restaurant_id=?',('rest_a',)).fetchone()[0]==1
assert db.execute('SELECT COUNT(*) FROM restaurant_nfc_button_order WHERE restaurant_id=?',('rest_b',)).fetchone()[0]==0
db.execute(sql,('rest_a',json.dumps(['BILL','QUICK','MENU','WAITER']),at,1))
assert db.execute('SELECT changes()').fetchone()[0]==1
db.execute(sql,('rest_a',payload,at,1))
assert db.execute('SELECT changes()').fetchone()[0]==0
assert json.loads(db.execute('SELECT order_json FROM restaurant_nfc_button_order WHERE restaurant_id=?',('rest_a',)).fetchone()[0])==['BILL','QUICK','MENU','WAITER']
db.execute(sql,('rest_b',payload,at,0))
assert db.execute('SELECT changes()').fetchone()[0]==1
assert db.execute('SELECT version FROM restaurant_nfc_button_order WHERE restaurant_id=?',('rest_b',)).fetchone()[0]==1
for invalid in ['bad-json','{}','["MENU","WAITER"]','["MENU","BILL","QUICK","WAITER","OTHER"]']:
 try:db.execute('UPDATE restaurant_nfc_button_order SET order_json=? WHERE restaurant_id=?',(invalid,'rest_a'))
 except sqlite3.IntegrityError:pass
 else:raise AssertionError('Formato do JSON inválido aceito: '+invalid)
try:db.execute(sql,('missing',payload,at,0))
except sqlite3.IntegrityError:pass
else:raise AssertionError('FK de restaurante ausente')
assert db.execute('SELECT id,public_tag_id FROM nfc_tags ORDER BY id').fetchall()==tags
assert db.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
assert not db.execute('PRAGMA foreign_key_check').fetchall()
print('3.8-B1 PASS — isolamento, schema, edição concorrente, JSON, URLs NFC intactas')
