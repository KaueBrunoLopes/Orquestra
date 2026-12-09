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
# Desde 03/12/2026 a autorizacao e encontrada sozinha (etiqueta do Kaue no PR do SHA exato).
assert 'VERTICE_HOMOLOG_BACKUP_RUN_ID' not in workflow and 'VERTICE_HOMOLOG_APPROVED_DEPLOY_SHA' not in workflow
assert 'vertice_resolve_backup_evidence.sh' in gate
resolver=(root/'scripts/vertice_resolve_backup_evidence.sh').read_text(encoding='utf-8')
assert 'vertice_verify_backup_evidence.py --find' in resolver and 'vertice_verify_backup_evidence.py "$candidate"' in resolver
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
    run={'conclusion':'success','status':'completed','event':'pull_request','head_branch':'claude/candidato-qualquer','id':77,'run_attempt':1,'status':'completed','triggering_actor':{'login':'KaueBrunoLopes'},'head_repository':{'full_name':repo},'actor':{'login':'KaueBrunoLopes'},'path':'.github/workflows/vertice-backup-homolog.yml','run_started_at':now.isoformat(),'head_sha':sha}
    payload=b'TOORUBK1'+b'fixture'*10
    digest=hashlib.sha256(payload).hexdigest()
    report={'ok':True,'mode':'remote-export','database':'orquestra-homolog-db','databaseId':'eb3fafcf-c853-40a1-8acb-38b5e9210284','restore':'isolated-d1-local+sqlite','localD1Restore':True,'cryptoFormat':'TOORUBK1','integrity':True,'foreignKeyViolations':0,'remoteRestore':False,'sourceCommit':sha,'appliedMigrations':available[:30],'encryptedBytes':len(payload),'encryptedSha256':digest}
    (evidence/'d1.enc').write_bytes(payload)
    (evidence/'d1.enc.sha256').write_text(digest+'  d1.enc\n')
    (evidence/'d1.enc.manifest.json').write_text(json.dumps({'format':'TOORUBK1','file':'d1.enc','encryptedSha256':digest}))
    (evidence/'run.json').write_text(json.dumps(run))
    (evidence/'restore-report.json').write_text(json.dumps(report))
    verify_evidence(evidence,repo,now)
    for field,value in [('mode','synthetic'),('localD1Restore',False),('cryptoFormat','GPG'),('sourceCommit','b'*40),('encryptedSha256','0'*64),('appliedMigrations',[]),('appliedMigrations',available[:15]),('appliedMigrations',available[:29]),('appliedMigrations',available[:15]+available[16:])]:
        (evidence/'restore-report.json').write_text(json.dumps({**report,field:value}))
        try:
            verify_evidence(evidence,repo,now)
        except Exception:
            pass
        else:
            raise AssertionError('invalid evidence accepted: '+field)
    (evidence/'restore-report.json').write_text(json.dumps(report))
    assert verify_evidence(evidence,repo,now,sha)==30
    for bad_run in ({**run,'actor':{'login':'outra-pessoa'}},{**run,'triggering_actor':{'login':'outra-pessoa'}},{**run,'event':'push'},{**run,'head_branch':''},{**run,'conclusion':'failure'},{**run,'path':'.github/workflows/ci.yml'},{**run,'head_repository':{'full_name':'fork/Orquestra'}}):
        (evidence/'run.json').write_text(json.dumps(bad_run))
        try:
            verify_evidence(evidence,repo,now)
        except Exception:
            pass
        else:
            raise AssertionError('invalid run accepted')
    (evidence/'run.json').write_text(json.dumps(run))
    try:
        verify_evidence(evidence,repo,now,'c'*40)
    except Exception:
        pass
    else:
        raise AssertionError('evidence for another SHA accepted')
    # Mais migracoes do que o repositorio conhece: recusado.
    (evidence/'restore-report.json').write_text(json.dumps({**report,'appliedMigrations':available+['9999_fake.sql']}))
    try:
        verify_evidence(evidence,repo,now)
    except Exception:
        pass
    else:
        raise AssertionError('unknown migration accepted')
    (evidence/'restore-report.json').write_text(json.dumps(report))
    # Busca automatica do run autorizado: mais novo primeiro, so do SHA, do Kaue, ate 24 h.
    from vertice_verify_backup_evidence import find_candidates
    older={**run,'id':70,'run_started_at':(now-dt.timedelta(hours=2)).isoformat()}
    expired={**run,'id':60,'run_started_at':(now-dt.timedelta(hours=25)).isoformat()}
    other_sha={**run,'id':80,'head_sha':'b'*40}
    stranger={**run,'id':81,'actor':{'login':'outra-pessoa'}}
    found=[r['id'] for r in find_candidates({'workflow_runs':[older,expired,other_sha,stranger,run]},repo,sha,now)]
    assert found==[77,70], found
    assert find_candidates({'workflow_runs':[]},repo,sha,now)==[]
    # Regressao: workflow filtrado omite backup, listagem geral o encontra.
    # O transporte simulado devolve somente arquivos sinteticos.
    import os, subprocess, zipfile
    fake_bin=evidence/'bin'
    fake_bin.mkdir()
    fixture=evidence/'fixture'
    fixture.mkdir()
    (fixture/'runs.json').write_text(json.dumps({'workflow_runs':[run]}))
    (fixture/'empty.json').write_text(json.dumps({'workflow_runs':[]}))
    (fixture/'artifacts.json').write_text(json.dumps({'artifacts':[{'id':99,'name':'vertice-homolog-d1-77-1','expired':False}]}))
    with zipfile.ZipFile(fixture/'backup.zip','w') as archive:
        for name in ('d1.enc','d1.enc.sha256','d1.enc.manifest.json','restore-report.json'):
            archive.write(evidence/name,name)
    (fixture/'run.json').write_text(json.dumps(run))
    gh=fake_bin/'gh'
    gh.write_text("""#!/bin/sh
set -eu
case "$2" in
  */actions/runs\\?per_page=100) cat "$FIXTURE/runs.json";;
  */actions/runs\\?head_sha=*|*/actions/workflows/*) cat "$FIXTURE/empty.json";;
  */actions/runs/77/artifacts*) cat "$FIXTURE/artifacts.json";;
  */actions/artifacts/99/zip) cat "$FIXTURE/backup.zip";;
  */actions/runs/77) cat "$FIXTURE/run.json";;
  *) exit 1;;
esac
""")
    gh.chmod(0o700)
    env={**os.environ,'PATH':str(fake_bin)+os.pathsep+os.environ['PATH'],'FIXTURE':str(fixture),'GITHUB_REPOSITORY':repo}
    result=subprocess.run(['bash',str(root/'scripts/vertice_resolve_backup_evidence.sh'),sha,str(evidence/'resolved')],cwd=root,env=env,capture_output=True,text=True)
    assert result.returncode==0,result.stdout+result.stderr
    assert 'BACKUP_RUN_ID=77' in result.stdout
    assert verify_evidence(evidence/'resolved',repo,now,sha)==30
    result=subprocess.run(['bash',str(root/'scripts/vertice_resolve_backup_evidence.sh'),'b'*40,str(evidence/'denied')],cwd=root,env=env,capture_output=True,text=True)
    assert result.returncode!=0 and not (evidence/'denied'/'d1.enc').exists()

    try:
        verify_evidence(evidence,repo,now+dt.timedelta(hours=25))
    except Exception:
        pass
    else:
        raise AssertionError('expired evidence accepted')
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
    verify(dump(available[:30]),migrations,encrypted,report,'synthetic','remote-export')
    assert len(json.loads(report.read_text())['appliedMigrations']) == 30
    report.unlink(missing_ok=True)
    try:
        verify(dump(available[:15]),migrations,encrypted,report,'synthetic','remote-export')
    except ValueError:
        assert not report.exists()
    else:
        raise AssertionError('pre-expansion backup accepted')
    try:
        verify(dump(available[:29]),migrations,encrypted,report,'synthetic','remote-export')
    except ValueError:
        pass
    else:
        raise AssertionError('29-migration backup accepted')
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
