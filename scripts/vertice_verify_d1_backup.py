#!/usr/bin/env python3
"""Conferencia offline de dump D1 homolog. Nunca conecta a Cloudflare."""
import argparse
import hashlib
import json
import pathlib
import sqlite3
import sys
import tempfile

def verify(dump, migrations, encrypted, report, commit, mode):
    expected = sorted(p.name for p in migrations.glob("*.sql") if p.name[:4].isdigit() and int(p.name[:4]) <= 15)
    if len(expected) != 15:
        raise ValueError("baseline de migracoes invalida")
    with tempfile.TemporaryDirectory(prefix="vertice-restore-") as temp:
        db = sqlite3.connect(pathlib.Path(temp) / "restore.sqlite")
        try:
            db.executescript(dump.read_text(encoding="utf-8"))
            integrity = db.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
            foreign = len(db.execute("PRAGMA foreign_key_check").fetchall())
            applied = sorted(row[0] for row in db.execute("SELECT name FROM d1_migrations"))
            tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            core = {"restaurants", "table_sessions", "client_sessions", "service_requests", "d1_migrations"}
            if not integrity or foreign or applied != expected or not core.issubset(tables):
                raise ValueError("integridade, FK, esquema ou historico invalido")
        finally:
            db.close()
    with encrypted.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    report.write_text(json.dumps({
        "ok": True, "mode": mode, "restore": "isolated-sqlite",
        "integrity": True, "foreignKeyViolations": 0,
        "appliedMigrations": applied, "encryptedSha256": digest,
        "encryptedBytes": encrypted.stat().st_size, "sourceCommit": commit,
        "database": "orquestra-homolog-db" if mode == "remote-export" else "synthetic",
        "databaseId": "eb3fafcf-c853-40a1-8acb-38b5e9210284" if mode == "remote-export" else None,
        "remoteRestore": False
    }, indent=2) + "\n", encoding="utf-8")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("dump", type=pathlib.Path)
    parser.add_argument("migrations", type=pathlib.Path)
    parser.add_argument("encrypted", type=pathlib.Path)
    parser.add_argument("report", type=pathlib.Path)
    parser.add_argument("commit")
    parser.add_argument("mode", choices=["synthetic", "remote-export"])
    try:
        verify(**vars(parser.parse_args()))
    except Exception:
        # Nunca escrever SQL, nomes de clientes ou mensagens brutas do SQLite no log.
        print("Restore recusado: confira integridade, FK e baseline de 15 migracoes.", file=sys.stderr)
        sys.exit(1)
