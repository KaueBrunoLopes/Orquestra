#!/usr/bin/env python3
"""Aplica migrações pendentes exclusivamente a um dump local de produção em memória."""
import json,pathlib,sqlite3,sys
try:
    source,folder,output=map(pathlib.Path,sys.argv[1:4])
    files=sorted(folder.glob("*.sql"))
    names=[p.name for p in files]
    db=sqlite3.connect(":memory:")
    db.executescript(source.read_text(encoding="utf-8"))
    applied=[r[0] for r in db.execute("SELECT name FROM d1_migrations ORDER BY id")]
    if len(applied)<30 or applied!=names[:len(applied)]: raise ValueError("invalid migration prefix")
    db.execute("PRAGMA foreign_keys=ON")
    for migration in files[len(applied):]:
        db.executescript(migration.read_text(encoding="utf-8"))
    if db.execute("PRAGMA integrity_check").fetchall()!=[("ok",)] or db.execute("PRAGMA foreign_key_check").fetchall():
        raise ValueError("integrity")
    output.write_text(json.dumps({"ok":True,"mode":"offline-sqlite","before":len(applied),"after":len(files),"pending":names[len(applied):]},indent=2)+"\n")
except Exception:
    print("Ensaio offline recusado; nenhuma migração remota executada.",file=sys.stderr)
    sys.exit(1)
