"""CR-02: corridas principais em SQLite multiconexao com SQL extraido do Worker.
Prova invariantes do banco sob operacoes simultaneas; nao substitui testes D1 real.
Nao acessa Cloudflare, dados ou credenciais de usuarios.
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Barrier
import re
import sqlite3

ROOT = Path(__file__).resolve().parents[3]
SOURCE = (ROOT / "services/api/src/index.ts").read_text(encoding="utf-8")
AT = "2026-11-20T12:00:00Z"
LATER = "2026-11-21T12:00:00Z"
TAG = "tag-aaaaaaaaaaaaaaaaaaaaaaaaaaaa"

def query(pattern, name):
    match = re.search(pattern, SOURCE, re.S)
    assert match is not None, f"SQL real nao encontrado: {name}"
    return match.group(1)

OPEN = query(r"db\.prepare\(`(INSERT OR IGNORE INTO table_sessions[^`]+)`\)\.bind\(occupancyId", "abertura NFC")
CREATE_REQUEST = query(r"db\.prepare\(`(INSERT OR IGNORE INTO service_requests[^`]+)`\)\.bind\(id,type,monthKey", "criacao de chamado")
COMPLETE = query(r"const operations:Prepared\[\]=\[db\.prepare\(`(UPDATE service_requests[^`]+)`\)\.bind\(at,auth\.id,request\.id,auth\.restaurant_id\)", "atendimento")
LOGIN = query(r"const result=await exec\(db,`(INSERT INTO auth_sessions[^`]+)`,sid,account\.restaurant_id", "limite de sessoes")

with TemporaryDirectory(prefix="orquestra-cr02-") as tmp:
    file = str(Path(tmp) / "race-test.sqlite3")
    seed = sqlite3.connect(file, timeout=20, isolation_level=None)
    seed.execute("PRAGMA foreign_keys=ON")
    for migration in sorted((ROOT / "database/migrations").glob("*.sql")):
        seed.executescript(migration.read_text(encoding="utf-8"))
    seed.execute("INSERT INTO restaurants(id,slug,name,status,created_at) VALUES('rst_a','rest-a','Restaurante A','ACTIVE',?)", (AT,))
    seed.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES('tbl_a','rst_a','A-01',?)",(AT,))
    seed.execute("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES('nfc_a','rst_a','tbl_a',?,?)",(TAG,AT))
    seed.execute("INSERT INTO restaurant_accounts(id,restaurant_id,password_hash) VALUES('acc_a','rst_a','hash-ficticio')")
    seed.commit()

    def run_parallel(n, operation):
        barrier = Barrier(n)
        def go(i):
            conn = sqlite3.connect(file, timeout=20, isolation_level=None)
            conn.execute("PRAGMA foreign_keys=ON")
            conn.execute("PRAGMA busy_timeout=20000")
            try:
                barrier.wait(timeout=10)
                conn.execute("BEGIN IMMEDIATE")
                affected = operation(conn,i)
                conn.execute("COMMIT")
                return affected
            except BaseException:
                if conn.in_transaction:
                    conn.rollback()
                raise
            finally:
                conn.close()
        with ThreadPoolExecutor(max_workers=n) as pool:
            return list(pool.map(go,range(n)))

    # Duas leituras da mesma tag nao criam duas ocupacoes abertas.
    opened = run_parallel(2,lambda db,i:
        db.execute(OPEN,(f"occ_{i}","rst_a","tbl_a",AT,"tbl_a",TAG)).rowcount)
    assert sorted(opened)==[0,1], f"duas ocupacoes: {opened}"
    occ = seed.execute("SELECT id FROM table_sessions WHERE restaurant_id='rst_a' AND closed_at IS NULL").fetchall()
    assert len(occ)==1, f"ocupacao unica violada: {occ}"
    occ_id = occ[0][0]

    for i in range(3):
        seed.execute("INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at) VALUES(?,?,?,?,1,?)",
                     (f"cli_{i}","rst_a",occ_id,f"clienthash_{i}",AT))
    seed.commit()

    # Tres clientes em paralelo: apenas uma solicitacao operacional WAITER.
    req_results=run_parallel(3,lambda db,i:
        db.execute(CREATE_REQUEST,(f"req_{i}","WAITER","2026-11",AT,f"cli_{i}")).rowcount)
    assert sorted(req_results)==[0,0,1], f"chamados duplicados: {req_results}"
    rows=seed.execute("SELECT id FROM service_requests WHERE table_session_id=? AND type='WAITER' AND status='PENDING'",(occ_id,)).fetchall()
    assert len(rows)==1
    req_id=rows[0][0]

    # Dois atendentes nao concluem o mesmo chamado duas vezes.
    complete_results=run_parallel(2,lambda db,i:
        db.execute(COMPLETE,(AT,f"rs_operator_{i}",req_id,"rst_a")).rowcount)
    assert sorted(complete_results)==[0,1], f"pedido concluido mais de uma vez: {complete_results}"
    assert seed.execute("SELECT status FROM service_requests WHERE id=?",(req_id,)).fetchone()[0]=="ATTENDED"

    # Quatro logins iniciados juntos: servidor deve admitir no maximo tres.
    login_results=run_parallel(4,lambda db,i:
        db.execute(LOGIN,(f"rs_{i}","rst_a","acc_a",f"hash_session_{i}",AT,LATER,AT,"rst_a",AT)).rowcount)
    assert sorted(login_results)==[0,1,1,1], f"limite de dispositivos excedido: {login_results}"
    assert seed.execute("SELECT count(*) FROM auth_sessions WHERE restaurant_id='rst_a' AND revoked_at IS NULL").fetchone()[0]==3

    seed.close()

print("CR-02: PASS — duas aberturas NFC, tres chamados do mesmo tipo, dois atendimentos e quatro logins concorrentes.")
print("LIMITACAO: concorrencia SQLite local; provas no runtime Cloudflare D1 continuam pendentes.")
