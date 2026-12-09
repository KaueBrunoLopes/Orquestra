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
    available = sorted(p.name for p in migrations.glob("*.sql") if p.name[:4].isdigit())
    baseline = [p for p in available if int(p[:4]) <= 15]
    if [int(p[:4]) for p in baseline] != list(range(1, 16)):
        raise ValueError("baseline de migracoes invalida")
    if [int(p[:4]) for p in available] != list(range(1, len(available) + 1)):
        raise ValueError("migracoes do repositorio fora de sequencia")
    with tempfile.TemporaryDirectory(prefix="vertice-restore-") as temp:
        db = sqlite3.connect(pathlib.Path(temp) / "restore.sqlite")
        try:
            db.executescript(dump.read_text(encoding="utf-8"))
            integrity = db.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
            foreign = len(db.execute("PRAGMA foreign_key_check").fetchall())
            applied = sorted(row[0] for row in db.execute("SELECT name FROM d1_migrations"))
            tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            core = {"restaurants", "table_sessions", "client_sessions", "service_requests", "d1_migrations"}
            # remote-export: prefixo continuo com pelo menos 30 migracoes (baseline pos-expansao).
            # Migracoes novas (0031+) entram depois do backup, sem editar constante.
            expected = baseline if mode == "synthetic" else available[:len(applied)]
            if mode in ("remote-export", "production-export") and len(applied) < 30:
                raise ValueError("baseline homolog pos-expansao incompleta")
            if len(applied) < len(baseline) or not integrity or foreign or applied != expected or not core.issubset(tables):
                raise ValueError("integridade, FK, esquema ou historico invalido")
            # Prova de esquema minimo para TODAS as migracoes efetivamente aplicadas.
            with sqlite3.connect(":memory:") as schema:
                for name in applied:
                    schema.executescript((migrations / name).read_text(encoding="utf-8"))
                required = schema.execute("SELECT name,type FROM sqlite_master WHERE type IN ('table','index','trigger','view') AND name NOT LIKE 'sqlite_%'").fetchall()
                actual = set(db.execute("SELECT name,type FROM sqlite_master").fetchall())
                if not set(required).issubset(actual):
                    raise ValueError("objeto de schema ausente")
                for name, kind in required:
                    if kind != "table": continue
                    # Nome vem das migrations versionadas, nao do dump.
                    quoted = '"' + name.replace('"', '""') + '"'
                    expected_columns = {row[1] for row in schema.execute('PRAGMA table_info(' + quoted + ')')}
                    actual_columns = {row[1] for row in db.execute('PRAGMA table_info(' + quoted + ')')}
                    if not expected_columns.issubset(actual_columns):
                        raise ValueError("coluna de schema ausente")
        finally:
            db.close()
    with encrypted.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    report.write_text(json.dumps({
        "ok": True, "mode": mode, "restore": "isolated-sqlite",
        "integrity": True, "foreignKeyViolations": 0,
        "appliedMigrations": applied, "encryptedSha256": digest,
        "encryptedBytes": encrypted.stat().st_size, "sourceCommit": commit,
        "database": "vertice-producao-db" if mode == "production-export" else "orquestra-homolog-db" if mode in ("remote-export", "predeploy") else "synthetic",
        "databaseId": "e784f8aa-5d54-4ee0-b0f3-5711a3335d40" if mode == "production-export" else "eb3fafcf-c853-40a1-8acb-38b5e9210284" if mode in ("remote-export", "predeploy") else None,
        "remoteRestore": False
    }, indent=2) + "\n", encoding="utf-8")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("dump", type=pathlib.Path)
    parser.add_argument("migrations", type=pathlib.Path)
    parser.add_argument("encrypted", type=pathlib.Path)
    parser.add_argument("report", type=pathlib.Path)
    parser.add_argument("commit")
    parser.add_argument("mode", choices=["synthetic", "remote-export", "production-export", "synthetic-prefix", "predeploy"])
    try:
        verify(**vars(parser.parse_args()))
    except Exception:
        # Nunca escrever SQL, nomes de clientes ou mensagens brutas do SQLite no log.
        print("Restore recusado: confira integridade, FK e prefixo de migracoes e baseline minimo.", file=sys.stderr)
        sys.exit(1)
