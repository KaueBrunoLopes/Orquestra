"""Pacote 2: alteracoes SQL existentes, isolamento tenant, filtro de auditoria.
SQLite isolado com schema REAL do D1; sem rede, sem deploy e sem mutar homologacao.
"""
from pathlib import Path
import sqlite3,re

ROOT=Path(__file__).resolve().parents[3]
SOURCE=(ROOT/"services/api/src/index.ts").read_text(encoding="utf-8")
def quoted(marker,name):
 i=SOURCE.find(marker)
 assert i>=0, f"sql real ausente: {name}"
 q="'" if marker.startswith("db.prepare('") else '"'
 end=SOURCE.find(q,i+len(marker))
 assert end>=0,name
 return SOURCE[i+len(marker):end]
UPDATE_PASSWORD=quoted("db.prepare('UPDATE restaurant_accounts SET password_hash=?","atualizar senha")
UPDATE_PASSWORD="UPDATE restaurant_accounts SET password_hash=?"+UPDATE_PASSWORD
REVOKE_BY_PASSWORD=quoted('db.prepare("UPDATE auth_sessions SET revoked_at=? WHERE restaurant_id=? AND revoked_at IS NULL AND EXISTS','revogar todas')
REVOKE_BY_PASSWORD="UPDATE auth_sessions SET revoked_at=? WHERE restaurant_id=? AND revoked_at IS NULL AND EXISTS"+REVOKE_BY_PASSWORD
REVOKE_OTHERS=quoted("db.prepare('UPDATE auth_sessions SET revoked_at=? WHERE restaurant_id=? AND id<>?","revogar outras")
REVOKE_OTHERS="UPDATE auth_sessions SET revoked_at=? WHERE restaurant_id=? AND id<>?"+REVOKE_OTHERS
REVOKE_ONE=quoted("db.prepare('UPDATE auth_sessions SET revoked_at=? WHERE id=? AND restaurant_id=?","revogar individual")
REVOKE_ONE="UPDATE auth_sessions SET revoked_at=? WHERE id=? AND restaurant_id=?"+REVOKE_ONE
assert 'credentials_version=credentials_version+1' in UPDATE_PASSWORD
assert 'password_hash=?' in UPDATE_PASSWORD and 'credentials_version=?' in UPDATE_PASSWORD
assert "id<>?" in REVOKE_OTHERS and "restaurant_id=?" in REVOKE_ONE
assert "newEvent(db,auth.restaurant_id,'sync.required'" in SOURCE
assert "if(m==='GET'&&p==='/api/v1/admin/audit-logs')" in SOURCE
assert 'l.metadata' not in SOURCE[SOURCE.index("if(m==='GET'&&p==='/api/v1/admin/audit-logs')"):SOURCE.index("fail(404,'ROUTE_NOT_FOUND')")]

db=sqlite3.connect(":memory:")
db.row_factory=sqlite3.Row
db.execute("PRAGMA foreign_keys=ON")
for p in sorted((ROOT/"database/migrations").glob("*.sql")):db.executescript(p.read_text(encoding="utf-8"))
NOW="2026-11-20T12:00:00Z"
FUTURE="2026-11-21T12:00:00Z"
for rid in ("rst_a","rst_b"):
 db.execute("INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)",(rid,rid,rid,NOW))
 db.execute("INSERT INTO restaurant_accounts(id,restaurant_id,password_hash) VALUES(?,?,?)",("acct_"+rid,rid,"old-"+rid))
 db.execute("INSERT INTO restaurant_event_counters(restaurant_id,last_version) VALUES(?,0)",(rid,))
for sid,rid in (("rs_a1","rst_a"),("rs_a2","rst_a"),("rs_a3","rst_a"),("rs_b1","rst_b")):
 db.execute("INSERT INTO auth_sessions(id,restaurant_id,account_id,token_digest,created_at,expires_at,last_seen_at) VALUES(?,?,?,?,?,?,?)",
    (sid,rid,"acct_"+rid,"digest-"+sid,NOW,FUTURE,NOW))
assert db.execute(UPDATE_PASSWORD,("new-a","acct_rst_a","rst_a","old-rst_a",1)).rowcount==1
assert db.execute(UPDATE_PASSWORD,("bad-overwrite","acct_rst_a","rst_a","old-rst_a",1)).rowcount==0, "CAS impede troca concorrente"
assert db.execute(REVOKE_BY_PASSWORD,(NOW,"rst_a","acct_rst_a","rst_a","bad-overwrite",2)).rowcount==0
assert db.execute(REVOKE_BY_PASSWORD,(NOW,"rst_a","acct_rst_a","rst_a","new-a",2)).rowcount==3
assert db.execute("SELECT COUNT(*) FROM auth_sessions WHERE restaurant_id='rst_a' AND revoked_at=?", (NOW,)).fetchone()[0]==3
assert db.execute("SELECT COUNT(*) FROM auth_sessions WHERE restaurant_id='rst_b' AND revoked_at IS NULL").fetchone()[0]==1
# Restaura sessoes somente no banco de testes para isolar o caso revoke-others.
db.execute("UPDATE auth_sessions SET revoked_at=NULL WHERE restaurant_id='rst_a'")
assert db.execute(REVOKE_OTHERS,(NOW,"rst_a","rs_a1",FUTURE)).rowcount==2
assert db.execute("SELECT revoked_at FROM auth_sessions WHERE id='rs_a1'").fetchone()[0] is None
assert db.execute("SELECT COUNT(*) FROM auth_sessions WHERE restaurant_id='rst_b' AND revoked_at IS NULL").fetchone()[0]==1
assert db.execute(REVOKE_ONE,(NOW,"rs_b1","rst_a",FUTURE)).rowcount==0, "Tenant nao pode encerrar sessao de outro"
assert db.execute(REVOKE_ONE,(NOW,"rs_a1","rst_a",FUTURE)).rowcount==1
assert db.execute(REVOKE_ONE,(NOW,"rs_a1","rst_a",FUTURE)).rowcount==0
# Insere auditoria ficticia para exercitar a SELECT real com filtro e paginacao.
for i,(rid,action,actor) in enumerate([
 ("rst_a","OPERATOR_PASSWORD_CHANGED","RESTAURANT"),
 ("rst_a","OPERATOR_SESSION_REVOKED","RESTAURANT"),
 ("rst_b","TAG_BLOCK","ADMIN"),
 ("rst_a","OPERATOR_PASSWORD_CHANGED","RESTAURANT")
]):
 db.execute("INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at,metadata) VALUES(?,?,?,?,?,?,?,?,?)",
  ("aud_"+str(i),rid,actor,"actor_"+str(i),action,"RESTAURANT","target_"+str(i),NOW,'{"secret":"DO_NOT_EXPOSE"}'))
i=SOURCE.index("SELECT l.id,l.restaurant_id,r.name AS restaurant_name")
j=SOURCE.index("`",i)
AUDIT_SQL=SOURCE[i:j]
assert "${where}" in AUDIT_SQL and "l.metadata" not in AUDIT_SQL and "ORDER BY l.occurred_at DESC,l.id DESC" in AUDIT_SQL
query=AUDIT_SQL.replace("${where}","WHERE l.restaurant_id=? AND l.action=?")
results=db.execute(query,("rst_a","OPERATOR_PASSWORD_CHANGED",51,0)).fetchall()
assert len(results)==2 and all(row["restaurant_id"]=="rst_a" for row in results)
assert "metadata" not in results[0].keys()
assert len(db.execute(query,("rst_a","OPERATOR_PASSWORD_CHANGED",1,1)).fetchall())==1
assert not db.execute("PRAGMA foreign_key_check").fetchall()
assert db.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
print("PACOTE 2: PASS - troca condicional, revogacao geral/individual, isolamento de restaurantes e filtro de auditoria.")
print("LIMITE: SQL SQLite local nao substitui E2E autenticado Cloudflare MFA/navegador.")
