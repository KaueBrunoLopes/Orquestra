"""Consulta de reconciliação 0005 com migrações reais em SQLite descartável."""
from pathlib import Path
import re
import sqlite3

root=Path(__file__).resolve().parents[1]
source=(root/"scripts/reconcile-homolog-0005.mjs").read_text(encoding="utf8")
match=re.search(r"export const STATUS_SQL=String\.raw\x60(.+?)\x60;",source,re.S)
assert match, "SQL de diagnóstico não identificado"
query=match.group(1)
connection=sqlite3.connect(":memory:")
connection.row_factory=sqlite3.Row
for index in range(1,6):
    files=list((root/"database/migrations").glob(f"{index:04d}_*.sql"))
    assert len(files)==1,(index,files)
    connection.executescript(files[0].read_text(encoding="utf8"))
connection.executescript("""CREATE TABLE d1_migrations(
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE,
 applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL);""")
for name in ["0001_initial.sql","0002_security.sql","0003_mfa_recovery.sql","0004_branding.sql"]:
    connection.execute("INSERT INTO d1_migrations(name) VALUES(?)",(name,))
row=dict(connection.execute(query).fetchone())
assert row["index_count"]==3,row
assert row["m5"]==0 and row["m6"]==0,row
assert row["missing_snapshots"]==0,row
assert row["subtitle_column"]==0,row
for key,value in row.items():
    if key not in ("m5","m6","subtitle_column","missing_snapshots","index_count"):
        assert value==1,(key,value)
print("OK — estrutura 0005, vínculos, índice e snapshots no schema real")
connection.close()
