"""ORQUESTRA A3: executar SQL real do catálogo com migrações D1 em SQLite.
Inclui >200 restaurantes, paginação determinística, status e busca literal.
"""
import re,sqlite3
from pathlib import Path
root=Path(__file__).resolve().parents[3]
source=(root/"services/api/src/adminCatalog.ts").read_text(encoding="utf8")
where=re.search(r"const ADMIN_CATALOG_WHERE=String.raw\x60(.+?)\x60;",source,re.S)
rows=re.search(r"export const ADMIN_CATALOG_ROWS_SQL=String.raw\x60(.+?)\x60;",source,re.S)
assert where and rows,"SQL de produção não localizado"
where=where.group(1)
count_sql="SELECT COUNT(*) AS total FROM restaurants r "+where
rows_sql=rows.group(1).replace("${ADMIN_CATALOG_WHERE}",where)
db=sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
for path in sorted((root/"database/migrations").glob("*.sql")):
 db.executescript(path.read_text(encoding="utf8"))
at="2026-11-20T00:00:00Z"
for i in range(211):
 rid=f"rst_{i:04d}"
 status="ACTIVE" if i%2==0 else "SUSPENDED"
 db.execute("INSERT INTO restaurants(id,slug,name,status,created_at) VALUES(?,?,?,?,?)",
            (rid,f"rest-{i:04d}",f"Restaurante {i:04d}",status,at))
db.execute("INSERT INTO restaurants(id,slug,name,status,created_at) VALUES(?,?,?,?,?)",
           ("rst_percent","cafe-percent","Café % Real","ACTIVE",at))
db.execute("INSERT INTO restaurants(id,slug,name,status,created_at) VALUES(?,?,?,?,?)",
           ("rst_underscore","cafe-underscore","Café _ Local","SUSPENDED",at))
db.execute("INSERT INTO tables(id,restaurant_id,label,status,created_at) VALUES(?,?,?,?,?)",
           ("t_1","rst_0000","01","ACTIVE",at))
db.execute("INSERT INTO tables(id,restaurant_id,label,status,created_at,disabled_at) VALUES(?,?,?,?,?,?)",
           ("t_2","rst_0000","02","BLOCKED",at,at))
def get(query="",status="ALL",page=0):
 like="%"+re.sub(r"([\\%_])",lambda m:"\\"+m.group(1),query)+"%"
 args=(query,like,like,status,status)
 total=db.execute(count_sql,args).fetchone()[0]
 result=db.execute(rows_sql,(*args,10,page*10)).fetchall()
 return total,result
total,first=get()
assert total==213,(total,first)
assert len(first)==10
assert first[0][1]=="Café % Real",first[0][1]
assert get(page=20)[1] and len(get(page=21)[1])==3
assert get(page=22)[1]==[]
assert get(status="ACTIVE")[0]==107
assert get(status="SUSPENDED")[0]==106
assert get(query="%")[0]==1
assert get(query="_")[0]==1
assert get(query="rest-0209")[0]==1
total,rows=get(query="Restaurante 0000")
assert total==1 and rows[0][-2]==2 and rows[0][-1] is None,(total,rows)
assert db.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
assert not db.execute("PRAGMA foreign_key_check").fetchall()
print("A3 PASS: SQL real, 213 estabelecimentos, paginação >200, status, busca literal, contagem de mesas e FKs")
