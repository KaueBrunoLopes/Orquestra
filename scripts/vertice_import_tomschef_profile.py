#!/usr/bin/env python3
"""New-tenant-only profile import. Plan and verify against local production snapshot first.
Only INSERTs; no credential, operational history, or old public tag transfer.
The remote batch is parameter-free SQL generated with strict identifiers and hex-encoded strings.
Never print the plan, source profile, API error payload or returned configuration values.
"""
import argparse, datetime, json, os, pathlib, re, secrets, sqlite3, sys, urllib.request, uuid
from vertice_tomschef_profile import BRAND, SINGLE, MULTIPLE, norm, connect_dump, production_summary
DB_ID="e784f8aa-5d54-4ee0-b0f3-5711a3335d40"
def ident(prefix): return prefix+str(uuid.uuid4())
def utc(): return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="milliseconds").replace("+00:00","Z")
def literal(v):
    if v is None: return "NULL"
    if type(v) is int: return str(v)
    if type(v) is str and "\x00" not in v: return "CAST(X'"+v.encode("utf-8").hex()+"' AS TEXT)"
    raise ValueError("unexpected value")
def validate_row(row, fields):
    if not isinstance(row,dict) or set(row)!=set(fields): raise ValueError("invalid row")
    for v in row.values(): literal(v)
    return dict(row)
def plan(profile,db):
    if profile.get("format")!="TOORU_PROFILE_V1" or production_summary(db)["destination"]!="not-found":
        raise ValueError("destination exists or format invalid")
    brand=validate_row(profile["restaurant"],BRAND)
    if norm(brand["slug"])!="tomschef" and norm(brand["name"])!="tomschef": raise ValueError("source identity")
    if not re.fullmatch(r"[-a-z0-9]{3,50}",brand["slug"]) or not 2<=len(brand["name"])<=120: raise ValueError("source slug/name")
    if "orquestra-homolog.kauenegeko.workers.dev" in json.dumps(profile,ensure_ascii=False).lower():
        raise ValueError("homolog URL must be reviewed before import")
    config=profile["configuration"];catalog=profile["catalog"]
    if set(config)!=set(SINGLE) or set(catalog)!=set(MULTIPLE): raise ValueError("invalid sections")
    rid=ident("rst_");at=utc();records=[]
    def add(table,values):
        if not re.fullmatch(r"[a-z_]+",table) or any(not re.fullmatch(r"[a-z_]+",k) for k in values): raise ValueError("invalid identifiers")
        records.append({"table":table,"row":values})
    add("restaurants",{"id":rid,**brand,"status":"SUSPENDED","created_at":at})
    add("restaurant_event_counters",{"restaurant_id":rid,"last_version":0})
    requested={}
    for table,fields in SINGLE.items():
        rows=config[table]
        if not isinstance(rows,list) or len(rows)>1: raise ValueError("invalid singleton")
        if not rows:
            if table=="restaurant_settings": add(table,{"restaurant_id":rid,"sound_enabled":1,"sound_id":"soft","table_view_mode":"AUTO","updated_at":at})
            continue
        row=validate_row(rows[0],fields)
        if table=="restaurant_client_theme": row["updated_by"]="system-profile-import"
        if table=="restaurant_waitlist_settings": row["public_id"]=secrets.token_urlsafe(24)
        if table=="restaurant_customer_settings": row["enabled"]=0
        if table=="vertice_club_settings": row["active"]=0
        if table=="vertice_restaurant_modules":
            requested=dict(row)
            # No staff account/PIN copied. Leave all dependent modules off; menu alone is safe.
            row={k:(v if k=="menu_enabled" else 0) for k,v in row.items()}
        add(table,{"restaurant_id":rid,**row,"updated_at":at})
    mapping={};labels=set()
    for table,fields in MULTIPLE.items():
        rows=catalog[table]
        if not isinstance(rows,list) or len(rows)>500: raise ValueError("invalid catalog size")
        for raw in rows:
            row=validate_row(raw,fields)
            old=row.pop("id")
            if not isinstance(old,str) or old in mapping: raise ValueError("duplicate source identity")
            if table=="vertice_menu_categories": prefix="vmc_"
            elif table=="vertice_menu_products":
                prefix="vmp_";old_category=row["category_id"]
                if old_category not in mapping: raise ValueError("missing source category")
                row["category_id"]=mapping[old_category]
            elif table=="vertice_club_rewards": prefix="vcr_"
            elif table=="tables":
                prefix="tbl_"
                if not isinstance(row["label"],str) or not 1<=len(row["label"])<=30 or row["label"] in labels: raise ValueError("invalid table label")
                labels.add(row["label"])
                # New tables begin clean; the restaurant remains suspended.
                row["status"]="ACTIVE"
            else: raise ValueError("unknown catalog")
            new=ident(prefix);mapping[old]=new
            add(table,{"id":new,"restaurant_id":rid,**row,"created_at":at,**({"updated_at":at} if table!="tables" else {})})
            if table=="tables":
                add("nfc_tags",{"id":ident("nfc_"),"restaurant_id":rid,"table_id":new,"public_tag_id":secrets.token_urlsafe(32),"created_at":at})
    add("audit_logs",{"id":ident("aud_"),"restaurant_id":rid,"actor_type":"SYSTEM","actor_ref":"production-profile-import","action":"RESTAURANT_PROFILE_IMPORTED","target_type":"RESTAURANT","target_id":rid,"occurred_at":at})
    if len(records)>1000: raise ValueError("batch too large")
    return {"format":"TOORU_IMPORT_PLAN_V1","restaurantId":rid,"records":records,"requestedModules":requested}
def inserts(p):
    for rec in p["records"]:
        row=rec["row"];table=rec["table"]
        cols=",".join(row);vals=",".join(literal(v) for v in row.values())
        if table=="restaurants":
            yield f"INSERT INTO {table}({cols}) SELECT {vals} WHERE NOT EXISTS (SELECT 1 FROM restaurants WHERE lower(replace(replace(replace(slug,'-',''),' ',''),'_',''))='tomschef' OR lower(replace(replace(replace(name,'-',''),' ',''),'_',''))='tomschef')"
        else: yield f"INSERT INTO {table}({cols}) VALUES({vals})"
def verify_queries(p):
    for rec in p["records"]:
        row=rec["row"];table=rec["table"]
        key="id" if "id" in row else "restaurant_id"
        yield "SELECT "+",".join(row)+" FROM "+table+" WHERE "+key+"="+literal(row[key]),row
def apply_local(db,p):
    db.execute("PRAGMA foreign_keys=ON")
    with db:
        for sql in inserts(p):
            if db.execute(sql).rowcount!=1: raise ValueError("insert conflict")
        if db.execute("PRAGMA integrity_check").fetchall()!=[("ok",)] or db.execute("PRAGMA foreign_key_check").fetchall(): raise ValueError("local integrity")
        for sql,want in verify_queries(p):
            got=db.execute(sql).fetchall()
            if len(got)!=1 or tuple(got[0])!=tuple(want.values()): raise ValueError("local readback mismatch")
def prepare(profile_path,dump_path,migrations,pout,report):
    db=connect_dump(dump_path)
    db.row_factory=None
    names=sorted(migrations.glob("*.sql"));applied=[r[0] for r in db.execute("SELECT name FROM d1_migrations ORDER BY id")]
    if applied!=[p.name for p in names[:len(applied)]] or len(applied)<30: raise ValueError("migration prefix")
    for f in names[len(applied):]: db.executescript(f.read_text(encoding="utf-8"))
    # production_summary expects named rows
    db.row_factory=sqlite3.Row
    profile=json.loads(profile_path.read_text(encoding="utf-8"))
    p=plan(profile,db)
    db.row_factory=None
    apply_local(db,p)
    pout.write_text(json.dumps(p,ensure_ascii=False),encoding="utf-8")
    counts={}
    for rec in p["records"]: counts[rec["table"]]=counts.get(rec["table"],0)+1
    report.write_text(json.dumps({"ok":True,"destination":"new-suspended","localReadback":True,"insertCounts":counts,"deferredModules":[k for k,v in p["requestedModules"].items() if v and k!="menu_enabled"],"customerIdentityEnabled":False,"clubActive":False},indent=2)+"\n",encoding="utf-8")
def query(batch):
    account=os.environ["CLOUDFLARE_ACCOUNT_ID"];token=os.environ["CLOUDFLARE_API_TOKEN"]
    if not re.fullmatch(r"[a-fA-F0-9]{32}",account) or not token: raise ValueError("missing credentials")
    req=urllib.request.Request("https://api.cloudflare.com/client/v4/accounts/"+account+"/d1/database/"+DB_ID+"/query",data=json.dumps({"batch":[{"sql":s} for s in batch]}).encode(),headers={"Authorization":"Bearer "+token,"Content-Type":"application/json"},method="POST")
    with urllib.request.urlopen(req,timeout=90) as response: result=json.load(response)
    if result.get("success") is not True or len(result.get("result",[]))!=len(batch) or any(r.get("success") is not True for r in result["result"]): raise ValueError("D1 request failed")
    return result["result"]
def apply_remote(path):
    p=json.loads(path.read_text(encoding="utf-8"))
    if p.get("format")!="TOORU_IMPORT_PLAN_V1": raise ValueError("invalid plan")
    sql=list(inserts(p))
    results=query(sql)
    if any(r.get("meta",{}).get("changes")!=1 for r in results): raise ValueError("unexpected insert count")
    checks=list(verify_queries(p))
    for res,(_,want) in zip(query([s for s,_ in checks]),checks):
        if res.get("results")!=[want]: raise ValueError("remote readback mismatch")
    print("PASS: perfil novo suspenso, todos os registros conferidos; credenciais e ativação pelo Admin.")
def main():
    p=argparse.ArgumentParser();p.add_argument("mode",choices=("prepare","apply"));p.add_argument("paths",nargs="+",type=pathlib.Path);a=p.parse_args()
    try:
        if a.mode=="prepare" and len(a.paths)==5: prepare(*a.paths)
        elif a.mode=="apply" and len(a.paths)==1: apply_remote(a.paths[0])
        else: raise ValueError("arguments")
    except Exception:
        print("Importação recusada ou não confirmada. Não repetir escrita sem verificar destino e evidências.",file=sys.stderr);sys.exit(1)
if __name__=="__main__": main()
