#!/usr/bin/env bash
# Teste ponta a ponta com o mesmo Wrangler local do Revendas; nenhuma credencial remota.
set -euo pipefail
umask 077
mode="${1:?}"
# synthetic-remote-shape: dump local com TODAS as migracoes passando pelo modo remote-export
# (quantidade lida do dump, minimo 30), provando o caminho real sem tocar a Cloudflare.
case "$mode" in synthetic|synthetic-prefix|synthetic-remote-shape) ;; *) echo "Modo exclusivamente sintetico"; exit 2;; esac
# Não usar credenciais reais neste ensaio, inclusive se forem herdadas do ambiente.
unset CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID CF_API_TOKEN CF_ACCOUNT_ID
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir "$work/migrations"
for path in database/migrations/*.sql; do
  file="${path##*/}"
  if [[ "$mode" == synthetic && "${file:0:4}" > "0015" ]]; then continue; fi
  cp "$path" "$work/migrations/"
done
cat > "$work/wrangler.toml" <<'TOML'
name = "vertice-backup-source"
compatibility_date = "2026-11-25"
[[d1_databases]]
binding = "DB"
database_name = "source"
database_id = "00000000-0000-0000-0000-000000000098"
migrations_dir = "migrations"
TOML
npx --no-install wrangler d1 migrations apply source --local --config "$work/wrangler.toml" > "$work/migrate.log" 2>&1 || { echo "Migracao local sintetica falhou"; tail -n 30 "$work/migrate.log"; exit 1; }
npx --no-install wrangler d1 execute source --local --config "$work/wrangler.toml" --command "INSERT INTO restaurants(id,slug,name,created_at) VALUES('rst_backup_test','backup-teste','Restaurante sintetico','2026-12-02T00:00:00Z')" > "$work/seed.log" 2>&1 || { echo "Seed local sintetico falhou"; tail -n 30 "$work/seed.log"; exit 1; }
npx --no-install wrangler d1 export source --local --config "$work/wrangler.toml" --output "$work/dump.sql" > "$work/export.log" 2>&1 || { echo "Export local sintetico falhou"; tail -n 30 "$work/export.log"; exit 1; }
actions_mode="$mode"
if [[ "$mode" == synthetic-remote-shape ]]; then actions_mode=remote-export; fi
bash scripts/vertice_backup_actions.sh "$actions_mode" "$work/dump.sql" "$work/evidence"
