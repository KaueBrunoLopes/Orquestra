#!/usr/bin/env python3
"""Require both candidate workflows at the exact SHA before any remote migration."""
import json
import pathlib
import re
import sys

CANDIDATE_BRANCH = "integration/vertice-pos-homolog-backup-2026-12-02"
REQUIRED = (".github/workflows/ci.yml", ".github/workflows/vertice-staff-ui.yml")


def verify(data, repository, sha):
    if not re.fullmatch(r"[0-9a-f]{40}", sha):
        raise ValueError("invalid candidate SHA")
    if repository.lower() != "kauebrunolopes/orquestra":
        raise ValueError("invalid target repository")
    runs = data.get("workflow_runs")
    if not isinstance(runs, list):
        raise ValueError("missing workflow evidence")
    selected = {}
    for path in REQUIRED:
        candidates = [run for run in runs
                      if run.get("head_sha") == sha
                      and run.get("head_branch") == CANDIDATE_BRANCH
                      and run.get("event") == "push"
                      and (run.get("head_repository") or {}).get("full_name", "").lower() == repository.lower()
                      and (run.get("repository") or {}).get("full_name", repository).lower() == repository.lower()
                      and str(run.get("path", "")).split("@")[0] == path]
        if not candidates:
            raise ValueError("missing candidate workflow: " + path)
        latest = max(candidates, key=lambda run: (int(run["run_number"]), int(run["run_attempt"]), int(run["id"])))
        if latest.get("status") != "completed" or latest.get("conclusion") != "success":
            raise ValueError("candidate workflow not successful: " + path)
        selected[path] = int(latest["id"])
    return selected


if __name__ == "__main__":
    try:
        selected = verify(json.loads(pathlib.Path(sys.argv[1]).read_text()), sys.argv[2], sys.argv[3])
    except (ValueError, KeyError, TypeError, OSError, IndexError):
        print("CI exato do candidato ausente ou reprovado. Publicacao bloqueada.", file=sys.stderr)
        sys.exit(1)
    for workflow, run_id in selected.items():
        print(f"PASS {workflow}: run {run_id}")
