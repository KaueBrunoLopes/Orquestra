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
assert workflow.index('Validar evidencia de backup autorizado antes de qualquer migracao') < workflow.index('node scripts/reconcile-homolog-0005.mjs') < workflow.index('npx wrangler d1 migrations apply') < workflow.index('npx wrangler deploy')
gate=workflow[workflow.index('Validar evidencia de backup autorizado antes de qualquer migracao'):workflow.index('node scripts/reconcile-homolog-0005.mjs')]
assert 'VERTICE_HOMOLOG_BACKUP_RUN_ID' in gate
assert 'VERTICE_HOMOLOG_APPROVED_DEPLOY_SHA' in gate
assert 'vertice_verify_backup_evidence.py' in gate
assert 'continue-on-error: true' not in gate
assert 'wrangler d1 export' not in workflow
from vertice_verify_backup_evidence import verify as verify_evidence
import datetime as dt
import hashlib
with tempfile.TemporaryDirectory() as td:
    evidence=pathlib.Path(td)
    now=dt.datetime.now(dt.timezone.utc)
    repo='KaueBrunoLopes/Orquestra'
    sha='a'*40
    run={'conclusion':'success','status':'completed','event':'pull_request','head_branch':'ops/vertice-d1-backup-actions','head_repository':{'full_name':repo},'actor':{'login':'KaueBrunoLopes'},'path':'.github/workflows/vertice-backup-homolog.yml','run_started_at':now.isoformat(),'head_sha':sha}
    payload=b'TOORUBK1'+b'fixture'*10
    digest=hashlib.sha256(payload).hexdigest()
    report={'ok':True,'mode':'remote-export','database':'orquestra-homolog-db','databaseId':'eb3fafcf-c853-40a1-8acb-38b5e9210284','restore':'isolated-d1-local+sqlite','localD1Restore':True,'cryptoFormat':'TOORUBK1','integrity':True,'foreignKeyViolations':0,'remoteRestore':False,'sourceCommit':sha,'appliedMigrations':available[:15],'encryptedBytes':len(payload),'encryptedSha256':digest}
    (evidence/'d1.enc').write_bytes(payload)
    (evidence/'d1.enc.sha256').write_text(digest+'  d1.enc\n')
    (evidence/'d1.enc.manifest.json').write_text(json.dumps({'format':'TOORUBK1','file':'d1.enc','encryptedSha256':digest}))
    (evidence/'run.json').write_text(json.dumps(run))
    (evidence/'restore-report.json').write_text(json.dumps(report))
    verify_evidence(evidence,repo,now)
    for field,value in [('mode','synthetic'),('localD1Restore',False),('cryptoFormat','GPG'),('sourceCommit','b'*40),('encryptedSha256','0'*64),('appliedMigrations',[])]:
        (evidence/'restore-report.json').write_text(json.dumps({**report,field:value}))
        try:
            verify_evidence(evidence,repo,now)
        except Exception:
            pass
        else:
            raise AssertionError('invalid evidence accepted: '+field)
    (evidence/'restore-report.json').write_text(json.dumps(report))
    try:
        verify_evidence(evidence,repo,now+dt.timedelta(hours=25))
    except Exception:
        pass
    else:
        raise AssertionError('expired evidence accepted')
# Fixture sintética para a exceção histórica estritamente pinada.
# Substituir o digest/tamanho SOMENTE neste teste, sem dados reais ou segredo no Git.
import vertice_verify_backup_evidence as evidence_module
from unittest.mock import patch
with tempfile.TemporaryDirectory() as td:
    folder=pathlib.Path(td)
    now=dt.datetime.now(dt.timezone.utc)
    payload=b'GPG synthetic fixture' * 10
    digest=hashlib.sha256(payload).hexdigest()
    run={'id':evidence_module.LEGACY_RUN_ID,'run_attempt':2,'conclusion':'success','status':'completed','event':'pull_request','head_branch':'ops/vertice-d1-backup-actions','head_repository':{'full_name':repo},'actor':{'login':'KaueBrunoLopes'},'path':'.github/workflows/vertice-backup-homolog.yml','run_started_at':now.isoformat(),'head_sha':evidence_module.LEGACY_SOURCE_SHA}
    report={'ok':True,'mode':'remote-export','database':'orquestra-homolog-db','databaseId':'eb3fafcf-c853-40a1-8acb-38b5e9210284','restore':'isolated-sqlite','integrity':True,'foreignKeyViolations':0,'remoteRestore':False,'sourceCommit':run['head_sha'],'appliedMigrations':available[:15],'encryptedBytes':len(payload),'encryptedSha256':digest}
    (folder/'d1.sql.gpg').write_bytes(payload)
    (folder/'d1.sql.gpg.sha256').write_text(digest+'  d1.sql.gpg\n')
    (folder/'run.json').write_text(json.dumps(run))
    (folder/'restore-report.json').write_text(json.dumps(report))
    # O pin real deve recusar qualquer fixture.
    try:
        verify_evidence(folder,repo,now)
    except Exception:
        pass
    else:
        raise AssertionError('historical hash not enforced')
    with patch.object(evidence_module,'LEGACY_ENCRYPTED_SHA',digest),patch.object(evidence_module,'LEGACY_ENCRYPTED_BYTES',len(payload)):
        verify_evidence(folder,repo,now)
        for field,value in [('id',12345),('run_attempt',3),('head_sha','a'*40),('actor',{'login':'other'})]:
            (folder/'run.json').write_text(json.dumps({**run,field:value}))
            try:
                verify_evidence(folder,repo,now)
            except Exception:
                pass
            else:
                raise AssertionError('legacy exception accepted unauthorized run: '+field)
        (folder/'run.json').write_text(json.dumps(run))
        try:
            verify_evidence(folder,repo,now+dt.timedelta(hours=25))
        except Exception:
            pass
        else:
            raise AssertionError('historical evidence accepted after 24h')
        (folder/'d1.sql.gpg').write_bytes(payload+b'!')
        try:
            verify_evidence(folder,repo,now)
        except Exception:
            pass
        else:
            raise AssertionError('tampered historical artifact accepted')
with tempfile.TemporaryDirectory() as td:
    temp=pathlib.Path(td)
    encrypted=temp/'fake-encrypted.enc'
    encrypted.write_bytes(b'synthetic-only; TOORUBK1 is tested separately')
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
    bad_fk=dump(available)
    with bad_fk.open('a',encoding='utf-8') as f:
        f.write("\nPRAGMA foreign_keys=OFF; CREATE TABLE backup_test_parent(id INTEGER PRIMARY KEY); CREATE TABLE backup_test_child(pid INTEGER REFERENCES backup_test_parent(id)); INSERT INTO backup_test_child VALUES(99);\n")
    try:
        verify(bad_fk,migrations,encrypted,report,'synthetic','synthetic-prefix')
    except Exception:
        assert not report.exists()
    else:
        raise AssertionError('foreign key violation accepted')
    report.unlink(missing_ok=True)
    try:
        verify(dump(available,remove_trigger=True),migrations,encrypted,report,'synthetic','synthetic-prefix')
    except Exception:
        assert not report.exists()
    else:
        raise AssertionError('missing trigger accepted')
print('PASS: restore de prefixo, recusa de lacuna/schema e gate anterior a escrita D1 (sintético)')
