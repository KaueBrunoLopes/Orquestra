#!/usr/bin/env bash
# Localiza e valida exclusivamente o backup autorizado do SHA exato.
set -euo pipefail
umask 077
sha="${1:?sha obrigatorio}"
out="${2:?pasta-saida obrigatoria}"
repo="${GITHUB_REPOSITORY:?GITHUB_REPOSITORY obrigatorio}"
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
mkdir -p "$out"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# As listagens filtradas de Actions podem omitir runs. Combine três consultas
# independentes, sem confiar em nenhum filtro remoto como prova de autorização.
for source in general exact workflow; do
  case "$source" in
    general) endpoint="repos/$repo/actions/runs?per_page=100";;
    exact) endpoint="repos/$repo/actions/runs?head_sha=$sha&per_page=100";;
    workflow) endpoint="repos/$repo/actions/workflows/vertice-backup-homolog.yml/runs?event=pull_request&status=success&per_page=100";;
  esac
  if gh api "$endpoint" > "$work/$source.json" 2>"$work/$source.err"; then
    echo "Consulta de backup $source concluida."
  else
    rm -f "$work/$source.json"
    echo "Consulta de backup $source indisponivel." >&2
  fi
done
python3 - "$work" <<'PY' > "$work/runs.json"
import json, pathlib, sys
folder = pathlib.Path(sys.argv[1])
runs = {}
for source in ("general", "exact", "workflow"):
    try:
        data = json.loads((folder / (source + ".json")).read_text())
        for run in data["workflow_runs"]:
            runs[(run["id"],run["run_attempt"])] = run
    except (OSError, ValueError, KeyError, TypeError):
        continue
json.dump({"workflow_runs": list(runs.values())}, sys.stdout)
PY
python3 scripts/vertice_verify_backup_evidence.py --find "$work/runs.json" "$repo" "$sha" > "$work/candidates.txt"
echo "Candidatos de backup autorizados: $(wc -l < "$work/candidates.txt")"
while read -r run_id attempt; do
  [[ "$run_id" =~ ^[0-9]+$ && "$attempt" =~ ^[0-9]+$ ]] || continue
  name="vertice-homolog-d1-$run_id-$attempt"
  candidate="$work/candidate-$run_id-$attempt"
  mkdir -p "$candidate"
  # Consulta o artefato pelo run real, nao por busca global de nome.
  if ! gh api "repos/$repo/actions/runs/$run_id/artifacts?per_page=100" > "$work/artifacts.json"; then
    echo "Run $run_id: listagem de artefatos indisponivel." >&2
    continue
  fi
  artifact_id="$(python3 - "$work/artifacts.json" "$name" <<'PY'
import json, sys
data = json.load(open(sys.argv[1]))
matches = [a["id"] for a in data["artifacts"] if a["name"] == sys.argv[2] and a["expired"] is False]
if len(matches) == 1 and isinstance(matches[0], int):
    print(matches[0])
PY
)"
  if [[ ! "$artifact_id" =~ ^[0-9]+$ ]]; then
    echo "Run $run_id: sem artefato de backup ativo (possivel teste sintetico)."
    continue
  fi
  echo "Run $run_id: artefato $artifact_id localizado."
  # Download REST pelo ID exato; alternativa CLI se o transporte REST falhar.
  if gh api "repos/$repo/actions/artifacts/$artifact_id/zip" > "$candidate.zip" 2>"$work/download.err"; then
    if ! python3 - "$candidate.zip" "$candidate" <<'PY'
import pathlib, sys, zipfile
expected = {"d1.enc", "d1.enc.sha256", "d1.enc.manifest.json", "restore-report.json"}
with zipfile.ZipFile(sys.argv[1]) as archive:
    names = archive.namelist()
    if len(names) != len(expected) or set(names) != expected:
        raise ValueError("unexpected backup archive members")
    for name in expected:
        with archive.open(name) as source, (pathlib.Path(sys.argv[2]) / name).open("wb") as dest:
            import shutil
            shutil.copyfileobj(source, dest)
PY
    then
      echo "Run $run_id: ZIP invalido; backup recusado." >&2
      continue
    fi
  else
    echo "Run $run_id: download REST indisponivel; tentando CLI." >&2
    if ! gh run download "$run_id" --repo "$repo" --name "$name" --dir "$candidate"; then
      echo "Run $run_id: falha no download do backup." >&2
      continue
    fi
  fi
  gh api "repos/$repo/actions/runs/$run_id" > "$candidate/run.json"
  # Falha de integridade permanece bloqueante; nao reutiliza evidencia de outro SHA.
  python3 scripts/vertice_verify_backup_evidence.py "$candidate" "$repo" "$sha"
  cp "$candidate/d1.enc" "$candidate/d1.enc.sha256" "$candidate/d1.enc.manifest.json" "$candidate/restore-report.json" "$candidate/run.json" "$out/"
  echo "BACKUP_RUN_ID=$run_id"
  exit 0
done < "$work/candidates.txt"
echo "Nenhum backup autorizado (etiqueta vertice-backup-homolog do proprietario, ate 24 h) para $sha. Publicacao bloqueada." >&2
exit 1
