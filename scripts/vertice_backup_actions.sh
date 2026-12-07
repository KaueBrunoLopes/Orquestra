#!/usr/bin/env bash
# Revendas TOORUBK1 + D1 local Wrangler; adicionalmente preserva gate de schema do Vertice.
set -euo pipefail
umask 077
mode="${1:?modo obrigatorio}"
dump="${2:?dump obrigatorio}"
out="${3:?diretorio obrigatorio}"
test -s "$dump"
# remote-export: quantidade lida do proprio dump (minimo 30, prefixo conferido depois).
case "$mode" in
  synthetic) count=15;;
  remote-export|production-export) count="$(python3 -c 'import sqlite3,sys; db=sqlite3.connect(":memory:"); db.executescript(open(sys.argv[1],encoding="utf-8").read()); print(db.execute("SELECT count(*) FROM d1_migrations").fetchone()[0])' "$dump" 2>/dev/null)" || { echo "Dump ilegivel"; exit 1; }
    [[ "$count" =~ ^[0-9]+$ ]] && test "$count" -ge 30 || { echo "D1 com menos de 30 migracoes; backup recusado"; exit 1; };;
  synthetic-prefix) count="$(find database/migrations -name '*.sql' | wc -l)";;
  *) exit 2;;
esac
test "${#BACKUP_PASSPHRASE}" -ge 20
mkdir -p "$out"
work="$(mktemp -d)"
trap 'rm -rf "$work"; rm -f "$dump"' EXIT
node --experimental-strip-types scripts/backup-crypto.ts encrypt "$dump" "$out/d1.enc" > "$work/crypto.log" 2>&1 || { echo "Criptografia falhou"; exit 1; }
node --experimental-strip-types scripts/restore-check.ts "$out/d1.enc" "$out/d1.enc.manifest.json" "$count" "$work/restore.json" > "$work/restore.log" 2>&1 || { echo "Restauracao D1 local falhou; nenhum backup validado"; exit 1; }
node --experimental-strip-types scripts/backup-crypto.ts decrypt "$out/d1.enc" "$work/restored.sql" > "$work/crypto.log" 2>&1
cmp -s "$dump" "$work/restored.sql"
python3 scripts/vertice_verify_d1_backup.py "$work/restored.sql" database/migrations "$out/d1.enc" "$out/restore-report.json" "$(git rev-parse HEAD)" "$mode"
python3 - "$work/restore.json" "$out/restore-report.json" "$count" <<'PY'
import json, pathlib, sys
raw=json.loads(pathlib.Path(sys.argv[1]).read_text())
p=pathlib.Path(sys.argv[2])
report=json.loads(p.read_text())
assert raw["ok"] is True and raw["foreignKeyViolations"] == 0
assert raw["migrations"]["applied"] == raw["migrations"]["expected"] == report["appliedMigrations"]
assert len(raw["migrations"]["applied"]) == int(sys.argv[3])
report.update(cryptoFormat="TOORUBK1", localD1Restore=True, restore="isolated-d1-local+sqlite")
p.write_text(json.dumps(report,indent=2)+"\n")
PY
(cd "$out"; sha256sum d1.enc > d1.enc.sha256; sha256sum -c d1.enc.sha256)
