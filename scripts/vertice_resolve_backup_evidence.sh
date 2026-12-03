#!/usr/bin/env bash
# Encontra e valida, sem variaveis manuais, o backup autorizado para um SHA.
# Autorizacao = etiqueta `vertice-backup-homolog` aplicada por KaueBrunoLopes no PR
# cujo head e exatamente este SHA (workflow vertice-backup-homolog.yml, ate 24 h).
# Uso: GH_TOKEN=... GITHUB_REPOSITORY=dono/repo bash scripts/vertice_resolve_backup_evidence.sh <sha> <pasta-saida>
set -euo pipefail
umask 077
sha="${1:?sha obrigatorio}"
out="${2:?pasta obrigatoria}"
repo="${GITHUB_REPOSITORY:?GITHUB_REPOSITORY obrigatorio}"
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
mkdir -p "$out"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
# Consulta filtrada por SHA pode omitir runs; o filtro e local e exige SHA exato.
gh api "repos/$repo/actions/workflows/vertice-backup-homolog.yml/runs?event=pull_request&status=success&per_page=100" > "$work/runs.json"
python3 scripts/vertice_verify_backup_evidence.py --find "$work/runs.json" "$repo" "$sha" > "$work/candidates.txt"
while read -r run_id attempt; do
  [[ "$run_id" =~ ^[0-9]+$ && "$attempt" =~ ^[0-9]+$ ]] || continue
  name="vertice-homolog-d1-$run_id-$attempt"
  # Runs so com o teste sintetico nao tem artefato; pular sem erro.
  if gh run download "$run_id" --repo "$repo" --name "$name" --dir "$out" > /dev/null 2>&1; then
    gh api "repos/$repo/actions/runs/$run_id" > "$out/run.json"
    python3 scripts/vertice_verify_backup_evidence.py "$out" "$repo" "$sha"
    echo "BACKUP_RUN_ID=$run_id"
    exit 0
  fi
done < "$work/candidates.txt"
echo "Nenhum backup autorizado (etiqueta vertice-backup-homolog do proprietario, ate 24 h) para $sha. Publicacao bloqueada." >&2
exit 1
