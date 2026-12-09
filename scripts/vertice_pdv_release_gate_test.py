"""PDV: ensaio 0040→0046 e gate fail-closed."""
import json
import pathlib
import sqlite3
import subprocess
import sys
import tempfile
from vertice_pdv_release_gate import PDV, backup, pending, rehearsal
root = pathlib.Path(__file__).resolve().parents[1]
folder = root / "database/migrations"
names = sorted(p.name for p in folder.glob("*.sql"))
assert len(names)==46 and names[40:]==list(PDV)
batch="\n".join(PDV)
assert pending(batch) is True and pending("No migrations to apply") is False
def rejects(fn,*args):
    try:
        fn(*args)
    except ValueError:
        return
    raise AssertionError("invalid evidence accepted")
for bad in ("", "0040_vertice_menu_presentation.sql", PDV[0], "\n".join(PDV[1:]),batch+"\n0047_fake.sql",batch+"\nNo migrations to apply"):
    rejects(pending,bad)
report={"ok":True,"mode":"production-export","localD1Restore":True,"integrity":True,"foreignKeyViolations":0,"appliedMigrations":names[:40]}
backup(report,folder)
for field,value in (("mode","synthetic"),("localD1Restore",False),("integrity",False),("foreignKeyViolations",1),("appliedMigrations",names[:39]),("appliedMigrations",names[:41])):
    rejects(backup,{**report,field:value},folder)
with tempfile.TemporaryDirectory() as temp:
    tmp=pathlib.Path(temp)
    db=sqlite3.connect(":memory:")
    db.execute("PRAGMA foreign_keys=ON")
    for name in names[:40]:
        db.executescript((folder/name).read_text(encoding="utf-8"))
    db.execute("CREATE TABLE d1_migrations(id INTEGER PRIMARY KEY,name TEXT NOT NULL UNIQUE)")
    db.executemany("INSERT INTO d1_migrations(name) VALUES(?)",[(n,) for n in names[:40]])
    at="2026-12-09T12:00:00Z"
    for tenant in ("rst_a","rst_b"):
        db.execute("INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)",(tenant,tenant,tenant,at))
        db.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)",("tbl_"+tenant,tenant,"01",at))
        db.execute("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)",("tag_"+tenant,tenant,"tbl_"+tenant,"synthetic-tag-"+tenant+"-1234567890",at))
        db.execute("INSERT INTO vertice_restaurant_modules(restaurant_id,menu_enabled,orders_enabled,staff_enabled,billing_enabled,updated_at) VALUES(?,1,1,1,1,?)",(tenant,at))
        db.execute("INSERT INTO vertice_menu_categories(id,restaurant_id,name,created_at,updated_at) VALUES(?,?,?,?,?)",("vmc_"+tenant,tenant,"Pratos",at,at))
        db.execute("INSERT INTO vertice_menu_products(id,restaurant_id,category_id,name,price_cents,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",("vmp_"+tenant,tenant,"vmc_"+tenant,"Prato",1299,at,at))
    db.commit()
    tracked=("restaurants","nfc_tags","vertice_restaurant_modules","vertice_menu_products","vertice_financial_entries","vertice_financial_closures")
    old={t:db.execute("SELECT * FROM "+t+" ORDER BY 1").fetchall() for t in tracked}
    dump=tmp/"dump.sql";dump.write_text("\n".join(db.iterdump()),encoding="utf-8")
    out=tmp/"report.json"
    subprocess.run([sys.executable,str(root/"scripts/vertice_rehearse_production_migrations.py"),str(dump),str(folder),str(out)],check=True)
    rehearsal(json.loads(out.read_text()))
    for name in PDV:
        db.executescript((folder/name).read_text(encoding="utf-8"))
    for table in tracked:
        assert db.execute("SELECT * FROM "+table+" ORDER BY 1").fetchall()==old[table],table
    assert db.execute("SELECT DISTINCT service_kind FROM tables").fetchall()==[("TABLE",)]
    assert db.execute("SELECT count(*) FROM vertice_cash_shift_settings").fetchone()[0]==0
    assert db.execute("SELECT count(*) FROM vertice_counter_config").fetchone()[0]==0
    assert db.execute("SELECT count(*) FROM vertice_pdv_preferences").fetchone()[0]==0
    assert db.execute("PRAGMA integrity_check").fetchall()==[("ok",)]
    assert db.execute("PRAGMA foreign_key_check").fetchall()==[]
    db.close()
workflow=(root/".github/workflows/deploy-producao.yml").read_text()
assert workflow.index("Build antes de qualquer escrita") < workflow.index("Backup independente de producao") < workflow.index("Ensaiar exclusivamente PDV") < workflow.index("Aplicar exclusivamente migracoes aditivas PDV") < workflow.index('npx --no-install wrangler deploy')
assert "VERTICE_PDV_PRODUCTION_APPROVED_SHA" in workflow and 'test "$APPROVED_PDV_SHA" = "$GITHUB_SHA"' in workflow
assert "git/ref/heads/chore/homolog-cloudflare" in workflow and "Orquestra - deploy homologacao" in workflow
assert "continue-on-error: true" not in workflow

print("PASS PDV: lote exato 0041–0046, backup, ensaio e dados preservados.")
