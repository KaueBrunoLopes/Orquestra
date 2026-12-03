#!/usr/bin/env python3
"""Exige CI e navegador verdes no SHA exato do candidato antes de backup, migracao ou deploy.

Desde 03/12/2026 o candidato pode vir de qualquer branch do proprio repositorio
(nao mais so de integration/vertice-pos-homolog-backup-2026-12-02). Vale o run
mais recente de cada workflow para aquele SHA, seja de push ou de pull_request:
se o mais recente falhou ou ainda roda, bloqueia.
"""
import json
import pathlib
import re
import sys

REQUIRED = (".github/workflows/ci.yml", ".github/workflows/vertice-staff-ui.yml")
EVENTS = ("push", "pull_request")
REPOSITORY = "kauebrunolopes/orquestra"
# Runs do proprio push na homolog ou na main acontecem DEPOIS da promocao (em paralelo ao deploy):
# nao sao evidencia do candidato e nao podem travar o deploy como "pendente".
TARGET_BRANCHES = ("chore/homolog-cloudflare", "main")


def _eligible(run, repository, sha, path):
    return (run.get("head_sha") == sha
            and run.get("event") in EVENTS
            and bool(run.get("head_branch"))
            and not (run.get("event") == "push" and run.get("head_branch") in TARGET_BRANCHES)
            and (run.get("head_repository") or {}).get("full_name", "").lower() == repository.lower()
            and (run.get("repository") or {}).get("full_name", repository).lower() == repository.lower()
            and str(run.get("path", "")).split("@")[0] == path)


def status(data, repository, sha):
    """Retorna {workflow: (estado, run_id)} com estado success|pending|failure|missing."""
    if not re.fullmatch(r"[0-9a-f]{40}", sha):
        raise ValueError("invalid candidate SHA")
    if repository.lower() != REPOSITORY:
        raise ValueError("invalid target repository")
    runs = data.get("workflow_runs")
    if not isinstance(runs, list):
        raise ValueError("missing workflow evidence")
    result = {}
    for path in REQUIRED:
        candidates = [run for run in runs if _eligible(run, repository, sha, path)]
        if not candidates:
            result[path] = ("missing", None)
            continue
        latest = max(candidates, key=lambda run: (int(run["run_number"]), int(run["run_attempt"]), int(run["id"])))
        if latest.get("status") != "completed":
            result[path] = ("pending", int(latest["id"]))
        elif latest.get("conclusion") == "success":
            result[path] = ("success", int(latest["id"]))
        else:
            result[path] = ("failure", int(latest["id"]))
    return result


def verify(data, repository, sha):
    selected = {}
    for path, (state, run_id) in status(data, repository, sha).items():
        if state != "success":
            raise ValueError(state + " candidate workflow: " + path)
        selected[path] = run_id
    return selected


if __name__ == "__main__":
    # Uso: arquivo.json repo sha [--status]  (--status imprime ok|pending|failed)
    try:
        data = json.loads(pathlib.Path(sys.argv[1]).read_text())
        if "--status" in sys.argv[4:]:
            states = {state for state, _ in status(data, sys.argv[2], sys.argv[3]).values()}
            print("failed" if "failure" in states else "ok" if states == {"success"} else "pending")
            sys.exit(0)
        selected = verify(data, sys.argv[2], sys.argv[3])
    except (ValueError, KeyError, TypeError, OSError, IndexError):
        print("CI exato do candidato ausente ou reprovado. Publicacao bloqueada.", file=sys.stderr)
        sys.exit(1)
    for workflow, run_id in selected.items():
        print(f"PASS {workflow}: run {run_id}")
