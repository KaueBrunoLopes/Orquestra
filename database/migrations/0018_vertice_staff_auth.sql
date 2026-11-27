-- VERTICE P2 — autenticacao individual de funcionarios. Esquema ADITIVO.
-- Pareamento de aparelho por codigo de uso unico, bloqueio de PIN e trilha propria.
-- NAO aplicar em D1 remoto antes de backup independente validado e restore isolado.

-- Bloqueio progressivo por funcionario: contador zera no login correto ou na troca de PIN.
ALTER TABLE vertice_staff_members ADD COLUMN failed_pin_attempts INTEGER NOT NULL DEFAULT 0
 CHECK(failed_pin_attempts BETWEEN 0 AND 1000);
ALTER TABLE vertice_staff_members ADD COLUMN locked_until TEXT;

-- Codigo curto exibido UMA vez no portal do restaurante; guardado apenas como digest.
CREATE TABLE vertice_device_pairings (
 id TEXT PRIMARY KEY CHECK(id GLOB 'vdp_*'),
 restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
 code_digest TEXT NOT NULL UNIQUE CHECK(length(code_digest)=64),
 label TEXT NOT NULL CHECK(length(label) BETWEEN 2 AND 80),
 created_at TEXT NOT NULL,
 expires_at TEXT NOT NULL,
 consumed_at TEXT,
 device_id TEXT,
 UNIQUE(restaurant_id,id),
 FOREIGN KEY(restaurant_id,device_id) REFERENCES vertice_staff_devices(restaurant_id,id),
 CHECK((consumed_at IS NULL AND device_id IS NULL) OR (consumed_at IS NOT NULL AND device_id IS NOT NULL))
);
CREATE INDEX idx_vertice_pairings_tenant ON vertice_device_pairings(restaurant_id,expires_at,consumed_at);

-- Trilha de auditoria da equipe. Sem PIN, token, cookie ou dado pessoal de cliente.
CREATE TABLE vertice_staff_audit (
 id TEXT PRIMARY KEY CHECK(id GLOB 'vsa_*'),
 restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
 actor_type TEXT NOT NULL CHECK(actor_type IN ('RESTAURANT','STAFF','DEVICE','SYSTEM')),
 actor_ref TEXT,
 action TEXT NOT NULL CHECK(length(action) BETWEEN 3 AND 60),
 target_type TEXT NOT NULL CHECK(target_type IN ('STAFF','DEVICE','PAIRING','SESSION')),
 target_id TEXT,
 occurred_at TEXT NOT NULL
);
CREATE INDEX idx_vertice_staff_audit ON vertice_staff_audit(restaurant_id,occurred_at);
