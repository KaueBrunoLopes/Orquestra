"""Etapa 3.8-A — banco D1 em SQLite descartável; sem acesso remoto."""
import json
import sqlite3
from pathlib import Path

root=Path(__file__).resolve().parents[3]
conn=sqlite3.connect(":memory:")
conn.execute("PRAGMA foreign_keys=ON")
for file in sorted((root/"database/migrations").glob("*.sql")):
 conn.executescript(file.read_text(encoding="utf8"))

now="2026-11-20T21:00:00Z"
for key in ["rst_alpha","rst_beta"]:
 conn.execute("INSERT INTO restaurants(id,slug,name,status,created_at) VALUES(?,?,?,?,?)",
              (key,key,key,"ACTIVE",now))

cfg={
 "wifi":{"enabled":True,"ssid":"Convidados","note":"Solicite senha à equipe"},
 "hours":{"enabled":True,"text":"Todos os dias"},
 "accessibility":{"enabled":False,"text":""},
 "notice":{"enabled":False,"text":""},
 "social":{name:{"enabled":False,"url":""} for name in
           ("instagram","facebook","tiktok","whatsapp","website")}
}
cfg["social"]["instagram"]={"enabled":True,"url":"https://www.instagram.com/exemplo"}
payload=json.dumps(cfg,ensure_ascii=False)
conn.execute("INSERT INTO restaurant_guest_content(restaurant_id,content_json,version,updated_at) VALUES(?,?,1,?)",
             ("rst_alpha",payload,now))
assert conn.execute("SELECT COUNT(*) FROM restaurant_guest_content WHERE restaurant_id='rst_beta'").fetchone()[0]==0
assert json.loads(conn.execute("SELECT content_json FROM restaurant_guest_content WHERE restaurant_id='rst_alpha'").fetchone()[0])==cfg
assert conn.execute("SELECT version FROM restaurant_guest_content WHERE restaurant_id='rst_alpha'").fetchone()[0]==1
# Uma edição simultânea com versão antiga não pode sobrescrever o registro.
sql="""INSERT INTO restaurant_guest_content(restaurant_id,content_json,version,updated_at) VALUES(?,?,1,?)
ON CONFLICT(restaurant_id) DO UPDATE
SET content_json=excluded.content_json,version=restaurant_guest_content.version+1,updated_at=excluded.updated_at
WHERE restaurant_guest_content.version=?"""
conn.execute(sql,("rst_alpha",payload,now,1))
assert conn.execute("SELECT changes()").fetchone()[0]==1
assert conn.execute("SELECT version FROM restaurant_guest_content WHERE restaurant_id='rst_alpha'").fetchone()[0]==2
conn.execute(sql,("rst_alpha",'{}',now,1))
assert conn.execute("SELECT changes()").fetchone()[0]==0
assert json.loads(conn.execute("SELECT content_json FROM restaurant_guest_content WHERE restaurant_id='rst_alpha'").fetchone()[0])==cfg
# Um restaurante novo começa sem informações públicas; nenhum dado do outro pode aparecer.
conn.execute(sql,("rst_beta",json.dumps(cfg,ensure_ascii=False),now,0))
assert conn.execute("SELECT changes()").fetchone()[0]==1
assert conn.execute("SELECT COUNT(*) FROM restaurant_guest_content").fetchone()[0]==2
try:
 conn.execute("INSERT INTO restaurant_guest_content(restaurant_id,content_json,version,updated_at) VALUES(?,?,1,?)",("rst_missing",payload,now))
except sqlite3.IntegrityError:
 pass
else:
 raise AssertionError("FK de isolamento ausente")
try:
 conn.execute("UPDATE restaurant_guest_content SET content_json='invalid-json' WHERE restaurant_id='rst_alpha'")
except sqlite3.IntegrityError:
 pass
else:
 raise AssertionError("CHECK json_valid ausente")
assert conn.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
assert not conn.execute("PRAGMA foreign_key_check").fetchall()
print("3.8-A PASS — JSON válido, tenant isolado, versão atômica, histórico intacto")
