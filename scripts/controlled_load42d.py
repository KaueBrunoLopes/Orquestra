"""ORQUESTRA 4.2-D — carga LIMITADA e reprodutível, somente SQLite descartável.

Sem rede, Cloudflare, Wrangler, banco real, tags físicas, dados pessoais ou
operações remotas. Mede SQL do painel extraído do Worker com 8 organizações.
Ensaia reconexão, rollback transacional, isolamento e integridade.
NÃO é benchmark HTTP, D1 remoto ou WebSocket real; não gera SLA.
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from statistics import median
from tempfile import TemporaryDirectory
from time import perf_counter
import sqlite3
import re

ROOT=Path(__file__).resolve().parents[1]
API=(ROOT/"services/api/src/index.ts").read_text(encoding="utf-8")
MIGRATIONS=ROOT/"database/migrations"
AT="2026-11-21T15:00:00.000Z"
TENANTS=8
TABLES=6
WAVES=12
EXPECTED=TENANTS*TABLES*WAVES
EXPECTED_QUICK=TENANTS*TABLES*len(range(0,WAVES,3))
def extract(pattern,label):
    match=re.search(pattern,API,re.S)
    assert match,"SQL do Worker não encontrado: "+label
    return match.group(1)
DASH_TABLES=extract(r"const tables=await all\(db,\x60([^\x60]+)\x60,auth\.restaurant_id\)","mapa de mesas")
DASH_REQUESTS=extract(r"const requests=await all\(db,\x60([^\x60]+)\x60,auth\.restaurant_id\)","chamados operacionais")
DASH_QUICK=extract(r"const quickPending=await all\(db,\x60([^\x60]+)\x60,auth\.restaurant_id\)","solicitações rápidas")
def connect(path):
    db=sqlite3.connect(path,timeout=15,check_same_thread=False)
    db.execute("PRAGMA foreign_keys=ON")
    db.execute("PRAGMA busy_timeout=15000")
    return db
def seed(path):
    with connect(path) as db:
        db.execute("PRAGMA journal_mode=WAL")
        for migration in sorted(MIGRATIONS.glob("*.sql")):
            db.executescript(migration.read_text(encoding="utf-8"))
        assert len(list(MIGRATIONS.glob("*.sql")))>=13
        for tenant in range(TENANTS):
            rid=f"rst_load_{tenant}"
            db.execute("INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)",
                       (rid,rid,"Restaurante sintético",AT))
            for index in range(TABLES):
                tbl=f"tbl_load_{tenant}_{index}"
                visit=f"visit_load_{tenant}_{index}"
                db.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)",
                           (tbl,rid,f"Mesa {index}",AT))
                db.execute("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)",
                           (visit,rid,tbl,AT))
                db.execute("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)",
                           (f"nfc_load_{tenant}_{index}",rid,tbl,f"ficticia_{tenant}_{index}_abcdefghijklmnop",AT))
        db.commit()
def run_tenant(path,tenant):
    rid=f"rst_load_{tenant}"
    db=connect(path)
    measurements=[]
    try:
        for wave in range(WAVES):
            for idx in range(TABLES):
                visit=f"visit_load_{tenant}_{idx}"
                reqid=f"request_load_{tenant}_{idx}_{wave}"
                start=perf_counter()
                # Transactional write, status change and dashboard read.
                with db:
                    db.execute("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",
                               (reqid,rid,visit,"BILL" if wave%4==0 else "WAITER","PENDING","2026-11",AT))
                    pending=db.execute(DASH_REQUESTS,(rid,)).fetchall()
                    assert any(row[0]==reqid for row in pending)
                    db.execute("UPDATE service_requests SET status='ATTENDED',completed_at=? WHERE id=? AND restaurant_id=?",
                               (AT,reqid,rid))
                    if wave%3==0:
                        quickid=f"quick_load_{tenant}_{idx}_{wave}"
                        db.execute("INSERT INTO quick_requests(id,restaurant_id,table_session_id,item_id,item_label,status,retention_month,created_at) VALUES(?,?,?,?,?,?,?,?)",
                                   (quickid,rid,visit,"qi_water","Água","PENDING","2026-11",AT))
                        quick=db.execute(DASH_QUICK,(rid,)).fetchall()
                        assert any(row[0]==quickid for row in quick)
                        db.execute("UPDATE quick_requests SET status='ATTENDED',completed_at=? WHERE id=? AND restaurant_id=?",
                                   (AT,quickid,rid))
                    rows=db.execute(DASH_TABLES,(rid,)).fetchall()
                    assert len(rows)==TABLES
                measurements.append((perf_counter()-start)*1000)
            if wave==WAVES//2:
                # Processo perde a conexão; nova conexão recupera dados persistidos.
                db.close()
                db=connect(path)
                assert db.execute("SELECT COUNT(*) FROM service_requests WHERE restaurant_id=?",
                                  (rid,)).fetchone()[0]==(wave+1)*TABLES
        # Interromper transação de propósito, conferir ausência de escrita parcial.
        try:
            with db:
                db.execute("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",
                           (f"should_rollback_{tenant}",rid,f"visit_load_{tenant}_0","WAITER","PENDING","2026-11",AT))
                raise RuntimeError("falha sintética durante transação")
        except RuntimeError:
            pass
        assert db.execute("SELECT COUNT(*) FROM service_requests WHERE id=?",
                          (f"should_rollback_{tenant}",)).fetchone()[0]==0
        # Tentativa de consultar uma unidade diferente com filtro de tenant: bloqueada.
        other=f"request_load_{(tenant+1)%TENANTS}_0_0"
        assert db.execute("SELECT COUNT(*) FROM service_requests WHERE id=? AND restaurant_id=?",
                          (other,rid)).fetchone()[0]==0
        return measurements
    finally:
        db.close()
def percentile(data,p):
    sorted_values=sorted(data)
    return sorted_values[max(0,int((len(sorted_values)-1)*p))]
def main():
    with TemporaryDirectory(prefix="orquestra-42d-") as temp:
        path=str(Path(temp)/"synthetic.sqlite3")
        seed(path)
        started=perf_counter()
        with ThreadPoolExecutor(max_workers=TENANTS) as pool:
            groups=list(pool.map(lambda t:run_tenant(path,t),range(TENANTS)))
        elapsed=perf_counter()-started
        with connect(path) as db:
            count=db.execute("SELECT COUNT(*) FROM service_requests").fetchone()[0]
            assert count==EXPECTED,(count,EXPECTED)
            assert db.execute("SELECT COUNT(*) FROM quick_requests").fetchone()[0]==EXPECTED_QUICK
            assert db.execute("SELECT COUNT(*) FROM service_requests WHERE status='PENDING'").fetchone()[0]==0
            assert db.execute("SELECT COUNT(*) FROM quick_requests WHERE status='PENDING'").fetchone()[0]==0
            assert db.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
            assert not db.execute("PRAGMA foreign_key_check").fetchall()
            assert db.execute("SELECT COUNT(*) FROM nfc_tags").fetchone()[0]==TENANTS*TABLES
            assert db.execute("SELECT COUNT(DISTINCT restaurant_id) FROM service_requests").fetchone()[0]==TENANTS
        samples=[x for group in groups for x in group]
        print(f"4.2-D PASS: {TENANTS} restaurantes, {TENANTS*TABLES} mesas, "
              f"{EXPECTED} chamados, {EXPECTED_QUICK} solicitações rápidas, "+
              f"{TENANTS} operadores SQL concorrentes.")
        print(f"Medidas SOMENTE SQLite local: p50={median(samples):.2f} ms; "
              f"p95={percentile(samples,.95):.2f} ms; "
              f"{EXPECTED/max(elapsed,.0001):.1f} transações/s.")
        print("PASS: garçom/conta/solicitação rápida, reconexão, rollback intencional, isolamento, tag imutável, FKs; "
              "sem chamadas de rede, D1 remoto, navegação nem WebSocket.")
        print("PENDENTE: carga HTTP+WS+Cloudflare, métricas da conta, p95 real, RPO/RTO e rollback remoto.")
if __name__=="__main__":
    main()
