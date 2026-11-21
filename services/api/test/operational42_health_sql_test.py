"""4.2-A: diagnóstico do Cron/outbox em SQL D1 real, usando SQLite descartável.

Nenhuma consulta em homologação/produção, nenhuma credencial real.
"""
import sqlite3
from pathlib import Path
import re

ROOT=Path(__file__).resolve().parents[3]
CODE=(ROOT/"services/api/src/operationalHealth.ts").read_text(encoding="utf8")
API=(ROOT/"services/api/src/index.ts").read_text(encoding="utf8")
DB=sqlite3.connect(":memory:")
DB.row_factory=sqlite3.Row
DB.execute("PRAGMA foreign_keys=ON")
for migration in sorted((ROOT/"database/migrations").glob("*.sql")):
 DB.executescript(migration.read_text(encoding="utf8"))

def one(table,where="1=1"):
 return DB.execute("SELECT * FROM "+table+" WHERE "+where).fetchone()
def extract(name):
 m=re.search(r"export const "+name+r"=\s*(.*?);",CODE,re.S)
 assert m, name
 pieces=re.findall(r"'([^']*)'|\"([^\"]*)\"",m.group(1))
 assert pieces,name
 return "".join(a or b for a,b in pieces)

health=one("platform_job_health")
assert health and health["name"]=="hourly_maintenance"
assert health["last_status"]=="NOT_OBSERVED"
assert health["last_succeeded_at"] is None
assert DB.execute("SELECT COUNT(*) FROM platform_job_health").fetchone()[0]==1

try:
 DB.execute("INSERT INTO platform_job_health(name) VALUES('invalid_job')")
except sqlite3.IntegrityError:pass
else:raise AssertionError("O batimento deve ser único, sem múltiplos jobs")

now="2026-11-21T15:00:00.000Z"
start_sql=re.search(r'db\.prepare\("(UPDATE platform_job_health SET run_id=\?,last_started_at=\?,last_status=.RUNNING.[^"]*)"\)',CODE)
success_sql=re.search(r'db\.prepare\("(UPDATE platform_job_health SET last_status=.OK.[^"]*)"\)',CODE)
failed_sql=re.search(r'db\.prepare\("(UPDATE platform_job_health SET last_status=.FAILED.[^"]*)"\)',CODE)
assert start_sql and success_sql and failed_sql
start_sql,success_sql,failed_sql=start_sql.group(1),success_sql.group(1),failed_sql.group(1)
assert DB.execute(start_sql,("job_aaaaaaaaaaaa",now)).rowcount==1
assert one("platform_job_health")["last_status"]=="RUNNING"
assert DB.execute(success_sql,(now,now,"job_bbbbbbbbbbbb")).rowcount==0
assert one("platform_job_health")["last_status"]=="RUNNING"
assert DB.execute(success_sql,(now,now,"job_aaaaaaaaaaaa")).rowcount==1
assert one("platform_job_health")["last_status"]=="OK"
assert one("platform_job_health")["last_succeeded_at"]==now
assert DB.execute(start_sql,("job_cccccccccccc",now)).rowcount==1
assert DB.execute(failed_sql,(now,"job_cccccccccccc")).rowcount==1
assert one("platform_job_health")["last_status"]=="FAILED"
assert one("platform_job_health")["last_succeeded_at"]==now,"Uma falha não apaga o último sucesso"

DB.execute("INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)",
           ("rest_a","rest-a","Restaurante teste",now))
DB.execute("INSERT INTO restaurant_event_counters(restaurant_id,last_version) VALUES('rest_a',2)")
DB.execute("INSERT INTO event_outbox(id,restaurant_id,event_type,event_version,payload,created_at,attempts) VALUES(?,?,?,?,?,?,?)",
           ("evt1","rest_a","sync.required",1,'{"hidden":"PII"}',now,6))
DB.execute("INSERT INTO event_outbox(id,restaurant_id,event_type,event_version,payload,created_at,delivered_at,attempts) VALUES(?,?,?,?,?,?,?,?)",
           ("evt2","rest_a","sync.required",2,'{"hidden":"PII"}',now,now,0))
queue_sql=extract("ADMIN_PENDING_OUTBOX_SQL")
job_sql=extract("ADMIN_MAINTENANCE_SQL")
assert "payload" not in queue_sql.lower(), "API não deve consultar conteúdo de eventos"
assert "restaurant_id" not in queue_sql.lower()
assert DB.execute(queue_sql).fetchone()["pending_count"]==1
assert DB.execute(queue_sql).fetchone()["max_attempts"]==6
assert DB.execute(queue_sql).fetchone()["oldest_created_at"]==now
assert DB.execute(job_sql).fetchone()["last_status"]=="FAILED"

DB.execute("UPDATE event_outbox SET delivered_at=? WHERE id='evt1'",(now,))
assert DB.execute(queue_sql).fetchone()["pending_count"]==0
assert DB.execute(queue_sql).fetchone()["max_attempts"]==0
assert DB.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
assert not DB.execute("PRAGMA foreign_key_check").fetchall()
assert "ctx.waitUntil(runWithMaintenanceHeartbeat(env.DB,()=>purge(env),randomId('job_')))" in API
print("4.2-A PASS: batimento Cron, concorrência protegida, alertas agregados de outbox e nenhuma informação de cliente.")
