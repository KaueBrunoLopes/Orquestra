"""4.1-C: controles persistentes REAL D1 SQL em SQLite sem rede.

Valida contadores por janela, MFA TOTP anti-replay, código de recuperação
de uso único, expiração e revogação. Não acessa homologação/produção.
"""
from pathlib import Path
import re
import sqlite3
import hashlib

ROOT=Path(__file__).resolve().parents[3]
SRC=(ROOT/"services/api/src/index.ts").read_text(encoding="utf8")

def sql(pattern,label):
 m=re.search(pattern,SRC,re.S)
 assert m is not None, "SQL do Worker não localizado: "+label
 return m.group(1)

RATE=sql(r"await exec\(db,\x60(INSERT INTO security_rate_limits[^\x60]+)\x60,scope,key,window\)", "contador de rate limit")
MFA_TOTP_SESSION=sql(
 r"db\.prepare\('(UPDATE admin_sessions SET mfa_verified=1,expires_at=\?[^']+totp_last_step<\?\))'\)\.bind\(extended,session\.id,admin!\.id,admin!\.id,admin!\.totp_secret_enc,step\)",
 "sessão MFA TOTP")
MFA_TOTP_STEP=sql(r"db\.prepare\('(UPDATE admin_accounts SET totp_last_step=\? WHERE id=\? AND totp_secret_enc=\? AND totp_last_step<\?)'\)", "marcar passo TOTP")
RECOVERY_USE=sql(r"db\.prepare\('(UPDATE admin_recovery_codes SET used_at=\?,used_by_session_id=\? WHERE admin_id=\? AND code_digest=\? AND used_at IS NULL)'\)", "consumo de recuperação")
RECOVERY_SESSION=sql(
 r"db\.prepare\(\x60(UPDATE admin_sessions SET mfa_verified=1,expires_at=\?[^\x60]+used_by_session_id=\?\))\x60\)\s*\.bind\(extended,session\.id,session\.admin_id,session\.admin_id,codeDigest,session\.id\)",
 "sessão MFA por recuperação")
assert "ON CONFLICT(scope,key_digest)" in RATE
assert "attempts=CASE WHEN window_start=excluded.window_start THEN attempts+1 ELSE 1 END" in RATE

db=sqlite3.connect(":memory:")
db.row_factory=sqlite3.Row
db.execute("PRAGMA foreign_keys=ON")
for migration in sorted((ROOT/"database/migrations").glob("*.sql")):
 db.executescript(migration.read_text(encoding="utf8"))

NOW="2026-11-21T15:00:00.000Z"
EXT="2026-11-21T23:00:00.000Z"
ADMIN="admin_ficticio"
db.execute("INSERT INTO admin_accounts(id,email_normalized,password_hash,totp_secret_enc,created_at) VALUES(?,?,?,?,?)",
           (ADMIN,"admin@example.invalid","hash-inerte","cipher-inerte",NOW))
for sid in ("as_1","as_2","as_3","as_4"):
 db.execute("INSERT INTO admin_sessions(id,admin_id,token_digest,expires_at,mfa_verified) VALUES(?,?,?,?,0)",
            (sid,ADMIN,"hash_"+sid,EXT))
CODE_DIGEST=hashlib.sha256(b"codigo-ficticio-de-teste").hexdigest()
db.execute("INSERT INTO admin_recovery_codes(admin_id,code_digest) VALUES(?,?)",(ADMIN,CODE_DIGEST))

# Conta por escopo + identificador (hashed), sem reset por header X-Forwarded-For.
key=hashlib.sha256(b"unknown:restaurante-a").hexdigest()
window="2026-11-21T15:00:00.000Z"
for expected in range(1,10):
 db.execute(RATE,("restaurant-login",key,window))
 n=db.execute("SELECT attempts FROM security_rate_limits WHERE scope=? AND key_digest=?",
              ("restaurant-login",key)).fetchone()[0]
 assert n==expected
 assert (n>8)==(expected==9), "Nona tentativa deve ser bloqueada"
# Outro login/scope mantém contador independente.
db.execute(RATE,("admin-login",key,window))
assert db.execute("SELECT attempts FROM security_rate_limits WHERE scope='admin-login'").fetchone()[0]==1
next_window="2026-11-21T15:15:00.000Z"
db.execute(RATE,("restaurant-login",key,next_window))
assert db.execute("SELECT attempts FROM security_rate_limits WHERE scope='restaurant-login'").fetchone()[0]==1

# A verificação TOTP usa transação: passo aprovado numa sessão impede replay
# do mesmo passo em outra sessão (sem atravessar a janela de 30 segundos).
step=123456
with db:
 assert db.execute(MFA_TOTP_SESSION,(EXT,"as_1",ADMIN,ADMIN,"cipher-inerte",step)).rowcount==1
 assert db.execute(MFA_TOTP_STEP,(step,ADMIN,"cipher-inerte",step)).rowcount==1
assert db.execute("SELECT mfa_verified FROM admin_sessions WHERE id='as_1'").fetchone()[0]==1
with db:
 assert db.execute(MFA_TOTP_SESSION,(EXT,"as_2",ADMIN,ADMIN,"cipher-inerte",step)).rowcount==0
 assert db.execute(MFA_TOTP_STEP,(step,ADMIN,"cipher-inerte",step)).rowcount==0
assert db.execute("SELECT mfa_verified FROM admin_sessions WHERE id='as_2'").fetchone()[0]==0
with db:
 assert db.execute(MFA_TOTP_SESSION,(EXT,"as_2",ADMIN,ADMIN,"cipher-inerte",step+1)).rowcount==1
 assert db.execute(MFA_TOTP_STEP,(step+1,ADMIN,"cipher-inerte",step+1)).rowcount==1

# Código de recuperação só pode ser consumido 1x e vincula-se à sessão
# autenticada; outra sessão não obtém MFA com o mesmo digest.
with db:
 assert db.execute(RECOVERY_USE,(NOW,"as_3",ADMIN,CODE_DIGEST)).rowcount==1
 assert db.execute(RECOVERY_SESSION,(EXT,"as_3",ADMIN,ADMIN,CODE_DIGEST,"as_3")).rowcount==1
with db:
 assert db.execute(RECOVERY_USE,(NOW,"as_4",ADMIN,CODE_DIGEST)).rowcount==0
 assert db.execute(RECOVERY_SESSION,(EXT,"as_4",ADMIN,ADMIN,CODE_DIGEST,"as_4")).rowcount==0
assert db.execute("SELECT used_by_session_id FROM admin_recovery_codes WHERE code_digest=?",(CODE_DIGEST,)).fetchone()[0]=="as_3"
assert db.execute("SELECT mfa_verified FROM admin_sessions WHERE id='as_4'").fetchone()[0]==0

# Uma sessão revogada/expirada não deve ser reconhecida pela consulta autenticadora.
AUTH_ADMIN=sql(r"const row=await one\(db,\x60(SELECT s\.id,s\.admin_id,s\.mfa_verified,s\.expires_at,s\.revoked_at,a\.status[^\x60]+)\x60,await digest\(token\)\)", "adminAuth")
assert "WHERE s.token_digest=?" in AUTH_ADMIN
row=db.execute(AUTH_ADMIN,("hash_as_3",)).fetchone()
assert row and row["mfa_verified"]==1 and row["revoked_at"] is None
db.execute("UPDATE admin_sessions SET revoked_at=? WHERE id=?",(NOW,"as_3"))
row=db.execute(AUTH_ADMIN,("hash_as_3",)).fetchone()
assert row is not None and row["revoked_at"]==NOW
assert "if(!row||row.revoked_at||row.expires_at<=now()||row.status!=='ACTIVE')fail(401,'AUTH_EXPIRED')" in SRC
assert "if(requireMfa&&!row.mfa_verified)fail(403,'MFA_REQUIRED')" in SRC
assert db.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
assert not db.execute("PRAGMA foreign_key_check").fetchall()
print("4.1-C PASS: limite por janela; MFA TOTP anti-replay; recuperação de uso único; revogação e MFA obrigatório.")
print("ESCOPO: SQL real do Worker em SQLite descartável; não acessa Cloudflare ou credenciais reais.")
