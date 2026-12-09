#!/usr/bin/env python3
"""Gate estrito MENU-P7. Somente arquivos locais, nunca conecta a Cloudflare."""
import json
import pathlib
import re
import sys

MENU = (
    "0038_vertice_menu_option_drafts.sql",
    "0039_vertice_menu_options_published.sql",
    "0040_vertice_menu_presentation.sql",
)

def pending(text):
    names = set(re.findall(r"(?<![A-Za-z0-9_])[0-9]{4}_[A-Za-z0-9_-]+\.sql(?![A-Za-z0-9_])", text))
    empty = "No migrations to apply" in text
    if empty and not names:
        return False
    if not empty and names == set(MENU):
        return True
    raise ValueError("unexpected or partial production migration batch")

def backup(report, folder):
    names = sorted(p.name for p in pathlib.Path(folder).glob("*.sql"))
    if (len(names) != 40 or names[37:] != list(MENU)
        or [int(n[:4]) for n in names] != list(range(1, 41))
        or report.get("ok") is not True or report.get("mode") != "production-export"
        or report.get("localD1Restore") is not True or report.get("integrity") is not True
        or report.get("foreignKeyViolations") != 0
        or report.get("appliedMigrations") != names[:37]):
        raise ValueError("invalid production backup prefix")

def rehearsal(report):
    if (report.get("ok") is not True or report.get("mode") != "offline-sqlite"
        or report.get("before") != 37 or report.get("after") != 40
        or report.get("pending") != list(MENU)):
        raise ValueError("invalid production migration rehearsal")

def main():
    mode, path, *extra = sys.argv[1:]
    text = pathlib.Path(path).read_text(encoding="utf-8")
    if mode == "pending" and not extra:
        print("true" if pending(text) else "false")
    elif mode == "backup" and len(extra) == 1:
        backup(json.loads(text), extra[0])
    elif mode == "rehearsal" and not extra:
        rehearsal(json.loads(text))
    else:
        raise ValueError("invalid invocation")

if __name__ == "__main__":
    try:
        main()
    except Exception:
        print("MENU-P7: gate recusado; nenhuma autorizacao de escrita emitida.", file=sys.stderr)
        sys.exit(1)
