#!/usr/bin/env python3
import pathlib,sqlite3,json
from vertice_tomschef_profile import export_profile,production_summary
root=pathlib.Path(__file__).resolve().parents[1]
db=sqlite3.connect(":memory:");db.row_factory=sqlite3.Row
for migration in sorted((root/"database/migrations").glob("*.sql")): db.executescript(migration.read_text())
db.execute("INSERT INTO restaurants(id,slug,name,created_at) VALUES('a','tomschef','Tomschef','2026-12-07'),('b','other','Outro','2026-12-07')")
db.execute("INSERT INTO restaurant_guest_content(restaurant_id,content_json,updated_at) VALUES('a',?, '2026-12-07'),('b',?, '2026-12-07')",(json.dumps({"highlight":{"title":"Destaque"}}),json.dumps({"other":"NAO_EXPORTAR"})))
db.execute("INSERT INTO restaurant_accounts(id,restaurant_id,password_hash) VALUES('acc','a','HASH_NAO_EXPORTAR')")
db.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES('ta','a','01','2026-12-07'),('tb','b','02','2026-12-07')")
db.execute("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES('tag','a','ta','NAO_EXPORTAR_TAG_123456789','2026-12-07')")
profile=export_profile(db)
encoded=json.dumps(profile)
assert profile["restaurant"]["slug"]=="tomschef"
assert "Destaque" in encoded and "NAO_EXPORTAR" not in encoded
assert [r["label"] for r in profile["catalog"]["tables"]]==["01"]
assert production_summary(db)=={"destination":"existing","openTables":0,"tables":1,"activeTags":1}
db.execute("UPDATE restaurants SET name='Toms Chef' WHERE id='b'")
for fn in [export_profile,production_summary]:
    try: fn(db)
    except ValueError: pass
    else: raise AssertionError("ambiguous match allowed")
print("PASS: seleção isolada, exclusões e ambiguidade")
