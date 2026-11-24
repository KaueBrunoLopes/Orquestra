"""P0/P1 — executar 16 migrações D1 reais no SQLite descartável.
Sem D1 remoto, rede, dados reais ou alterações no painel legado.
"""
from pathlib import Path
import sqlite3

root=Path(__file__).resolve().parents[3]
db=sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
for migration in sorted((root/"database/migrations").glob("*.sql")):
 db.executescript(migration.read_text(encoding="utf8"))
at="2026-11-24T12:00:00Z"
for tenant in ("rst_a","rst_b"):
 db.execute("INSERT INTO restaurants(id,slug,name,status,created_at) VALUES(?,?,?,?,?)",
            (tenant,tenant,tenant,"ACTIVE",at))
 db.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)",
            ("tbl_"+tenant,tenant,"01",at))
 db.execute("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)",
            ("occ_"+tenant,tenant,"tbl_"+tenant,at))
 db.execute("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,retention_month,created_at) VALUES(?,?,?,?,?,?)",
            ("req_"+tenant,tenant,"occ_"+tenant,"WAITER","2026-11",at))

def invalid(query,args=()):
 try:
  db.execute(query,args)
 except sqlite3.IntegrityError:
  return
 raise AssertionError("Violação esperada não detectada: "+query[:120])

# Ausência de linha representa módulo DESLIGADO e não altera as sessões legadas.
assert db.execute("SELECT count(*) FROM vertice_restaurant_modules").fetchone()[0]==0
assert db.execute("SELECT count(*) FROM service_requests WHERE status='PENDING'").fetchone()[0]==2

# CHECKs não permitem ativar novos módulos sem dependências.
invalid("INSERT INTO vertice_restaurant_modules(restaurant_id,orders_enabled,updated_at) VALUES('rst_a',1,?)",(at,))
invalid("INSERT INTO vertice_restaurant_modules(restaurant_id,kds_enabled,updated_at) VALUES('rst_a',1,?)",(at,))
invalid("INSERT INTO vertice_restaurant_modules(restaurant_id,manual_print_enabled,updated_at) VALUES('rst_a',1,?)",(at,))
db.execute("INSERT INTO vertice_restaurant_modules(restaurant_id,updated_at) VALUES('rst_a',?)",(at,))
assert db.execute("SELECT menu_enabled,orders_enabled,kds_enabled,billing_enabled,manual_print_enabled FROM vertice_restaurant_modules WHERE restaurant_id='rst_a'").fetchone()==(0,0,0,0,0)
db.execute("UPDATE vertice_restaurant_modules SET menu_enabled=1,revision=revision+1 WHERE restaurant_id='rst_a'")
assert db.execute("SELECT menu_enabled FROM vertice_restaurant_modules WHERE restaurant_id='rst_a'").fetchone()[0]==1

cat_a="vmc_11111111-1111-4111-8111-111111111111"
cat_b="vmc_22222222-2222-4222-8222-222222222222"
for tenant,cat in [("rst_a",cat_a),("rst_b",cat_b)]:
 db.execute("INSERT INTO vertice_menu_categories(id,restaurant_id,name,created_at,updated_at) VALUES(?,?,?,?,?)",
            (cat,tenant,"Refeições",at,at))
 invalid("INSERT INTO vertice_menu_categories(id,restaurant_id,name,created_at,updated_at) VALUES(?,?,?,?,?)",
  ("vmc_"+tenant,tenant,"<",at,at)) # length 1

prod_a="vmp_33333333-3333-4333-8333-333333333333"
db.execute("""INSERT INTO vertice_menu_products
 (id,restaurant_id,category_id,name,description,price_cents,photo_url,availability,created_at,updated_at)
 VALUES(?,?,?,?,?,?,?,?,?,?)""",
 (prod_a,"rst_a",cat_a,"Prato 01","Arroz e carne",2990,None,"AVAILABLE",at,at))
# Tentativa de associar produto do restaurante B à categoria do restaurante A.
invalid("""INSERT INTO vertice_menu_products
 (id,restaurant_id,category_id,name,price_cents,created_at,updated_at)
 VALUES(?,?,?,?,?,?,?)""",
 ("vmp_44444444-4444-4444-8444-444444444444","rst_b",cat_a,"Invasão",1,at,at))
invalid("""INSERT INTO vertice_menu_products
 (id,restaurant_id,category_id,name,price_cents,created_at,updated_at)
 VALUES(?,?,?,?,?,?,?)""",
 ("vmp_55555555-5555-4555-8555-555555555555","rst_a",cat_a,"Negativo",-100,at,at))
invalid("""INSERT INTO vertice_menu_products
 (id,restaurant_id,category_id,name,price_cents,availability,created_at,updated_at)
 VALUES(?,?,?,?,?,?,?,?)""",
 ("vmp_66666666-6666-4666-8666-666666666666","rst_a",cat_a,"Status inválido",1999,"DELETED",at,at))
# Esgotar produto não altera o preço histórico e impede listagem como disponível.
db.execute("UPDATE vertice_menu_products SET availability='SOLD_OUT',revision=revision+1 WHERE id=? AND restaurant_id=?",
           (prod_a,"rst_a"))
assert db.execute("SELECT price_cents,availability,revision FROM vertice_menu_products WHERE id=?",(prod_a,)).fetchone()==(2990,"SOLD_OUT",2)
assert db.execute("SELECT count(*) FROM vertice_menu_products WHERE restaurant_id='rst_a' AND availability='AVAILABLE'").fetchone()[0]==0
assert db.execute("SELECT count(*) FROM vertice_menu_products WHERE restaurant_id='rst_b'").fetchone()[0]==0
# Testar que update sem versão concorrente afeta zero linhas.
cur=db.execute("UPDATE vertice_menu_products SET price_cents=?,revision=revision+1 WHERE id=? AND restaurant_id=? AND revision=?",
               (100,prod_a,"rst_a",1))
assert cur.rowcount==0
# Verificar que o catálogo original de serviços rápidos continua independente.
assert "restaurant_quick_catalog" in {
 r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
assert db.execute("SELECT count(*) FROM service_requests WHERE status='PENDING'").fetchone()[0]==2
assert db.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
assert db.execute("PRAGMA foreign_key_check").fetchall()==[]
print("Vértice P0/P1 PASS: 16 migrations aditivas, defaults OFF, dependências, FK tenants, preços, esgotados e legado")
