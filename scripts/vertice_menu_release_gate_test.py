"""MENU-P7: prova sintética do lote 0038–0040 e gate fail-closed."""
import json
import pathlib
import sqlite3
import subprocess
import sys
import tempfile
from vertice_menu_release_gate import MENU, backup, pending, rehearsal

root = pathlib.Path(__file__).resolve().parents[1]
# Reproduz exatamente o lote histórico, sem permitir que um novo release
# autorize migrações adicionais no gate anterior.
source = root / "database/migrations"
prefix = tempfile.TemporaryDirectory()
folder = pathlib.Path(prefix.name)
names = sorted(p.name for p in source.glob("*.sql"))[:40]
for name in names:
    (folder/name).write_bytes((source/name).read_bytes())
assert names[37:] == list(MENU) and len(names) == 40
reject_extra_folder = sorted(p.name for p in source.glob("*.sql"))[40:]
batch = "\n".join(MENU)
assert pending(batch) is True
assert pending("No migrations to apply") is False

def rejects(fn, *args):
    try:
        fn(*args)
    except ValueError:
        return
    raise AssertionError("invalid evidence accepted")

for bad in ("", "0037_public_menu_mode.sql", MENU[1], "\n".join(MENU[1:]), batch+"\n0041_fake.sql", batch+"\nNo migrations to apply"):
    rejects(pending, bad)
report = {"ok": True, "mode": "production-export", "localD1Restore": True, "integrity": True, "foreignKeyViolations": 0, "appliedMigrations": names[:37]}
backup(report, folder)
if reject_extra_folder:
    rejects(backup, report, source)
for field, val in (("mode","remote-export"),("localD1Restore",False),("integrity",False),("foreignKeyViolations",1),("appliedMigrations",names[:36]),("appliedMigrations",names[:38]),("appliedMigrations",names[:36]+names[37:38])):
    rejects(backup, {**report, field:val}, folder)
with tempfile.TemporaryDirectory() as temp:
    tmp=pathlib.Path(temp)
    db=sqlite3.connect(":memory:")
    for name in names[:37]:
        db.executescript((folder/name).read_text(encoding="utf-8"))
    db.execute("CREATE TABLE d1_migrations(id INTEGER PRIMARY KEY,name TEXT NOT NULL UNIQUE)")
    db.executemany("INSERT INTO d1_migrations(name) VALUES(?)",[(n,) for n in names[:37]])
    at="2026-12-09T12:00:00Z"
    for tenant in ("rst_a","rst_b"):
        db.execute("INSERT INTO restaurants(id,slug,name,status,created_at) VALUES(?,?,?,?,?)",(tenant,tenant,tenant,"ACTIVE",at))
        db.execute("INSERT INTO vertice_menu_categories(id,restaurant_id,name,created_at,updated_at) VALUES(?,?,?,?,?)",("vmc_"+tenant,tenant,"Refeicoes",at,at))
        db.execute("INSERT INTO vertice_menu_products(id,restaurant_id,category_id,name,price_cents,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",("vmp_"+tenant,tenant,"vmc_"+tenant,"Prato",2990,at,at))
        db.execute("INSERT INTO vertice_restaurant_modules(restaurant_id,updated_at) VALUES(?,?)",(tenant,at))
    db.commit()
    old_cols=[row[1] for row in db.execute("PRAGMA table_info(vertice_menu_products)")]
    old_select="SELECT "+",".join(old_cols)+" FROM vertice_menu_products ORDER BY id"
    before=db.execute(old_select).fetchall()
    flags=db.execute("SELECT * FROM vertice_restaurant_modules ORDER BY restaurant_id").fetchall()
    dump=tmp/"dump.sql"
    dump.write_text("\n".join(db.iterdump()),encoding="utf-8")
    out=tmp/"report.json"
    subprocess.run([sys.executable,str(root/"scripts/vertice_rehearse_production_migrations.py"),str(dump),str(folder),str(out)],check=True)
    result=json.loads(out.read_text())
    rehearsal(result)
    for field,val in (("before",36),("after",41),("pending",list(MENU[1:])),("mode","remote")):
        rejects(rehearsal,{**result,field:val})
    for name in MENU:
        db.executescript((folder/name).read_text(encoding="utf-8"))
    assert db.execute(old_select).fetchall()==before
    assert db.execute("SELECT * FROM vertice_restaurant_modules ORDER BY restaurant_id").fetchall()==flags
    assert db.execute("SELECT option_groups_json,featured,product_kind,offer_json FROM vertice_menu_products").fetchall()==[("[]",0,"PRODUCT","null")]*2
    assert db.execute("PRAGMA foreign_key_check").fetchall()==[]
    assert db.execute("PRAGMA integrity_check").fetchall()==[("ok",)]
    db.close()
workflow=(root/".github/workflows/deploy-producao.yml").read_text()
assert workflow.index("Build antes de qualquer escrita") < workflow.index("Backup independente de producao") < workflow.index("Ensaiar exclusivamente MENU-P7") < workflow.index("Aplicar exclusivamente migracoes aditivas MENU-P7") < workflow.index('npx --no-install wrangler deploy')
assert "VERTICE_MENU_PRODUCTION_APPROVED_SHA" in workflow and 'test "$APPROVED_MENU_SHA" = "$GITHUB_SHA"' in workflow
assert "git/ref/heads/chore/homolog-cloudflare" in workflow and "Orquestra - deploy homologacao" in workflow
assert "continue-on-error: true" not in workflow
print("PASS MENU-P7: lote exato, backup/ensaio, recusa de prefixos parciais, dados e modulos preservados (sintetico).")
