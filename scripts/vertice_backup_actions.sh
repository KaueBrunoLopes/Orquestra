#!/usr/bin/env bash
set -euo pipefail
umask 077
mode="${1:?modo obrigatorio}"
dump="${2:?dump obrigatorio}"
out="${3:?diretorio obrigatorio}"
case "$mode" in synthetic|remote-export|synthetic-prefix|predeploy) ;; *) exit 2;; esac
test -s "$dump"
test "${#VERTICE_BACKUP_PASSPHRASE}" -ge 32
[[ "$VERTICE_BACKUP_PASSPHRASE" != *$'\n'* ]]
[[ "$VERTICE_BACKUP_PASSPHRASE" != *$'\r'* ]]
mkdir -p "$out"
work="$(mktemp -d)"
trap 'rm -rf "$work"; rm -f "$dump"' EXIT
export GNUPGHOME="$work/gnupg"
mkdir -m 700 "$GNUPGHOME"
crypt() {
  printf '%s\n' "$VERTICE_BACKUP_PASSPHRASE" | gpg --batch --yes --no-symkey-cache --pinentry-mode loopback --passphrase-fd 0 "$@"
}
crypt --symmetric --cipher-algo AES256 --s2k-mode 3 --s2k-digest-algo SHA512 --s2k-count 65011712 --output "$out/d1.sql.gpg" "$dump" > "$work/gpg.log" 2>&1
crypt --decrypt --output "$work/restored.sql" "$out/d1.sql.gpg" > "$work/gpg.log" 2>&1
cmp -s "$dump" "$work/restored.sql"
python3 scripts/vertice_verify_d1_backup.py "$work/restored.sql" database/migrations "$out/d1.sql.gpg" "$out/restore-report.json" "$(git rev-parse HEAD)" "$mode"
if [[ "$mode" == synthetic || "$mode" == synthetic-prefix ]]; then
  # Provar que segredo incorreto e adulteracao nao passam.
  if (VERTICE_BACKUP_PASSPHRASE="synthetic-incorrect-passphrase-123456"; crypt --decrypt --output "$work/wrong.sql" "$out/d1.sql.gpg") > "$work/gpg.log" 2>&1; then exit 1; fi
  python3 - "$out/d1.sql.gpg" "$work/tampered.gpg" <<'PY'
import pathlib, sys
data = bytearray(pathlib.Path(sys.argv[1]).read_bytes())
data[-10] ^= 1
pathlib.Path(sys.argv[2]).write_bytes(data)
PY
  if crypt --decrypt --output "$work/tampered.sql" "$work/tampered.gpg" > "$work/gpg.log" 2>&1; then exit 1; fi
  # Uma FK violada deve recusar o restore sem produzir evidencia positiva.
  cp "$work/restored.sql" "$work/bad.sql"
  printf '\nPRAGMA foreign_keys=OFF; CREATE TABLE backup_test_parent(id INTEGER PRIMARY KEY); CREATE TABLE backup_test_child(pid INTEGER REFERENCES backup_test_parent(id)); INSERT INTO backup_test_child VALUES(99);\n' >> "$work/bad.sql"
  if python3 scripts/vertice_verify_d1_backup.py "$work/bad.sql" database/migrations "$out/d1.sql.gpg" "$work/bad-report.json" "$(git rev-parse HEAD)" "$mode"; then exit 1; fi
  test ! -e "$work/bad-report.json"
fi
(cd "$out"; sha256sum d1.sql.gpg > d1.sql.gpg.sha256; sha256sum -c d1.sql.gpg.sha256)
