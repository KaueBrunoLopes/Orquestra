#!/usr/bin/env python3
"""Preflight offline e somente leitura. Exporta apenas configurações permitidas.
Nenhuma conexão remota, nenhum SQL de importação, nenhum dado de operação ou autenticação.
O JSON de saída pode conter senha de Wi-Fi de visitantes e deve ser cifrado antes de sair do runner.
"""
import argparse
import json
import pathlib
import sqlite3
import sys
import unicodedata

BRAND = ("slug","name","timezone","menu_url","logo_url","cover_url","primary_color","accent_color","welcome_message","welcome_subtitle")
SINGLE = {
 "restaurant_settings": ("sound_enabled","sound_id","table_view_mode"),
 "restaurant_guest_content": ("content_json",),
 "restaurant_quick_catalog": ("content_json",),
 "restaurant_nfc_button_order": ("order_json",),
 "restaurant_google_review_settings": ("enabled","review_url"),
 "restaurant_client_theme": ("theme_json","source"),
 "restaurant_campaigns": ("content_json",),
 "restaurant_satisfaction_settings": ("enabled",),
 "restaurant_waitlist_settings": ("enabled",), # não copia public_id de homologação
 "vertice_club_settings": ("active","program_name","earn_mode","points_per_real","visit_points","validity_months","rules_note"),
 "vertice_restaurant_modules": ("menu_enabled","orders_enabled","staff_enabled","kds_enabled","billing_enabled","manual_print_enabled","loyalty_enabled"),
 "restaurant_customer_settings": ("enabled",),
}
MULTIPLE = {
 "vertice_menu_categories": ("id","name","position","visible"),
 "vertice_menu_products": ("id","category_id","name","description","price_cents","photo_url","availability","position"),
 "vertice_club_rewards": ("id","name","description","points_cost","active"),
 "tables": ("id","label","status"),
}
def norm(value):
    return "".join(c for c in unicodedata.normalize("NFKD",value).casefold() if c.isascii() and c.isalnum())
def connect_dump(path):
    db=sqlite3.connect(":memory:")
    db.row_factory=sqlite3.Row
    db.executescript(pathlib.Path(path).read_text(encoding="utf-8"))
    if db.execute("PRAGMA integrity_check").fetchone()[0]!="ok":
        raise ValueError("invalid dump")
    return db
def identify(db):
    return [r for r in db.execute("SELECT id,slug,name,status,deleted_at FROM restaurants") if norm(r["slug"])=="tomschef" or norm(r["name"])=="tomschef"]
def present(db,table):
    return db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",(table,)).fetchone() is not None
def rows(db,table,cols,rid):
    if not present(db,table): return []
    where="restaurant_id=?"
    if table=="tables": where+=" AND deleted_at IS NULL"
    return [dict(r) for r in db.execute("SELECT "+",".join(cols)+" FROM "+table+" WHERE "+where,(rid,))]
def export_profile(db):
    matches=identify(db)
    if len(matches)!=1 or matches[0]["deleted_at"] is not None or matches[0]["status"]!="ACTIVE":
        raise ValueError("source missing, inactive or ambiguous")
    rid=matches[0]["id"]
    brand=dict(db.execute("SELECT "+",".join(BRAND)+" FROM restaurants WHERE id=?",(rid,)).fetchone())
    single={t:rows(db,t,c,rid) for t,c in SINGLE.items()}
    multiple={t:rows(db,t,c,rid) for t,c in MULTIPLE.items()}
    # Identificadores das mesas e categorias são referências de origem para um futuro mapeamento.
    # Não exporta IDs públicos NFC, credenciais, sessões, funcionários ou registros comerciais.
    return {"format":"TOORU_PROFILE_V1","restaurant":brand,"configuration":single,"catalog":multiple,
            "policy":{"entitlements":"review-before-activation","customerIdentity":"do-not-enable-without-legal-gate","nfc":"preserve-production-tags","staff":"reprovision"}}
def production_summary(db):
    matches=identify(db)
    if len(matches)>1: raise ValueError("destination ambiguous")
    if not matches: return {"destination":"not-found","openTables":0,"tables":0,"activeTags":0}
    r=matches[0];rid=r["id"]
    if r["deleted_at"] is not None: raise ValueError("destination archived")
    return {"destination":"existing","openTables":db.execute("SELECT count(*) FROM table_sessions WHERE restaurant_id=? AND closed_at IS NULL",(rid,)).fetchone()[0],
            "tables":db.execute("SELECT count(*) FROM tables WHERE restaurant_id=? AND deleted_at IS NULL",(rid,)).fetchone()[0],
            "activeTags":db.execute("SELECT count(*) FROM nfc_tags WHERE restaurant_id=? AND status='ACTIVE' AND retired_at IS NULL",(rid,)).fetchone()[0]}
def main():
    p=argparse.ArgumentParser()
    p.add_argument("mode",choices=("export","destination"))
    p.add_argument("dump")
    p.add_argument("output")
    p.add_argument("--summary")
    args=p.parse_args()
    try:
        db=connect_dump(args.dump)
        with db:
            if args.mode=="export":
                result=export_profile(db)
                summary={"source":"one-active-match","configurationSections":sum(bool(v) for v in result["configuration"].values()),
                         "catalogCounts":{k:len(v) for k,v in result["catalog"].items()}}
            else:
                result=production_summary(db)
                summary=result
        pathlib.Path(args.output).write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
        if args.summary: pathlib.Path(args.summary).write_text(json.dumps(summary,indent=2)+"\n",encoding="utf-8")
    except Exception:
        print("Preflight recusado: perfil ausente, ambíguo ou esquema inválido; nenhuma escrita remota.",file=sys.stderr)
        sys.exit(1)
if __name__=="__main__": main()
