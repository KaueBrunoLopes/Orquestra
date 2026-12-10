#!/usr/bin/env python3
"""One-shot Tomschef catalog import. No schema/deployment changes. Never log database contents."""
import json, pathlib, sqlite3, sys, uuid, re
from vertice_tomschef_profile import connect_dump, norm, identify
from vertice_import_tomschef_profile import query, literal, utc

ROOT=pathlib.Path(__file__).resolve().parents[1]
DATA=ROOT/"ops/tomschef-catalog-2026-12-09.json"
def load():
    rows=json.loads(DATA.read_text(encoding="utf-8"))["products"]
    if len(rows)!=87 or len({r["category"] for r in rows})!=21: raise ValueError("payload size")
    seen=set()
    for r in rows:
        if set(r)!={"category","name","priceCents","photoUrl"}: raise ValueError("fields")
        for k,n in (("category",80),("name",120)):
            if not isinstance(r[k],str) or not 2<=len(r[k])<=n or re.search(r"[\x00-\x1f<>]",r[k]): raise ValueError("text")
        if type(r["priceCents"]) is not int or not 0<r["priceCents"]<=100000000: raise ValueError("price")
        if r["photoUrl"] is not None and not re.fullmatch(r"https://files\.menudino\.com/merchants/c5f11778-2faf-11ee-9964-0022483864db/items/images/small/[a-f0-9-]{36}_\d{14}\.webp",r["photoUrl"]): raise ValueError("photo")
        k=(norm(r["category"]),norm(r["name"]))
        if k in seen: raise ValueError("duplicate source")
        seen.add(k)
    return rows
def create_plan(db,rows):
    matches=identify(db)
    if len(matches)!=1 or matches[0]["deleted_at"] is not None or matches[0]["status"]!="ACTIVE": raise ValueError("destination missing/inactive/ambiguous")
    rid=matches[0]["id"]; rt=literal(rid); at=utc()
    mod=db.execute("SELECT menu_enabled FROM vertice_restaurant_modules WHERE restaurant_id=?",(rid,)).fetchone()
    if not mod or mod[0]!=1: raise ValueError("menu disabled")
    cats=[dict(x) for x in db.execute("SELECT id,name,position,revision,visible FROM vertice_menu_categories WHERE restaurant_id=?",(rid,))]
    prods=[dict(x) for x in db.execute("SELECT id,category_id,name,position,revision,price_cents,photo_url,availability FROM vertice_menu_products WHERE restaurant_id=?",(rid,))]
    cm={}; pm={}; newcats=[]; newprods=[]; updates=[]; verify=[]
    def uid(prefix,key): return prefix+str(uuid.uuid5(uuid.NAMESPACE_URL,"tooru/tomschef/catalog/"+rid+"/"+key))
    def unique(rows,key): 
        out={}
        for item in rows: out.setdefault(key(item),[]).append(item)
        return out
    cm=unique(cats,lambda c:norm(c["name"]))
    pm=unique(prods,lambda p:(p["category_id"],norm(p["name"])))
    catpos=max((x["position"] for x in cats),default=-1)+1
    mapped={}
    for row in rows:
        ck=norm(row["category"])
        if ck not in mapped:
            found=cm.get(ck,[])
            if len(found)>1: raise ValueError("ambiguous category")
            if found: cat=found[0]
            else:
                cat={"id":uid("vmc_",ck),"name":row["category"],"position":catpos,"visible":1}
                newcats.append(cat);catpos+=1
            mapped[ck]=cat
        cat=mapped[ck]; cid=cat["id"]; key=(cid,norm(row["name"]))
        found=pm.get(key,[])
        if len(found)>1: raise ValueError("ambiguous product")
        # Detect same-name existing item in another category rather than silently duplicating.
        if not found and any(norm(p["name"])==norm(row["name"]) for p in prods): raise ValueError("existing product in different category")
        if found:
            p=found[0]
            photo=p["photo_url"] or row["photoUrl"]
            if p["price_cents"]!=row["priceCents"] or p["photo_url"]!=photo:
                updates.append({"id":p["id"],"revision":p["revision"],"price_cents":row["priceCents"],"photo_url":photo})
            verify.append({"id":p["id"],"category_id":cid,"price_cents":row["priceCents"],"photo_url":photo,"availability":p["availability"]})
        else:
            pos=max([p["position"] for p in prods+newprods if p["category_id"]==cid],default=-1)+1
            p={"id":uid("vmp_",ck+"/"+norm(row["name"])),"category_id":cid,"name":row["name"],"price_cents":row["priceCents"],"photo_url":row["photoUrl"],"availability":"AVAILABLE","position":pos}
            newprods.append(p)
            verify.append({k:p[k] for k in ("id","category_id","price_cents","photo_url","availability")})
    if len(cats)+len(newcats)>150 or len(prods)+len(newprods)>750: raise ValueError("catalog limit")
    if any(x["position"]>9999 for x in newcats+newprods): raise ValueError("position limit")
    # Guard the entire observed catalog against concurrent edits. All changes gated by a fresh audit marker.
    marker="aud_"+str(uuid.uuid4())
    gate=["EXISTS(SELECT 1 FROM restaurants WHERE id="+rt+" AND status='ACTIVE' AND deleted_at IS NULL)",
          "EXISTS(SELECT 1 FROM vertice_restaurant_modules WHERE restaurant_id="+rt+" AND menu_enabled=1)"]
    for table,old in (("vertice_menu_categories",cats),("vertice_menu_products",prods)):
        gate.append("(SELECT count(*) FROM "+table+" WHERE restaurant_id="+rt+")="+str(len(old)))
        for row in old:
            gate.append("EXISTS(SELECT 1 FROM "+table+" WHERE restaurant_id="+rt+" AND id="+literal(row["id"])+" AND revision="+str(row["revision"])+")")
    # SQLite expression depth is bounded; use a JSON snapshot comparison for large catalogs.
    gate=gate[:2]
    for table,old in (("vertice_menu_categories",cats),("vertice_menu_products",prods)):
        expected=json.dumps([{"id":x["id"],"revision":x["revision"]} for x in old],separators=(",",":"))
        gate.append("(SELECT count(*) FROM "+table+" WHERE restaurant_id="+rt+")="+str(len(old)))
        gate.append("NOT EXISTS(SELECT 1 FROM json_each("+literal(expected)+") e WHERE NOT EXISTS(SELECT 1 FROM "+table+" t WHERE t.restaurant_id="+rt+" AND t.id=json_extract(e.value,'$.id') AND t.revision=json_extract(e.value,'$.revision')))")
    sql=[]; counts=[]
    def add(q,n): sql.append(q);counts.append(n)
    audit="EXISTS(SELECT 1 FROM audit_logs WHERE id="+literal(marker)+" AND restaurant_id="+rt+")"
    add("INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at) SELECT "+",".join(map(literal,[marker,rid,"SYSTEM","tomschef-catalog-import","VERTICE_CATALOG_IMPORTED","RESTAURANT",rid,at]))+" WHERE "+" AND ".join(gate),1)
    def bulk(table,records):
        if not records:return
        # Single INSERT SELECT from JSON, with a fixed safe field list, no SQL injection.
        data=[{**x,"restaurant_id":rid,"created_at":at,"updated_at":at} for x in records]
        keys=list(data[0])
        j=literal(json.dumps(data,ensure_ascii=False,separators=(",",":")))
        add("INSERT INTO "+table+"("+",".join(keys)+") SELECT "+",".join("json_extract(value,'$."+k+"')" for k in keys)+" FROM json_each("+j+") WHERE "+audit,len(records))
    bulk("vertice_menu_categories",newcats)
    bulk("vertice_menu_products",newprods)
    if updates:
        j=literal(json.dumps(updates,separators=(",",":")))
        add("UPDATE vertice_menu_products AS p SET price_cents=json_extract(e.value,'$.price_cents'),photo_url=json_extract(e.value,'$.photo_url'),revision=p.revision+1,updated_at="+literal(at)+" FROM json_each("+j+") e WHERE p.restaurant_id="+rt+" AND p.id=json_extract(e.value,'$.id') AND p.revision=json_extract(e.value,'$.revision') AND "+audit,len(updates))
    checks=[("SELECT id,category_id,price_cents,photo_url,availability FROM vertice_menu_products WHERE restaurant_id="+rt+" AND id="+literal(v["id"]),v) for v in verify]
    # Single readback to avoid excessive D1 queries.
    ids=literal(json.dumps([v["id"] for v in verify]))
    readback="SELECT id,category_id,price_cents,photo_url,availability FROM vertice_menu_products WHERE restaurant_id="+rt+" AND id IN (SELECT value FROM json_each("+ids+"))"
    return {"sql":sql,"counts":counts,"readback":readback,"expected":verify,"summary":{"products":len(verify),"categoriesCreated":len(newcats),"productsCreated":len(newprods),"productsUpdated":len(updates),"productsUnchanged":len(verify)-len(newprods)-len(updates),"preservedUnavailable":sum(v["availability"]!="AVAILABLE" for v in verify),"hiddenCategories":sum(not x["visible"] for x in mapped.values())}}
def check_rows(rows,expected):
    if sorted([dict(x) for x in rows],key=lambda x:x["id"])!=sorted(expected,key=lambda x:x["id"]):raise ValueError("readback mismatch")
def local(db,p):
    db.execute("PRAGMA foreign_keys=ON")
    with db:
        for sql,n in zip(p["sql"],p["counts"]):
            if db.execute(sql).rowcount!=n: raise ValueError("local conflict")
        check_rows(db.execute(p["readback"]).fetchall(),p["expected"])
        if db.execute("PRAGMA foreign_key_check").fetchall(): raise ValueError("foreign keys")
def synthetic():
    def make():
        db=sqlite3.connect(":memory:");db.row_factory=sqlite3.Row
        for f in sorted((ROOT/"database/migrations").glob("*.sql")):db.executescript(f.read_text())
        db.execute("INSERT INTO restaurants(id,slug,name,created_at) VALUES('s','tomschef','Tomschef','2026-12-09')")
        db.execute("INSERT INTO restaurants(id,slug,name,created_at) VALUES('o','other','Outro','2026-12-09')")
        db.execute("INSERT INTO vertice_restaurant_modules(restaurant_id,menu_enabled,updated_at) VALUES('s',1,'2026-12-09')")
        db.execute("INSERT INTO vertice_menu_categories(id,restaurant_id,name,position,created_at,updated_at) VALUES('vmc_existing','s','ENTRADAS',0,'2026-12-09','2026-12-09')")
        db.execute("INSERT INTO vertice_menu_products(id,restaurant_id,category_id,name,price_cents,description,created_at,updated_at) VALUES('vmp_existing','s','vmc_existing','BATATA FRITA GRANDE',123,'Keep','2026-12-09','2026-12-09')")
        db.execute("INSERT INTO vertice_menu_categories(id,restaurant_id,name,position,created_at,updated_at) VALUES('vmc_other','o','ENTRADAS',0,'2026-12-09','2026-12-09')")
        db.commit();return db
    db=make();p=create_plan(db,load());local(db,p)
    assert p["summary"]["productsCreated"]==86 and p["summary"]["productsUpdated"]==1
    assert tuple(db.execute("SELECT price_cents,description FROM vertice_menu_products WHERE id='vmp_existing'").fetchone())==(3900,"Keep")
    assert db.execute("SELECT count(*) FROM vertice_menu_categories WHERE restaurant_id='o'").fetchone()[0]==1
    repeat=create_plan(db,load());assert repeat["summary"]["productsCreated"]==repeat["summary"]["productsUpdated"]==0
    db2=make();p2=create_plan(db2,load());db2.execute("UPDATE vertice_menu_products SET revision=revision+1 WHERE id='vmp_existing'");db2.commit()
    try:local(db2,p2)
    except ValueError:pass
    else:raise AssertionError("concurrency guard")
    assert db2.execute("SELECT count(*) FROM vertice_menu_products").fetchone()[0]==1
    print("PASS: 87 products, isolated tenant, preserved metadata, idempotency, stale catalog rejected")
def main():
    mode=sys.argv[1]
    if mode=="test": synthetic();return
    if mode=="prepare":
        db=connect_dump(sys.argv[2])
        names=[p.name for p in sorted((ROOT/"database/migrations").glob("*.sql"))]
        if [r[0] for r in db.execute("SELECT name FROM d1_migrations ORDER BY id")]!=names:raise ValueError("schema mismatch")
        p=create_plan(db,load());local(db,p)
        pathlib.Path(sys.argv[3]).write_text(json.dumps(p,ensure_ascii=False))
        print(json.dumps(p["summary"]))
    elif mode=="apply":
        p=json.loads(pathlib.Path(sys.argv[2]).read_text())
        # Existing D1 helper sends one transactional batch to the fixed production database.
        res=query(p["sql"])
        if [r.get("meta",{}).get("changes") for r in res]!=p["counts"]:raise ValueError("write count mismatch; inspect before retry")
        check_rows(query([p["readback"]])[0]["results"],p["expected"])
        print("PASS: production catalog verified; "+json.dumps(p["summary"]))
    else:raise ValueError("mode")
if __name__=="__main__":
    try:main()
    except Exception:
        print("Import refused or not confirmed; no automatic retry. Inspect gate/readback.",file=sys.stderr)
        sys.exit(1)
