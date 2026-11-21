"""ORQUESTRA 4.2-D — ensaio de crise em SQLite TOTALMENTE ISOLADO.

Separa checkpoint, gravações pós-checkpoint, transação quebrada, snapshot
adulterado, recuperação para OUTRO arquivo, evento outbox idempotente e
imutabilidade de NFC. Nenhum comando remoto/cloudflare/banco de clientes.
"""
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter
import hashlib
import json
import sqlite3

from free_first_restore_drill import load_schema,insert_fake_restaurant,validate

DATE="2026-11-21T20:00:00.000Z"
def connect(path):
    conn=sqlite3.connect(path,timeout=10)
    conn.execute("PRAGMA foreign_keys=ON")
    return conn

def checksum(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def event(tenant,version):
    return (
        "evt_"+tenant+"_"+str(version),tenant,"request.created",version,
        json.dumps({"eventId":"evt_"+tenant+"_"+str(version),
                    "restaurantId":tenant,"type":"request.created",
                    "payload":{"requestId":"req_"+tenant[-1]}}),
        DATE
    )

def main():
    with TemporaryDirectory(prefix="orquestra-42d-crisis-") as name:
        root=Path(name)
        active=root/"synthetic-live.sqlite"
        checkpoint=root/"synthetic-snapshot.sqlite"
        recovered=root/"synthetic-recovered.sqlite"
        tampered=root/"synthetic-tampered.sqlite"
        with closing(connect(active)) as live:
            live.execute("PRAGMA journal_mode=WAL")
            n=load_schema(live)
            assert n>=13
            insert_fake_restaurant(live,"a")
            insert_fake_restaurant(live,"b")
            for tenant in ("rst_a","rst_b"):
                live.execute("INSERT INTO event_outbox(id,restaurant_id,event_type,event_version,payload,created_at) VALUES(?,?,?,?,?,?)",event(tenant,1))
            live.commit()
            validate(live)
            with closing(connect(checkpoint)) as snap:
                started=perf_counter()
                live.backup(snap)
                duration_snapshot=perf_counter()-started
            signature=checksum(checkpoint)
            assert len(signature)==64
            tampered.write_bytes(checkpoint.read_bytes()+b"invalid-checksum")
            assert checksum(tampered)!=signature

            # Change AFTER checkpoint = would be LOST if restoring checkpoint.
            live.execute("UPDATE service_requests SET status='ATTENDED',completed_at=? WHERE id='req_a'",(DATE,))
            live.execute("INSERT INTO event_outbox(id,restaurant_id,event_type,event_version,payload,created_at) VALUES(?,?,?,?,?,?)",event("rst_a",2))
            live.commit()
            try:
                with live:
                    live.execute("DELETE FROM quick_requests WHERE id='quick_b'")
                    live.execute("UPDATE restaurants SET name='torn' WHERE id='rst_b'")
                    raise RuntimeError("synthetic power failure")
            except RuntimeError:
                pass
            assert live.execute("SELECT COUNT(*) FROM quick_requests WHERE id='quick_b'").fetchone()[0]==1
            assert live.execute("SELECT name FROM restaurants WHERE id='rst_b'").fetchone()[0]!="torn"
            assert live.execute("PRAGMA integrity_check").fetchone()[0]=="ok"

        with closing(connect(active)) as live:
            # Checkpoint original not corrupted; restored into a NEW file.
            assert checksum(checkpoint)==signature
            with closing(connect(checkpoint)) as snap,closing(connect(recovered)) as restored:
                started=perf_counter()
                snap.backup(restored)
                restored.commit()
                duration_restore=perf_counter()-started
                restored.execute("PRAGMA foreign_keys=ON")
                validate(restored)
                assert restored.execute("SELECT status FROM service_requests WHERE id='req_a'").fetchone()[0]=="PENDING"
                assert live.execute("SELECT status FROM service_requests WHERE id='req_a'").fetchone()[0]=="ATTENDED"
                assert restored.execute("SELECT COUNT(*) FROM event_outbox WHERE restaurant_id='rst_a'").fetchone()[0]==1
                assert live.execute("SELECT COUNT(*) FROM event_outbox WHERE restaurant_id='rst_a'").fetchone()[0]==2

                # Retrying the same message ID/version must not duplicate.
                restored.execute("INSERT OR IGNORE INTO event_outbox(id,restaurant_id,event_type,event_version,payload,created_at) VALUES(?,?,?,?,?,?)",event("rst_a",1))
                restored.execute("INSERT OR IGNORE INTO event_outbox(id,restaurant_id,event_type,event_version,payload,created_at) VALUES(?,?,?,?,?,?)",event("rst_a",1))
                restored.commit()
                assert restored.execute("SELECT COUNT(*) FROM event_outbox WHERE restaurant_id='rst_a'").fetchone()[0]==1
                assert restored.execute("SELECT COUNT(*) FROM event_outbox WHERE restaurant_id='rst_b'").fetchone()[0]==1
                assert restored.execute("SELECT public_tag_id FROM nfc_tags WHERE id='nfc_a'").fetchone()[0]==live.execute("SELECT public_tag_id FROM nfc_tags WHERE id='nfc_a'").fetchone()[0]
                assert not restored.execute("PRAGMA foreign_key_check").fetchall()
                assert restored.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
            # Recovering A cannot mutate source or B.
            assert live.execute("SELECT COUNT(*) FROM quick_requests WHERE restaurant_id='rst_b'").fetchone()[0]==1

        print("4.2-D CRISE LOCAL PASS: "+
              str(n)+" migrations; A/B isolados; WAL; checkpoint e hash; "+
              "transação interrompida; evento idempotente; NFC preservado.")
        print("Snapshot local: %.4fs | restauração local: %.4fs"%
              (duration_snapshot,duration_restore))
        print("LIMITAÇÃO: operações 100% locais; nenhum RTO/RPO remoto ou D1 Time Travel restore foi testado.")
if __name__=="__main__":
    main()
