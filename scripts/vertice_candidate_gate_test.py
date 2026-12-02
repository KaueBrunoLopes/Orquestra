"""Local tests only; no GitHub requests, no D1 mutations."""
import copy
from pathlib import Path
from vertice_verify_candidate_checks import CANDIDATE_BRANCH, REQUIRED, verify

sha = "a" * 40
repo = "KaueBrunoLopes/Orquestra"
def make(path, run_id):
    return {"id": run_id, "run_number": 10, "run_attempt": 1, "head_sha": sha,
            "head_branch": CANDIDATE_BRANCH, "head_repository": {"full_name": repo},
            "repository": {"full_name": repo}, "event": "push", "path": path,
            "status": "completed", "conclusion": "success"}
runs = [make(REQUIRED[0], 123), make(REQUIRED[1], 124)]
assert verify({"workflow_runs": runs}, repo, sha) == dict(zip(REQUIRED, (123, 124)))

def reject(items, target=sha):
    try:
        verify({"workflow_runs": items}, repo, target)
    except (ValueError, KeyError, TypeError):
        return
    raise AssertionError("Invalid workflow evidence accepted")

reject(runs[:1])
reject(runs, "b" * 40)
for key, value in [("event", "pull_request"), ("head_branch", "main"),
                   ("head_repository", {"full_name": "other/fork"}),
                   ("status", "in_progress"), ("conclusion", "failure"),
                   ("path", ".github/workflows/unrelated.yml")]:
    bad = copy.deepcopy(runs)
    bad[1][key] = value
    reject(bad)
# Never accept an older success when a newer attempt or run has failed.
reject(runs + [{**runs[1], "run_attempt": 2, "conclusion": "failure"}])
reject(runs + [{**runs[1], "run_number": 11, "id": 125, "status": "in_progress", "conclusion": None}])
assert verify({"workflow_runs": runs + [{**runs[1], "run_number": 11, "id": 125}]}, repo, sha)[REQUIRED[1]] == 125
workflow = (Path(__file__).resolve().parents[1] / ".github/workflows/deploy-homolog.yml").read_text()
assert "actions/runs?per_page=100" in workflow
assert workflow.index("vertice_verify_candidate_checks.py") < workflow.index("Validar evidencia de backup autorizado antes de qualquer migracao") < workflow.index("npx wrangler d1 migrations apply")
print("PASS: CI exacto, origem, tentativa mais recente, revisao e falhas bloqueantes.")
