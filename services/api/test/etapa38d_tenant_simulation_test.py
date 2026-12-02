"""3.8-D Teste 3: simulação reproduzível de isolamento entre restaurantes A/B.

Executa SQL extraído do Worker e todas as migrações reais em SQLite EM MEMÓRIA.
Não acessa D1 remoto, não faz chamadas HTTP nem cria restaurantes em homologação.
"""
from pathlib import Path
import re
import sqlite3

ROOT=Path(__file__).resolve().parents[3]
API=(ROOT/"services/api/src/index.ts").read_text(encoding="utf-8")
AT="2026-11-21T15:00:00.000Z"
DONE="2026-11-21T15:05:00.000Z"
MONTH="2026-11"

def extract(pattern, label):
 match=re.search(pattern,API,re.S)
 assert match, "SQL real do Worker alterado ou não encontrado: "+label
 return match.group(1)

DASH_TABLES=extract(r"const tables=await all\(db,\x60([^\x60]+)\x60,auth\.restaurant_id\)", "mesas do painel")
DASH_REQUESTS=extract(r"const requests=await all\(db,\x60([^\x60]+)\x60,auth\.restaurant_id\)", "chamados do painel")
DASH_QUICK=extract(r"const quickPending=await all\(db,\x60([^\x60]+)\x60,auth\.restaurant_id\)", "pedidos rápidos do painel")
BILL_LOOKUP=extract(r"const request=await one\(db,\x60([^\x60]+)\x60,matched\[1\],auth\.restaurant_id\)", "busca protegida de conta")
QUICK_LOOKUP=extract(r"const quickRequest=await one\(db,\x60([^\x60]+)\x60,matched\[1\],auth\.restaurant_id\)", "busca protegida de pedido rápido")
BILL_ATTEND=extract(r"const operations:Prepared\[\]=\[db\.prepare\(\x60([^\x60]+)\x60\)\.bind\(at,auth\.id,request\.id,auth\.restaurant_id\)", "atendimento único")
QUICK_ATTEND=extract(r"db\.prepare\(\x60(UPDATE quick_requests SET status='ATTENDED'[^\x60]+)\x60\)\s*\.bind\(at,auth\.id,quickRequest\.id,auth\.restaurant_id,quickRequest\.table_session_id,auth\.restaurant_id\)", "concluir pedido rápido")
HISTORY=extract(r"const standardRows=await all\(db,\x60([^\x60]+)\x60,auth\.restaurant_id,month\)", "histórico de chamados")
QUICK_HISTORY=extract(r"const quickRows=await all\(db,\x60([^\x60]+)\x60,auth\.restaurant_id,month\)", "histórico rápido")

bill_route=API[API.index("matched=p.match(/^\\/api\\/v1\\/restaurant\\/requests\\/"):
               API.index("return json({status:'ATTENDED',tableReleased:bill&&!financialMode});")]
blocks=re.findall(r"operations\.push\(db\.prepare\(\x60([^\x60]+)\x60\)\s*\.bind\(",bill_route,re.S)
def bill_sql(fragment):
 matches=[sql for sql in blocks if fragment in sql]
 assert len(matches)==1,(fragment,len(matches))
 return matches[0]
CLOSE_WAITER=bill_sql("UPDATE service_requests SET status='CLOSED'")
CLOSE_QUICK=bill_sql("UPDATE quick_requests SET status='CLOSED'")
LOG_WAITER=bill_sql("SELECT 'rev_'||")
LOG_QUICK=bill_sql("INSERT INTO quick_request_events")
CLOSE_VISIT=bill_sql("UPDATE table_sessions SET closed_at=?")
REVOKE_GUEST=bill_sql("UPDATE client_sessions SET revoked_at=?")

db=sqlite3.connect(":memory:")
db.row_factory=sqlite3.Row
db.execute("PRAGMA foreign_keys=ON")
for migration in sorted((ROOT/"database/migrations").glob("*.sql")):
 db.executescript(migration.read_text(encoding="utf-8"))

for t in ("a","b"):
 rid="rst_"+t
 db.execute("INSERT INTO restaurants(id,slug,name,status,created_at) VALUES(?,?,?,?,?)",
            (rid,rid,"Restaurante "+t.upper(),"ACTIVE",AT))
 db.execute("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)",
            ("tbl_"+t,rid,"Mesa 01",AT))
 db.execute("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)",
            ("occ_"+t,rid,"tbl_"+t,AT))
 db.execute("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)",
            ("tag_"+t,rid,"tbl_"+t,"public_"+t+"_abcdefghijklmnopqrstuvwxy",AT))
 db.execute("INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at,nfc_tag_id,tag_access_epoch) VALUES(?,?,?,?,1,?,?,1)",
            ("cli_"+t,rid,"occ_"+t,"digest_"+t,AT,"tag_"+t))
 db.execute("INSERT INTO restaurant_google_review_settings(restaurant_id,enabled,review_url,version,updated_at) VALUES(?,1,?,1,?)",
            (rid,"https://g.page/r/Restaurant_"+t.upper()+"/review",AT))
 db.execute("INSERT INTO restaurant_settings(restaurant_id,sound_enabled,sound_id,updated_at) VALUES(?,?,?,?)",
            (rid,1,"classic" if t=="a" else "soft",AT))

# A chama garçom e pede conta; B pede água; A também pede água para
# verificar que apenas a pendência do restaurante A é encerrada com a conta.
for rid,tenant,kind in (("req_wait_a","a","WAITER"),("req_bill_a","a","BILL")):
 db.execute("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",
            (rid,"rst_"+tenant,"occ_"+tenant,kind,"PENDING",MONTH,AT))
 db.execute("INSERT INTO request_participants(restaurant_id,request_id,client_session_id,joined_at) VALUES(?,?,?,?)",
            ("rst_"+tenant,rid,"cli_"+tenant,AT))
for qid,t in (("qreq_water_a","a"),("qreq_water_b","b")):
 db.execute("INSERT INTO quick_requests(id,restaurant_id,table_session_id,item_id,item_label,status,retention_month,created_at) VALUES(?,?,?,?,?,?,?,?)",
            (qid,"rst_"+t,"occ_"+t,"qi_water","Água","PENDING",MONTH,AT))
 db.execute("INSERT INTO quick_request_participants(restaurant_id,request_id,client_session_id,joined_at) VALUES(?,?,?,?)",
            ("rst_"+t,qid,"cli_"+t,AT))

def ids(sql,*args):
 return [r["id"] for r in db.execute(sql,args).fetchall()]
def state(table,key):
 return db.execute("SELECT status FROM "+table+" WHERE id=?",(key,)).fetchone()[0]
def table(t):
 return db.execute(DASH_TABLES,("rst_"+t,)).fetchone()
def history(sql,t):
 return [r["id_chamado"] for r in db.execute(sql,("rst_"+t,MONTH)).fetchall()]
def session(t):
 return db.execute("SELECT ts.closed_at,cs.revoked_at FROM table_sessions ts JOIN client_sessions cs ON cs.table_session_id=ts.id WHERE ts.id=?",("occ_"+t,)).fetchone()

# Teste 3 — passo 1: cada painel recebe exclusivamente suas próprias mesas.
assert ids(DASH_TABLES,"rst_a")==["tbl_a"]
assert ids(DASH_TABLES,"rst_b")==["tbl_b"]
assert table("a")["pending_count"]==3 and table("b")["pending_count"]==1

# Passos 2/3: WAITER e BILL da A não chegam à B; água de B não chega à A.
assert set(ids(DASH_REQUESTS,"rst_a"))=={"req_wait_a","req_bill_a"}
assert ids(DASH_REQUESTS,"rst_b")==[]
assert ids(DASH_QUICK,"rst_a")==["qreq_water_a"]
assert ids(DASH_QUICK,"rst_b")==["qreq_water_b"]
assert not ids(QUICK_LOOKUP,"qreq_water_b","rst_a")
assert not ids(QUICK_LOOKUP,"qreq_water_a","rst_b")
assert not ids(BILL_LOOKUP,"req_bill_a","rst_b")
assert not ids(BILL_LOOKUP,"req_wait_a","rst_b")

# Operador de A não consegue atender uma solicitação rápida de B nem pelo ID.
assert db.execute(QUICK_ATTEND,(DONE,"operator_a","qreq_water_b","rst_a","occ_b","rst_a")).rowcount==0
assert state("quick_requests","qreq_water_b")=="PENDING"
# Operador de B também não consegue concluir conta A com identificador conhecido.
assert db.execute(BILL_ATTEND,(DONE,"operator_b","req_bill_a","rst_b")).rowcount==0
assert state("service_requests","req_bill_a")=="PENDING"

# Passo 4: conta de A dispara exatamente os SQLs da conclusão do Worker.
with db:
 assert db.execute(BILL_ATTEND,(DONE,"operator_a","req_bill_a","rst_a")).rowcount==1
 assert db.execute(CLOSE_WAITER,(DONE,"occ_a","rst_a","req_bill_a","req_bill_a","operator_a",DONE)).rowcount==1
 assert db.execute(LOG_WAITER,(DONE,"BILL_COMPLETED","occ_a","rst_a","req_bill_a",DONE)).rowcount==1
 assert db.execute(CLOSE_QUICK,(DONE,"occ_a","rst_a","req_bill_a","operator_a",DONE)).rowcount==1
 assert db.execute(LOG_QUICK,(DONE,"BILL_COMPLETED","occ_a","rst_a",DONE)).rowcount==1
 assert db.execute(CLOSE_VISIT,(DONE,"occ_a","rst_a","req_bill_a","operator_a",DONE)).rowcount==1
 assert db.execute(REVOKE_GUEST,(DONE,"occ_a","rst_a","occ_a",DONE)).rowcount==1

# Passo 5: a mesa de B, seu chamado rápido e sua sessão permanecem intactos.
assert state("service_requests","req_bill_a")=="ATTENDED"
assert state("service_requests","req_wait_a")=="CLOSED"
assert state("quick_requests","qreq_water_a")=="CLOSED"
assert state("quick_requests","qreq_water_b")=="PENDING"
assert ids(DASH_REQUESTS,"rst_a")==[]
assert ids(DASH_QUICK,"rst_a")==[]
assert ids(DASH_QUICK,"rst_b")==["qreq_water_b"]
assert table("a")["occupancy_id"] is None
assert table("a")["pending_count"]==0
assert table("b")["occupancy_id"]=="occ_b" and table("b")["pending_count"]==1
assert session("a")["closed_at"]==DONE and session("a")["revoked_at"]==DONE
assert session("b")["closed_at"] is None and session("b")["revoked_at"] is None
assert set(history(HISTORY,"a"))=={"req_wait_a","req_bill_a"}
assert history(HISTORY,"b")==[]
assert history(QUICK_HISTORY,"a")==["qreq_water_a"]
assert history(QUICK_HISTORY,"b")==[]
assert db.execute("SELECT review_url FROM restaurant_google_review_settings WHERE restaurant_id='rst_b'").fetchone()[0].endswith("Restaurant_B/review")
assert db.execute("SELECT sound_id FROM restaurant_settings WHERE restaurant_id='rst_b'").fetchone()[0]=="soft"
assert db.execute("SELECT COUNT(*) FROM request_events WHERE restaurant_id='rst_a' AND action='CLOSED'").fetchone()[0]==1
assert db.execute("SELECT COUNT(*) FROM quick_request_events WHERE restaurant_id='rst_a' AND action='CLOSED'").fetchone()[0]==1
assert db.execute("SELECT COUNT(*) FROM request_events WHERE restaurant_id='rst_b'").fetchone()[0]==0
assert db.execute("SELECT COUNT(*) FROM quick_request_events WHERE restaurant_id='rst_b'").fetchone()[0]==0
assert db.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
assert not db.execute("PRAGMA foreign_key_check").fetchall()

print("3.8-D TESTE 3 — SIMULAÇÃO SQL: PASSOU")
print("A: garçom + conta + água exibidos somente em A; ao concluir conta, mesa e pendências de A encerradas")
print("B: pedido de água preservado, mesa ocupada e sessão NFC ativa; nenhum registro alterado pelo fechamento de A")
print("TENTATIVAS CRUZADAS: pedidos A/B não retornados; atendimento rápido B por A e conta A por B rejeitados")
print("HISTÓRICO/CONFIGURAÇÕES: isolados; integridade SQLite e foreign keys válidas")
print("LIMITAÇÃO: teste com SQL real e banco descartável; NÃO é teste HTTP/Cloudflare/navegadores/WebSocket em produção")
