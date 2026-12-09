"""Gate de paridade de configuracao; sem rede, credenciais ou acesso a bancos."""
from pathlib import Path
import copy
import tomllib

root = Path(__file__).resolve().parents[1] / "services/api"
h, p = (tomllib.loads((root / f"wrangler.{env}.toml").read_text(encoding="utf-8")) for env in ("homolog", "production"))
assert h["name"] == "orquestra-homolog" and p["name"] == "vertice-producao"
assert h["vars"]["ENVIRONMENT"] == "homologation" and p["vars"]["ENVIRONMENT"] == "production"
assert h["workers_dev"] is True and p["workers_dev"] is False
assert p["routes"] == [{"pattern": "restaurante.toorusolucoes.com.br", "custom_domain": True}]
for config, name, origin in ((h, "orquestra-homolog-db", "https://orquestra-homolog.kauenegeko.workers.dev"), (p, "vertice-producao-db", "https://restaurante.toorusolucoes.com.br")):
    assert config["vars"]["APP_ORIGIN"] == config["vars"]["PUBLIC_TAG_ORIGIN"] == origin
    assert config["vars"]["CUSTOMER_IDENTITY_LEGAL_APPROVED"] == "true"
    assert config["ai"] == {"binding": "AI"}
    assert len(config["d1_databases"]) == 1 and config["d1_databases"][0]["database_name"] == name
    assert config["d1_databases"][0]["binding"] == "DB"
    assert config["durable_objects"]["bindings"] == [{"name": "ROOMS", "class_name": "RestaurantHub"}]
    assert {r["name"] for r in config["ratelimits"]} == {"TAG_OPEN_LIMIT", "CLIENT_REQUEST_LIMIT"}
assert h["d1_databases"][0]["database_id"] != p["d1_databases"][0]["database_id"]
assert {r["namespace_id"] for r in h["ratelimits"]}.isdisjoint({r["namespace_id"] for r in p["ratelimits"]})

def normalize(config):
    c = copy.deepcopy(config)
    for key in ("name", "workers_dev", "routes"):
        c.pop(key, None)
    for key in ("APP_ORIGIN", "PUBLIC_TAG_ORIGIN", "ENVIRONMENT"):
        del c["vars"][key]
    for db in c["d1_databases"]:
        for key in ("database_name", "database_id"):
            del db[key]
    for r in c["ratelimits"]:
        del r["namespace_id"]
    return c

a, b = normalize(h), normalize(p)
diff = sorted(k for k in a.keys() | b.keys() if a.get(k) != b.get(k))
assert not diff, "Divergencia funcional nao autorizada: " + ", ".join(diff)
print("Paridade funcional OK; destinos, bancos e contadores separados.")
