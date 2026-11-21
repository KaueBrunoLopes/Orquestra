"""Valida query real do catálogo em SQLite local descartável; não usa D1 remoto."""
import re
import sqlite3
from pathlib import Path
root=Path(__file__).resolve().parents[3]
source=(root/"services/api/src/adminCatalog.ts").read_text(encoding="utf-8")
where_match=re.search(r"const ADMIN_CATALOG_WHERE=String.raw`([^`]+)`;",source)
rows_match=re.search(r"export const ADMIN_CATALOG_ROWS_SQL=String.raw`([^`]+)`;",source)
assert where_match and rows_match
query=rows_match.group(1).replace("$"+"{ADMIN_CATALOG_WHERE}",where_match.group(1))
conn=sqlite3.connect(":memory:")
conn.row_factory=sqlite3.Row
conn.executescript("""
CREATE TABLE restaurants(
 id TEXT PRIMARY KEY,name TEXT,slug TEXT,status TEXT,timezone TEXT,
 menu_url TEXT,logo_url TEXT,cover_url TEXT,primary_color TEXT,
 accent_color TEXT,welcome_message TEXT,welcome_subtitle TEXT,deleted_at TEXT
);
CREATE TABLE tables(id TEXT,restaurant_id TEXT,deleted_at TEXT);
CREATE TABLE service_requests(id TEXT,restaurant_id TEXT,created_at TEXT);
CREATE TABLE quick_requests(id TEXT,restaurant_id TEXT,created_at TEXT);
CREATE INDEX idx_service_tenant ON service_requests(restaurant_id,created_at);
CREATE INDEX idx_quick_tenant ON quick_requests(restaurant_id,created_at);
""")
for i in range(5):
 conn.execute("INSERT INTO restaurants(id,name,slug,status) VALUES(?,?,?,?)",
              (f"rst_{i}",f"Estabelecimento {i}",f"rest_{i}","SUSPENDED" if i==4 else "ACTIVE"))
 conn.execute("INSERT INTO tables(id,restaurant_id) VALUES(?,?)",(f"table_{i}",f"rst_{i}"))
conn.executemany("INSERT INTO service_requests(id,restaurant_id,created_at) VALUES(?,?,?)",[
 ("a","rst_0","2026-11-21T16:00:00.000Z"),
 ("b","rst_1","2026-11-21T18:50:00.000Z"),
 ("c","rst_2","2026-11-21T19:20:00.000Z")
])
conn.executemany("INSERT INTO quick_requests(id,restaurant_id,created_at) VALUES(?,?,?)",[
 ("q","rst_0","2026-11-21T19:40:00.000Z"),
 ("q2","rst_1","2026-11-21T17:10:00.000Z"),
 ("q3","rst_3","2026-11-21T19:25:00.000Z")
])
binds=("", "%%", "%%", "ALL", "ALL",10,0)
rows=[dict(x) for x in conn.execute(query,binds)]
assert len(rows)==5
byid={x["id"]:x for x in rows}
assert byid["rst_0"]["last_request_at"]=="2026-11-21T19:40:00.000Z"
assert byid["rst_1"]["last_request_at"]=="2026-11-21T18:50:00.000Z"
assert byid["rst_2"]["last_request_at"]=="2026-11-21T19:20:00.000Z"
assert byid["rst_3"]["last_request_at"]=="2026-11-21T19:25:00.000Z"
assert byid["rst_4"]["last_request_at"] is None
assert all(row["table_count"]==1 for row in rows)
assert len(list(conn.execute(query,("", "%%", "%%", "ALL", "ALL",2,0))))==2
filtered=list(conn.execute(query,("rest_3","%rest_3%","%rest_3%","ALL","ALL",10,0)))
assert len(filtered)==1 and filtered[0]["id"]=="rst_3"
conn.close()
print("PASS admin activity SQL: service+quick latest, null history, filters and pagination")
