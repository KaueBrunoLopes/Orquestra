#!/usr/bin/env python3
import pathlib,sqlite3,json
from vertice_tomschef_profile import export_profile
from vertice_import_tomschef_profile import plan,apply_local
root=pathlib.Path(__file__).resolve().parents[1]
def db():
    x=sqlite3.connect(":memory:");x.row_factory=sqlite3.Row
    for f in sorted((root/"database/migrations").glob("*.sql")): x.executescript(f.read_text())
    return x
source=db();dest=db()
source.execute("INSERT INTO restaurants(id,slug,name,created_at) VALUES('s','tomschef','Tomschef','2026-12-07')")
source.execute("INSERT INTO restaurant_guest_content(restaurant_id,content_json,updated_at) VALUES('s',?, '2026-12-07')",(json.dumps({"hello":"Test ' ; DROP TABLE restaurants; --"}),))
source.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES('old','s','01','2026-12-07')")
source.execute("INSERT INTO vertice_restaurant_modules(restaurant_id,menu_enabled,staff_enabled,orders_enabled,kds_enabled,updated_at) VALUES('s',1,1,1,1,'2026-12-07')")
dest.execute("INSERT INTO restaurants(id,slug,name,created_at) VALUES('keep','other','Outro','2026-12-07')")
dest.commit()
p=plan(export_profile(source),dest);dest.row_factory=None
apply_local(dest,p)
assert dest.execute("SELECT status FROM restaurants WHERE slug='tomschef'").fetchone()==("SUSPENDED",)
assert dest.execute("SELECT menu_enabled,staff_enabled,orders_enabled,kds_enabled FROM vertice_restaurant_modules").fetchone()==(1,0,0,0)
assert dest.execute("SELECT count(*) FROM restaurant_accounts").fetchone()==(0,)
assert dest.execute("SELECT count(*) FROM nfc_tags").fetchone()==(1,)
assert dest.execute("SELECT count(*) FROM restaurants").fetchone()==(2,)
dest.row_factory=sqlite3.Row
try: plan(export_profile(source),dest)
except ValueError: pass
else: raise AssertionError("existing destination accepted")
print("PASS: importação isolada, novos IDs, proteção de módulos e conflito de destino")
