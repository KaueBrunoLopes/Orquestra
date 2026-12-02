-- P4: versão imutável da configuração de produção e roteamento congelado por item.
CREATE TABLE vertice_kds_configs (
 restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
 revision INTEGER NOT NULL CHECK(revision>0),
 mode TEXT NOT NULL CHECK(mode IN ('CENTRAL','SECTORS')),
 config_json TEXT NOT NULL CHECK(json_valid(config_json)),
 actor_staff_id TEXT NOT NULL,
 mutation_id TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL,
 PRIMARY KEY(restaurant_id,revision),
 FOREIGN KEY(restaurant_id,actor_staff_id) REFERENCES vertice_staff_members(restaurant_id,id)
);
CREATE TRIGGER vertice_kds_config_immutable BEFORE UPDATE ON vertice_kds_configs BEGIN SELECT RAISE(ABORT,'VERTICE_KDS_CONFIG_IMMUTABLE'); END;
CREATE TRIGGER vertice_kds_config_no_delete BEFORE DELETE ON vertice_kds_configs BEGIN SELECT RAISE(ABORT,'VERTICE_KDS_CONFIG_IMMUTABLE'); END;
ALTER TABLE vertice_order_items ADD COLUMN kds_config_revision INTEGER NOT NULL DEFAULT 0 CHECK(kds_config_revision>=0);
ALTER TABLE vertice_order_items ADD COLUMN station_id TEXT;
ALTER TABLE vertice_order_items ADD COLUMN station_name TEXT NOT NULL DEFAULT 'Fila central';
ALTER TABLE vertice_order_items ADD COLUMN production_flow_json TEXT NOT NULL DEFAULT '[{"label":"Recebido","state":"RECEIVED"},{"label":"Em preparo","state":"IN_PREPARATION"},{"label":"Pronto","state":"READY"}]' CHECK(json_valid(production_flow_json));
ALTER TABLE vertice_order_items ADD COLUMN production_step INTEGER NOT NULL DEFAULT 0 CHECK(production_step>=0);
CREATE INDEX idx_vertice_kds_queue ON vertice_order_items(restaurant_id,station_id,state,created_at);
CREATE TRIGGER vertice_kds_routing_immutable BEFORE UPDATE OF kds_config_revision,station_id,station_name,production_flow_json ON vertice_order_items
 BEGIN SELECT RAISE(ABORT,'VERTICE_KDS_ROUTING_IMMUTABLE'); END;
CREATE TABLE vertice_kds_transitions (
 id TEXT PRIMARY KEY CHECK(id GLOB 'vkt_*'),
 restaurant_id TEXT NOT NULL,
 item_id TEXT NOT NULL,
 actor_staff_id TEXT NOT NULL,
 source_step INTEGER NOT NULL CHECK(source_step>=0),
 target_step INTEGER NOT NULL CHECK(target_step=source_step+1),
 target_state TEXT NOT NULL CHECK(target_state IN ('IN_PREPARATION','READY')),
 result_revision INTEGER NOT NULL CHECK(result_revision>1),
 idempotency_key TEXT NOT NULL CHECK(length(idempotency_key) BETWEEN 16 AND 80),
 fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
 occurred_at TEXT NOT NULL,
 UNIQUE(restaurant_id,id), UNIQUE(restaurant_id,idempotency_key),
 FOREIGN KEY(restaurant_id,item_id) REFERENCES vertice_order_items(restaurant_id,id),
 FOREIGN KEY(restaurant_id,actor_staff_id) REFERENCES vertice_staff_members(restaurant_id,id)
);
CREATE TABLE vertice_delivery_evidence (
 restaurant_id TEXT NOT NULL,
 item_id TEXT NOT NULL,
 transition_id TEXT NOT NULL,
 event_type TEXT NOT NULL DEFAULT 'DELIVERY_AUTO_RECORDED' CHECK(event_type='DELIVERY_AUTO_RECORDED'),
 actor_type TEXT NOT NULL DEFAULT 'SYSTEM' CHECK(actor_type='SYSTEM'),
 delivery_evidence TEXT NOT NULL DEFAULT 'AUTO_ASSUMED' CHECK(delivery_evidence='AUTO_ASSUMED'),
 occurred_at TEXT NOT NULL,
 PRIMARY KEY(restaurant_id,item_id),
 FOREIGN KEY(restaurant_id,item_id) REFERENCES vertice_order_items(restaurant_id,id),
 FOREIGN KEY(restaurant_id,transition_id) REFERENCES vertice_kds_transitions(restaurant_id,id)
);
CREATE TRIGGER vertice_kds_transition_immutable BEFORE UPDATE ON vertice_kds_transitions BEGIN SELECT RAISE(ABORT,'VERTICE_KDS_TRANSITION_IMMUTABLE'); END;
CREATE TRIGGER vertice_kds_transition_no_delete BEFORE DELETE ON vertice_kds_transitions BEGIN SELECT RAISE(ABORT,'VERTICE_KDS_TRANSITION_IMMUTABLE'); END;
CREATE TRIGGER vertice_delivery_immutable BEFORE UPDATE ON vertice_delivery_evidence BEGIN SELECT RAISE(ABORT,'VERTICE_DELIVERY_IMMUTABLE'); END;
CREATE TRIGGER vertice_delivery_no_delete BEFORE DELETE ON vertice_delivery_evidence BEGIN SELECT RAISE(ABORT,'VERTICE_DELIVERY_IMMUTABLE'); END;
