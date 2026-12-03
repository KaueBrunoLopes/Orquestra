#!/usr/bin/env python3
"""Valida a evidencia do backup autorizado pelo proprietario, sem acesso remoto ao D1.

Desde 03/12/2026:
- o backup pode ser feito a partir de qualquer PR do proprio repositorio para
  chore/homolog-cloudflare (nao mais so da branch fixa do PR #123);
- a autorizacao e a etiqueta `vertice-backup-homolog` aplicada por KaueBrunoLopes
  no PR cujo head e exatamente o SHA a publicar; o deploy encontra esse run
  sozinho (`--find`), sem variaveis VERTICE_HOMOLOG_* manuais;
- o D1 remoto precisa ter um prefixo continuo das migracoes do repositorio com
  pelo menos MIN_BASELINE (30) itens. Uma migracao nova (0031+) nao exige mais
  editar constante: o backup e feito antes de aplica-la.
"""
import datetime as dt
import hashlib
import json
import pathlib
import re
import sys

MIN_BASELINE = 30
OWNER = "KaueBrunoLopes"
WORKFLOW = ".github/workflows/vertice-backup-homolog.yml"
MAX_AGE = dt.timedelta(hours=24)


def _started(run):
    return dt.datetime.fromisoformat(run["run_started_at"].replace("Z", "+00:00"))


def _run_ok(run, repository, now):
    return (run.get("conclusion") == "success" and run.get("status") == "completed"
            and run.get("event") == "pull_request" and bool(run.get("head_branch"))
            and (run.get("head_repository") or {}).get("full_name", "").lower() == repository.lower()
            and (run.get("actor") or {}).get("login") == OWNER
            and (run.get("triggering_actor") or run.get("actor") or {}).get("login") == OWNER
            and str(run.get("path", "")).split("@")[0] == WORKFLOW
            and dt.timedelta(0) <= now - _started(run) <= MAX_AGE)


def find_candidates(data, repository, sha, now=None):
    """Runs elegiveis para o SHA, do mais novo ao mais antigo (o artefato decide)."""
    now = now or dt.datetime.now(dt.timezone.utc)
    if not re.fullmatch(r"[0-9a-f]{40}", sha):
        raise ValueError("invalid SHA")
    runs = [r for r in data.get("workflow_runs", []) if r.get("head_sha") == sha and _run_ok(r, repository, now)]
    return sorted(runs, key=lambda r: (_started(r), int(r["id"])), reverse=True)


def expected_prefix(count):
    available = sorted(p.name for p in pathlib.Path("database/migrations").glob("*.sql") if p.name[:4].isdigit())
    if [int(n[:4]) for n in available] != list(range(1, len(available) + 1)):
        raise ValueError("repository migrations out of sequence")
    if not MIN_BASELINE <= count <= len(available):
        raise ValueError("backup baseline out of range")
    return available[:count]


def verify(folder, repository, now=None, sha=None):
    now = now or dt.datetime.now(dt.timezone.utc)
    run = json.loads((folder / "run.json").read_text())
    report = json.loads((folder / "restore-report.json").read_text())
    def require(condition):
        if not condition:
            raise ValueError("backup evidence rejected")
    require(_run_ok(run, repository, now))
    require(sha is None or run["head_sha"] == sha)
    require(report["sourceCommit"] == run["head_sha"])
    require(report["ok"] is True and report["mode"] == "remote-export")
    require(report["database"] == "orquestra-homolog-db")
    require(report["databaseId"] == "eb3fafcf-c853-40a1-8acb-38b5e9210284")
    require(report["integrity"] is True)
    require(report["foreignKeyViolations"] == 0 and report["remoteRestore"] is False)
    migrations = report["appliedMigrations"]
    require(isinstance(migrations, list) and migrations == expected_prefix(len(migrations)))
    require(report["restore"] == "isolated-d1-local+sqlite" and report["localD1Restore"] is True and report["cryptoFormat"] == "TOORUBK1")
    require(not (folder / "d1.sql.gpg").exists())
    encrypted = folder / "d1.enc"
    with encrypted.open("rb") as f:
        require(f.read(8) == b"TOORUBK1")
    manifest = json.loads((folder / "d1.enc.manifest.json").read_text())
    require(manifest["format"] == "TOORUBK1" and manifest["file"] == "d1.enc")
    require(manifest["encryptedSha256"] == report["encryptedSha256"])
    require(encrypted.stat().st_size == report["encryptedBytes"] and encrypted.stat().st_size >= 52)
    with encrypted.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    require(re.fullmatch("[0-9a-f]{64}", report["encryptedSha256"]) is not None and digest == report["encryptedSha256"])
    require((folder / (encrypted.name + ".sha256")).read_text().strip() == digest + "  " + encrypted.name)
    return len(migrations)


if __name__ == "__main__":
    # verificar: pasta repo [sha]     encontrar: --find runs.json repo sha
    try:
        if sys.argv[1] == "--find":
            data = json.loads(pathlib.Path(sys.argv[2]).read_text())
            for run in find_candidates(data, sys.argv[3], sys.argv[4]):
                print(run["id"], run["run_attempt"])
            sys.exit(0)
        count = verify(pathlib.Path(sys.argv[1]), sys.argv[2], sha=sys.argv[3] if len(sys.argv) > 3 else None)
    except Exception:
        print("Backup ausente, vencido ou inconsistente: deploy bloqueado.", file=sys.stderr)
        sys.exit(1)
    print(f"Backup cifrado e restauracao isolada comprovados ({count} migracoes no D1 de homologacao).")
