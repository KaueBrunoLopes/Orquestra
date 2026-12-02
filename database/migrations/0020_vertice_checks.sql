-- P3: comanda por ocupacao, rodadas imutaveis e itens com snapshot de preco.
-- Nao habilitar orders nem aplicar remotamente antes de backup/restore e P6.
CREATE TABLE vertice_order_settings (
 restaurant_id TEXT PRIMARY KEY REFERENCES restaurants(id),
 order_mode TEXT NOT NULL CHECK(order_mode IN ('WAITER','NFC','BOTH')),
 nfc_needs_approval INTEGER NOT NULL CHECK(nfc_needs_approval IN (0,1)),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
 updated_at TEXT NOT NULL,
 mutation_id TEXT
);
-- Ausencia de configuracao significa pedidos indisponiveis, sem novos defaults comerciais.
CREATE TABLE vertice_checks (
 id TEXT PRIMARY KEY CHECK(id GLOB 'vck_*'),
 restaurant_id TEXT NOT NULL,
 table_session_id TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
 opened_at TEXT NOT NULL,
 closed_at TEXT,
 UNIQUE(restaurant_id,id),
 UNIQUE(restaurant_id,table_session_id),
 FOREIGN KEY(restaurant_id,table_session_id) REFERENCES table_sessions(restaurant_id,id),
 CHECK(closed_at IS NULL OR closed_at>=opened_at)
);
CREATE TABLE vertice_check_rounds (
 id TEXT PRIMARY KEY CHECK(id GLOB 'vrd_*'),
 restaurant_id TEXT NOT NULL,
 check_id TEXT NOT NULL,
 origin TEXT NOT NULL CHECK(origin IN ('WAITER','NFC')),
 actor_ref TEXT NOT NULL,
 idempotency_key TEXT NOT NULL CHECK(length(idempotency_key) BETWEEN 16 AND 80),
 fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
 result_revision INTEGER NOT NULL CHECK(result_revision>0),
 item_count INTEGER NOT NULL CHECK(item_count BETWEEN 1 AND 50),
 total_cents INTEGER NOT NULL CHECK(typeof(total_cents)='integer' AND total_cents>=0),
 created_at TEXT NOT NULL,
 UNIQUE(restaurant_id,id),
 UNIQUE(restaurant_id,idempotency_key),
 UNIQUE(restaurant_id,check_id,result_revision),
 FOREIGN KEY(restaurant_id,check_id) REFERENCES vertice_checks(restaurant_id,id)
);
CREATE TABLE vertice_order_items (
 id TEXT PRIMARY KEY CHECK(id GLOB 'voi_*'),
 restaurant_id TEXT NOT NULL,
 round_id TEXT NOT NULL,
 current_check_id TEXT NOT NULL,
 product_id TEXT NOT NULL,
 product_revision INTEGER NOT NULL CHECK(product_revision>0),
 product_name TEXT NOT NULL CHECK(length(product_name) BETWEEN 2 AND 120),
 unit_price_cents INTEGER NOT NULL CHECK(typeof(unit_price_cents)='integer' AND unit_price_cents BETWEEN 0 AND 100000000),
 quantity INTEGER NOT NULL CHECK(typeof(quantity)='integer' AND quantity BETWEEN 1 AND 99),
 origin TEXT NOT NULL CHECK(origin IN ('WAITER','NFC')),
 seat_number INTEGER CHECK(seat_number BETWEEN 1 AND 60),
 note TEXT NOT NULL DEFAULT '' CHECK(length(note)<=160),
 state TEXT NOT NULL CHECK(state IN ('AWAITING_APPROVAL','RECEIVED','IN_PREPARATION','READY','CANCELLED')),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
 created_at TEXT NOT NULL,
 UNIQUE(restaurant_id,id),
 FOREIGN KEY(restaurant_id,round_id) REFERENCES vertice_check_rounds(restaurant_id,id),
 FOREIGN KEY(restaurant_id,current_check_id) REFERENCES vertice_checks(restaurant_id,id),
 FOREIGN KEY(restaurant_id,product_id) REFERENCES vertice_menu_products(restaurant_id,id),
 CHECK(origin<>'NFC' OR seat_number IS NULL)
);
CREATE INDEX idx_vertice_items_check ON vertice_order_items(restaurant_id,current_check_id,state);
CREATE INDEX idx_vertice_items_round ON vertice_order_items(restaurant_id,round_id);
-- Rodadas e snapshots nunca perdem autoria/preco; transferencias futuras alteram apenas alocacao.
CREATE TRIGGER vertice_round_immutable BEFORE UPDATE ON vertice_check_rounds
 BEGIN SELECT RAISE(ABORT,'VERTICE_ROUND_IMMUTABLE'); END;
CREATE TRIGGER vertice_round_no_delete BEFORE DELETE ON vertice_check_rounds
 BEGIN SELECT RAISE(ABORT,'VERTICE_ROUND_IMMUTABLE'); END;
CREATE TRIGGER vertice_item_snapshot_immutable BEFORE UPDATE OF id,restaurant_id,round_id,product_id,product_revision,product_name,unit_price_cents,quantity,origin,note,created_at ON vertice_order_items
 BEGIN SELECT RAISE(ABORT,'VERTICE_ITEM_SNAPSHOT_IMMUTABLE'); END;
CREATE TRIGGER vertice_item_no_delete BEFORE DELETE ON vertice_order_items
 BEGIN SELECT RAISE(ABORT,'VERTICE_ITEM_SNAPSHOT_IMMUTABLE'); END;
CREATE TRIGGER vertice_item_origin_match BEFORE INSERT ON vertice_order_items
 WHEN NOT EXISTS(SELECT 1 FROM vertice_check_rounds r WHERE r.restaurant_id=NEW.restaurant_id AND r.id=NEW.round_id AND r.origin=NEW.origin AND r.check_id=NEW.current_check_id)
 BEGIN SELECT RAISE(ABORT,'VERTICE_ROUND_ITEM_MISMATCH'); END;
-- Cinto de seguranca transacional: nem BILL nem release legado podem encerrar
-- ocupacao que possui comanda aberta, inclusive se o modulo for desligado.
-- P6 fara o fechamento autorizado da comanda antes de fechar a ocupacao.
CREATE TRIGGER vertice_guard_occupancy_close BEFORE UPDATE OF closed_at ON table_sessions
 WHEN OLD.closed_at IS NULL AND NEW.closed_at IS NOT NULL AND EXISTS(
  SELECT 1 FROM vertice_checks c WHERE c.restaurant_id=OLD.restaurant_id AND c.table_session_id=OLD.id AND c.closed_at IS NULL)
 BEGIN SELECT RAISE(ABORT,'VERTICE_CHECK_OPEN'); END;
