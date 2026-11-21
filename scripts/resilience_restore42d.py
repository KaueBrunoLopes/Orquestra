"""4.2-D — desastre e rollback de DADOS inteiramente OFFLINE, SQLite fictício.

Não executa Wrangler, Cloudflare, acesso externo, Time Travel remoto,
exportações de produção ou migrations reversas. Resultados RPO/RTO são
exclusivamente os da fixture local; não equivalem a garantias do D1.
"""
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter
import hashlib
import sqlite3

from free_first_restore_drill import load_schema, insert_fake_restaurant, validate

AT="2026-11-21T16:20:00.000Z"
def digest(path:Path)->str:
    return hashlib.sha256(path.read_bytes()).hexdigest()
def connect(path:Path)->sqlite3.Connection:
    db=sqlite3.connect(path,timeout=10)
    db.execute("PRAGMA foreign_keys=ON")
    return db
def must_match(path:Path,expected:str):
    # Compara checksum ANTES de abrir ou restaurar, para rejeitar arquivos
    # alterados/corrompidos sem executar qualquer operação de restore.
    if digest(path)!=expected:
        raise ValueError("snapshot integrity check failed")
def run():
    with TemporaryDirectory(prefix="orquestra-42d-restore-local-") as temp:
        root=Path(temp)
        source_path=root/"synthetic-live.sqlite3"
        snapshot_path=root/"synthetic-point-in-time.sqlite3"
        recovered_path=root/"synthetic-isolated-restore.sqlite3"
        corrupted_path=root/"synthetic-corrupt.sqlite3"
        # Fixture com TODAS as migrações reais, ambos os tenants e pendências
        # de solicitações normal e rápida.
        with closing(connect(source_path)) as live:
            live.execute("PRAGMA journal_mode=WAL")
            migrations=load_schema(live)
            insert_fake_restaurant(live,"a")
            insert_fake_restaurant(live,"b")
            live.commit()
            validate(live)
            with closing(connect(snapshot_path)) as snapshot:
                started=perf_counter()
                live.backup(snapshot)
                local_backup_s=perf_counter()-started
            reference=digest(snapshot_path)
            assert len(reference)==64
            # Novo chamado criado DEPOIS do snapshot: isto é a perda hipotética
            # caso se opte por voltar no tempo, não resultado de restauração D1.
            live.execute(
                "INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",
                ("req_after_snapshot","rst_a","visit_a","BILL","PENDING","2026-11",AT)
            )
            live.commit()
            # Queda durante gravação: escrita incompleta NÃO fica no banco.
            try:
                with live:
                    live.execute(
                        "UPDATE table_sessions SET closed_at=? WHERE id=?",
                        (AT,"visit_b")
                    )
                    live.execute(
                        "INSERT INTO service_requests(id,restaurant_id,table_session_id,type,status,retention_month,created_at) VALUES(?,?,?,?,?,?,?)",
                        ("req_torn","rst_b","visit_b","BILL","PENDING","2026-11",AT)
                    )
                    raise RuntimeError("simulated crash after two SQL statements")
            except RuntimeError:
                pass
            assert live.execute("SELECT COUNT(*) FROM service_requests WHERE id='req_torn'").fetchone()[0]==0
            assert live.execute("SELECT closed_at FROM table_sessions WHERE id='visit_b'").fetchone()[0] is None
            assert live.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
        # Após perder processo e reabrir, operação posterior ao snapshot
        # sobreviveu, transação interrompida não.
        with closing(connect(source_path)) as source:
            assert source.execute("SELECT COUNT(*) FROM service_requests WHERE id='req_after_snapshot'").fetchone()[0]==1
            assert source.execute("SELECT COUNT(*) FROM service_requests WHERE id='req_torn'").fetchone()[0]==0
            assert not source.execute("PRAGMA foreign_key_check").fetchall()
            # Corrupção deliberada de uma cópia; a cópia original permanece íntegra.
            corrupted_path.write_bytes(snapshot_path.read_bytes()+b"synthetic_tamper")
            try:
                must_match(corrupted_path,reference)
                raise AssertionError("corrupt snapshot accepted")
            except ValueError:
                pass
            must_match(snapshot_path,reference)
            # Restaurar SOMENTE em banco separado e descartável.
            started=perf_counter()
            with closing(connect(snapshot_path)) as snapshot,closing(connect(recovered_path)) as isolated:
                snapshot.backup(isolated)
                isolated.commit()
                isolated.execute("PRAGMA foreign_keys=ON")
                validate(isolated)
                assert isolated.execute("SELECT COUNT(*) FROM service_requests WHERE id='req_after_snapshot'").fetchone()[0]==0
                assert isolated.execute("SELECT COUNT(*) FROM service_requests WHERE id='req_torn'").fetchone()[0]==0
                assert isolated.execute("SELECT public_tag_id FROM nfc_tags WHERE id='nfc_a'").fetchone()[0]==(
                    source.execute("SELECT public_tag_id FROM nfc_tags WHERE id='nfc_a'").fetchone()[0]
                )
                # A restauração fictícia não pode modificar a fonte.
                isolated.execute("UPDATE restaurants SET name='changed only in isolated copy' WHERE id='rst_a'")
                isolated.commit()
            local_restore_s=perf_counter()-started
            assert source.execute("SELECT name FROM restaurants WHERE id='rst_a'").fetchone()[0]!="changed only in isolated copy"
        # Recursos locais são apagados automaticamente ao sair do TemporaryDirectory.
        print(f"4.2-D PASS local restore: {migrations} migrations, 2 tenants; "+
              f"snapshot={local_backup_s:.3f}s; isolated recovery={local_restore_s:.3f}s.")
        print("PASS: WAL, crash transaction rollback, checksum tamper rejection, "+
              "FKs, quick requests, NFC identity, independent source and snapshot cutoff.")
        print("NÃO AFERIDO: recuperação Cloudflare D1, Time Travel, RPO/RTO real, "+
              "restore remoto e rollback Worker.")
if __name__=="__main__":
    run()
