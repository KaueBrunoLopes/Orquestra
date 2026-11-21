"""3.8-E: link global TOORU, versão, privacidade e tags intactas em SQLite descartável."""
from pathlib import Path
import re
import sqlite3

root=Path(__file__).resolve().parents[3]
api=(root/"services/api/src/index.ts").read_text(encoding="utf8")
db=sqlite3.connect(":memory:")
db.row_factory=sqlite3.Row
db.execute("PRAGMA foreign_keys=ON")
for m in sorted((root/"database/migrations").glob("*.sql")):
 db.executescript(m.read_text(encoding="utf8"))

initial=db.execute("SELECT * FROM tooru_contact_settings WHERE id=1").fetchone()
assert initial is not None and initial["enabled"]==0 and initial["url"]=="" and initial["version"]==1
assert db.execute("SELECT COUNT(*) FROM tooru_contact_settings").fetchone()[0]==1

at="2026-11-21T13:00:00.000Z"
for tenant in ("rst_a","rst_b"):
 db.execute("INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)",(tenant,tenant,tenant,at))
 db.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)",
            ("tbl_"+tenant,tenant,"Mesa 01",at))
 db.execute("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)",
            ("tag_"+tenant,tenant,"tbl_"+tenant,"tag_"+tenant+"_abcdefghijklmnopqrstuvwxy",at))

tag_sql_match=re.search(
 r"const tag=await one\(db,\x60(SELECT n\.public_tag_id,n\.status AS tag_status.*?WHERE n\.public_tag_id=\?)\x60,matched\[1\]\);",
 api,re.S)
assert tag_sql_match,"A consulta pública NFC deve continuar utilizando SELECT isolado sem abrir visita"
tag_sql=tag_sql_match.group(1)
assert "LEFT JOIN tooru_contact_settings tc ON tc.id=1" in tag_sql
assert "tc.enabled AS tooru_contact_enabled" in tag_sql and "tc.url AS tooru_contact_url" in tag_sql
def get(tenant):
 return db.execute(tag_sql,("tag_"+tenant+"_abcdefghijklmnopqrstuvwxy",)).fetchone()
assert get("rst_a")["tooru_contact_enabled"]==0
assert get("rst_a")["tooru_contact_url"]==""

version_update="""UPDATE tooru_contact_settings SET enabled=?,url=?,version=version+1,updated_at=?
WHERE id=1 AND version=?"""
link="https://toorusolucoes.com.br/contato"
assert db.execute(version_update,(1,link,at,1)).rowcount==1
assert db.execute(version_update,(1,"https://outro.example",at,1)).rowcount==0,"Segunda edição deve gerar conflito"
assert db.execute("SELECT version FROM tooru_contact_settings WHERE id=1").fetchone()[0]==2

for tenant in ("rst_a","rst_b"):
 row=get(tenant)
 assert row["tooru_contact_enabled"]==1 and row["tooru_contact_url"]==link
 assert row["restaurant_status"]=="ACTIVE" or row["restaurant_status"]=="SUSPENDED"

# Desativação deve ocultar o botão sem apagar o link configurado.
assert db.execute(version_update,(0,link,at,2)).rowcount==1
assert get("rst_a")["tooru_contact_enabled"]==0 and get("rst_a")["tooru_contact_url"]==link
try:
 db.execute(version_update,(1,"",at,3))
except sqlite3.IntegrityError:
 pass
else:
 raise AssertionError("Link vazio não pode ser ativado")
try:
 db.execute("INSERT INTO tooru_contact_settings(id,enabled,url,version,updated_at) VALUES(2,0,'',1,?)",(at,))
except sqlite3.IntegrityError:
 pass
else:
 raise AssertionError("A configuração TOORU deve ser única")

assert db.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
assert not db.execute("PRAGMA foreign_key_check").fetchall()
print("3.8-E PASS: link TOORU oculto inicialmente, edição versionada, configuração global e URLs NFC preservadas.")
