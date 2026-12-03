"""Local tests only; no GitHub requests, no D1 mutations."""
import copy
from pathlib import Path
from vertice_verify_candidate_checks import REQUIRED, status, verify
CANDIDATE_BRANCH = "claude/qualquer-candidato"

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
# Candidato pode vir de push ou de pull_request, de qualquer branch do proprio repositorio.
assert verify({"workflow_runs": [{**runs[0], "event": "pull_request"}, {**runs[1], "head_branch": "outra"}]}, repo, sha)
for key, value in [("event", "workflow_dispatch"), ("event", "pull_request_target"), ("head_branch", ""),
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
# Push na propria homolog ou na main (em andamento durante o deploy) e ignorado.
assert verify({"workflow_runs": runs + [{**runs[0], "id": 201, "run_number": 98, "head_branch": "main", "status": "in_progress", "conclusion": None}]}, repo, sha)
assert verify({"workflow_runs": runs + [{**runs[0], "id": 200, "run_number": 99, "head_branch": "chore/homolog-cloudflare", "status": "in_progress", "conclusion": None}]}, repo, sha)
st = status({"workflow_runs": runs[:1] + [{**runs[1], "status": "in_progress", "conclusion": None}]}, repo, sha)
assert st[REQUIRED[0]][0] == "success" and st[REQUIRED[1]][0] == "pending"
assert status({"workflow_runs": runs[:1]}, repo, sha)[REQUIRED[1]] == ("missing", None)
assert status({"workflow_runs": runs[:1] + [{**runs[1], "conclusion": "failure"}]}, repo, sha)[REQUIRED[1]][0] == "failure"
workflow = (Path(__file__).resolve().parents[1] / ".github/workflows/deploy-homolog.yml").read_text()
assert "actions/runs?per_page=100" in workflow
assert workflow.index("vertice_verify_candidate_checks.py") < workflow.index("Validar evidencia de backup autorizado antes de qualquer migracao") < workflow.index("npx wrangler d1 migrations apply")
print("PASS: CI exacto, origem, tentativa mais recente, revisao e falhas bloqueantes.")
