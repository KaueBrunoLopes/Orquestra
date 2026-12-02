#!/usr/bin/env python3
"""Validate owner-authorized GitHub backup evidence without remote D1 access."""
import datetime as dt
import hashlib
import json
import pathlib
import re
import sys

# Compatibilidade única para o marco de recuperação ANTERIOR à padronização.
# Confirmado por download do ZIP e conferência independente em 02/12/2026.
# Não autoriza novos backups GPG nem remove limite de 24h ou aprovação do SHA.
LEGACY_RUN_ID = 46925531425
LEGACY_ATTEMPT = 2
LEGACY_SOURCE_SHA = "47015e2df2c2546718359b37366e9d6ba13ee92e"
LEGACY_ENCRYPTED_SHA = "2f610a90b430ba5bf79ebaef1bf0732700f2dfbf6958697d5c98a01d855656d0"
LEGACY_ENCRYPTED_BYTES = 73631

def verify(folder, repository, now=None):
    now = now or dt.datetime.now(dt.timezone.utc)
    run = json.loads((folder / "run.json").read_text())
    report = json.loads((folder / "restore-report.json").read_text())
    def require(condition):
        if not condition:
            raise ValueError("backup evidence rejected")
    require(run["conclusion"] == "success" and run["status"] == "completed")
    require(run["event"] == "pull_request" and run["head_branch"] == "ops/vertice-d1-backup-actions")
    require(run["head_repository"]["full_name"].lower() == repository.lower())
    require(run["actor"]["login"] == "KaueBrunoLopes")
    require(run["path"].split("@")[0] == ".github/workflows/vertice-backup-homolog.yml")
    started = dt.datetime.fromisoformat(run["run_started_at"].replace("Z", "+00:00"))
    require(dt.timedelta(0) <= now - started <= dt.timedelta(hours=24))
    require(report["sourceCommit"] == run["head_sha"])
    require(report["ok"] is True and report["mode"] == "remote-export")
    require(report["database"] == "orquestra-homolog-db")
    require(report["databaseId"] == "eb3fafcf-c853-40a1-8acb-38b5e9210284")
    require(report["integrity"] is True)
    require(report["foreignKeyViolations"] == 0 and report["remoteRestore"] is False)
    migrations = report["appliedMigrations"]
    require(isinstance(migrations, list) and len(migrations) == 15)
    expected = sorted(p.name for p in pathlib.Path("database/migrations").glob("*.sql") if p.name[:4].isdigit() and int(p.name[:4]) <= 15)
    require(migrations == expected)
    legacy = run.get("id") == LEGACY_RUN_ID
    if legacy:
        require(repository.lower() == "kauebrunolopes/orquestra")
        require(run.get("run_attempt") == LEGACY_ATTEMPT and run["head_sha"] == LEGACY_SOURCE_SHA)
        require(report["restore"] == "isolated-sqlite")
        require(report["encryptedBytes"] == LEGACY_ENCRYPTED_BYTES and report["encryptedSha256"] == LEGACY_ENCRYPTED_SHA)
        require(not (folder / "d1.enc").exists() and not (folder / "d1.enc.manifest.json").exists())
        encrypted = folder / "d1.sql.gpg"
    else:
        require(report["restore"] == "isolated-d1-local+sqlite" and report["localD1Restore"] is True and report["cryptoFormat"] == "TOORUBK1")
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

if __name__ == "__main__":
    try:
        verify(pathlib.Path(sys.argv[1]), sys.argv[2])
    except Exception:
        print("Backup ausente, vencido ou inconsistente: deploy bloqueado.", file=sys.stderr)
        sys.exit(1)
    print("Backup cifrado e restauracao isolada comprovados por evidencia autorizada.")
