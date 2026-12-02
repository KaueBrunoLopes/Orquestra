#!/usr/bin/env python3
"""Gate de backup por prefixo e ordem do deploy. Somente dados sintéticos."""
import json
import pathlib
import sqlite3
import tempfile
from vertice_verify_d1_backup import verify

root=pathlib.Path(__file__).resolve().parents[1]
migrations=root/'database/migrations'
available=sorted(p.name for p in migrations.glob('*.sql'))
workflow=(root/'.github/workflows/deploy-homolog.yml').read_text(encoding='utf-8')
assert workflow.index('Exportar, cifrar e restaurar D1 homolog antes de migrar') < workflow.index('Guardar backup criptografado antes de qualquer migracao') < workflow.index('node scripts/reconcile-homolog-0005.mjs') < workflow.index('npx wrangler d1 migrations apply') < workflow.index('npx wrangler deploy')
gate=workflow[workflow.index('Exportar, cifrar e restaurar D1 homolog antes de migrar'):workflow.index('node scripts/reconcile-homolog-0005.mjs')]
assert 'secrets.VERTICE_HOMOLOG_BACKUP_API_TOKEN' in gate
assert 'secrets.VERTICE_HOMOLOG_BACKUP_PASSPHRASE' in gate
assert 'continue-on-error: true' not in gate
assert 'if-no-files-found: error' in gate
with tempfile.TemporaryDirectory() as td:
    temp=pathlib.Path(td)
    encrypted=temp/'fake-encrypted.gpg'
    encrypted.write_bytes(b'synthetic-only; GPG is tested separately')
    report=temp/'report.json'
    def dump(names, history=None, remove_trigger=False):
        db=sqlite3.connect(':memory:')
        for name in names:
            db.executescript((migrations/name).read_text(encoding='utf-8'))
        db.execute('CREATE TABLE d1_migrations(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE)')
        db.executemany('INSERT INTO d1_migrations(name) VALUES(?)',[(p,) for p in (history if history is not None else names)])
        if remove_trigger:
            db.execute('DROP TRIGGER immutable_nfc_tag_identity')
        output=temp/'dump.sql'
        output.write_text('\n'.join(db.iterdump()),encoding='utf-8')
        db.close()
        return output
    verify(dump(available),migrations,encrypted,report,'synthetic','synthetic-prefix')
    data=json.loads(report.read_text(encoding='utf-8'))
    assert data['mode']=='synthetic-prefix' and data['database']=='synthetic' and data['databaseId'] is None
    assert data['appliedMigrations']==available and data['remoteRestore'] is False
    for bad in (dump(available,available[:15]+available[16:]),):
        report.unlink(missing_ok=True)
        try:
            verify(bad,migrations,encrypted,report,'synthetic','synthetic-prefix')
        except Exception:
            assert not report.exists()
        else:
            raise AssertionError('history with a gap accepted')
    report.unlink(missing_ok=True)
    try:
        verify(dump(available,remove_trigger=True),migrations,encrypted,report,'synthetic','synthetic-prefix')
    except Exception:
        assert not report.exists()
    else:
        raise AssertionError('missing trigger accepted')
print('PASS: restore de prefixo, recusa de lacuna/schema e gate anterior a escrita D1 (sintético)')
