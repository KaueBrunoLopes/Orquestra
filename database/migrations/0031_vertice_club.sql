-- Clube de Benefícios simplificado (decisões do proprietário, 06/12/2026).
-- Migração ADITIVA: não altera NFC, chamados, cadastro de clientes 3.9 nem módulos existentes.
-- Módulo OFF por padrão (liberado pela TOORU no Admin) e programa pausado até o restaurante ativar.
ALTER TABLE vertice_restaurant_modules ADD COLUMN loyalty_enabled INTEGER NOT NULL DEFAULT 0 CHECK(loyalty_enabled IN (0,1));

CREATE TABLE vertice_club_settings(
 restaurant_id TEXT PRIMARY KEY REFERENCES restaurants(id),
 active INTEGER NOT NULL DEFAULT 0 CHECK(active IN (0,1)),
 program_name TEXT NOT NULL CHECK(length(program_name) BETWEEN 3 AND 60),
 earn_mode TEXT NOT NULL DEFAULT 'AMOUNT' CHECK(earn_mode IN ('AMOUNT','VISIT','BOTH')),
 points_per_real INTEGER NOT NULL DEFAULT 1 CHECK(points_per_real BETWEEN 1 AND 100),
 visit_points INTEGER NOT NULL DEFAULT 10 CHECK(visit_points BETWEEN 1 AND 10000),
 validity_months INTEGER NOT NULL DEFAULT 12 CHECK(validity_months BETWEEN 1 AND 60),
 rules_note TEXT NOT NULL DEFAULT '' CHECK(length(rules_note)<=600),
 rules_version INTEGER NOT NULL DEFAULT 1 CHECK(rules_version>=1),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>=1),
 updated_at TEXT NOT NULL
);

CREATE TABLE vertice_club_rewards(
 id TEXT PRIMARY KEY CHECK(id GLOB 'vcr_*'),
 restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
 name TEXT NOT NULL CHECK(length(name) BETWEEN 2 AND 60),
 description TEXT NOT NULL DEFAULT '' CHECK(length(description)<=200),
 points_cost INTEGER NOT NULL CHECK(points_cost BETWEEN 1 AND 1000000),
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>=1),
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE(restaurant_id,id)
);
CREATE INDEX idx_club_rewards_tenant ON vertice_club_rewards(restaurant_id,active,points_cost);

-- Membro próprio do Clube (independente do cadastro 3.9 e da sua limpeza por inatividade).
-- Nome e WhatsApp cifrados (CUSTOMER_DATA_KEY); busca só por HMAC. Saldo materializado,
-- sempre conferível contra o livro; seq é a trava otimista de toda movimentação.
CREATE TABLE vertice_club_members(
 id TEXT PRIMARY KEY CHECK(id GLOB 'vcm_*'),
 restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
 name_cipher TEXT NOT NULL,
 phone_cipher TEXT NOT NULL,
 phone_lookup_digest TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','DELETED')),
 balance INTEGER NOT NULL DEFAULT 0 CHECK(balance>=0),
 seq INTEGER NOT NULL DEFAULT 0 CHECK(seq>=0),
 next_expiry_at TEXT,
 terms_version INTEGER NOT NULL CHECK(terms_version>=1),
 joined_via TEXT NOT NULL CHECK(joined_via IN ('CUSTOMER','STAFF')),
 joined_at TEXT NOT NULL,
 last_activity_at TEXT NOT NULL,
 redeem_code_digest TEXT,
 redeem_code_reward_id TEXT,
 redeem_code_expires_at TEXT,
 redeem_code_attempts INTEGER NOT NULL DEFAULT 0 CHECK(redeem_code_attempts>=0),
 UNIQUE(restaurant_id,id),
 UNIQUE(restaurant_id,phone_lookup_digest),
 CHECK(status='ACTIVE' OR balance=0)
);
CREATE INDEX idx_club_members_expiry ON vertice_club_members(next_expiry_at) WHERE status='ACTIVE' AND next_expiry_at IS NOT NULL;
CREATE INDEX idx_club_members_activity ON vertice_club_members(restaurant_id,status,last_activity_at DESC);

-- Livro de pontos: só INSERT. Créditos (EARN) são lotes com validade; o consumo do lote
-- é reconstruído do próprio livro, por isso nenhuma linha precisa ser editada.
CREATE TABLE vertice_club_ledger(
 id TEXT PRIMARY KEY CHECK(id GLOB 'vcl_*'),
 restaurant_id TEXT NOT NULL,
 member_id TEXT NOT NULL,
 seq INTEGER NOT NULL CHECK(seq>=1),
 kind TEXT NOT NULL CHECK(kind IN ('EARN','REDEEM','REVERSAL','EXPIRE','REMOVE')),
 points INTEGER NOT NULL CHECK(points>=1),
 delta INTEGER NOT NULL CHECK(delta<>0 AND abs(delta)=points),
 balance_after INTEGER NOT NULL CHECK(balance_after>=0),
 earn_basis TEXT CHECK(earn_basis IN ('AMOUNT','VISIT')),
 amount_cents INTEGER CHECK(amount_cents IS NULL OR amount_cents BETWEEN 1 AND 10000000),
 reference TEXT CHECK(reference IS NULL OR length(reference) BETWEEN 1 AND 40),
 local_day TEXT CHECK(local_day IS NULL OR local_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
 expires_at TEXT,
 reward_id TEXT,
 reward_name TEXT CHECK(reward_name IS NULL OR length(reward_name) BETWEEN 2 AND 60),
 rules_version INTEGER,
 points_per_real INTEGER,
 reversal_of TEXT,
 reason TEXT CHECK(reason IS NULL OR length(reason) BETWEEN 3 AND 200),
 actor_type TEXT NOT NULL CHECK(actor_type IN ('STAFF','RESTAURANT','SYSTEM')),
 actor_ref TEXT,
 actor_name TEXT CHECK(actor_name IS NULL OR length(actor_name)<=100),
 operation_id TEXT NOT NULL CHECK(length(operation_id) BETWEEN 16 AND 80),
 occurred_at TEXT NOT NULL,
 UNIQUE(restaurant_id,member_id,seq),
 UNIQUE(restaurant_id,operation_id),
 FOREIGN KEY(restaurant_id,member_id) REFERENCES vertice_club_members(restaurant_id,id),
 CHECK((kind IN ('EARN','REDEEM') AND delta=CASE kind WHEN 'EARN' THEN points ELSE -points END) OR kind IN ('REVERSAL','EXPIRE','REMOVE')),
 CHECK(kind NOT IN ('EXPIRE','REMOVE') OR delta<0),
 CHECK(kind<>'EARN' OR (expires_at IS NOT NULL AND earn_basis IS NOT NULL)),
 CHECK(kind<>'REDEEM' OR (reward_id IS NOT NULL AND reward_name IS NOT NULL)),
 CHECK(kind<>'REVERSAL' OR (reversal_of IS NOT NULL AND reason IS NOT NULL)),
 CHECK(kind<>'REVERSAL' OR delta<0 OR expires_at IS NOT NULL)
);
-- A mesma comanda não pontua duas vezes no restaurante.
CREATE UNIQUE INDEX one_club_earn_per_reference ON vertice_club_ledger(restaurant_id,reference) WHERE kind='EARN' AND reference IS NOT NULL;
-- Cada lançamento só pode ser desfeito uma vez.
CREATE UNIQUE INDEX one_club_reversal_per_entry ON vertice_club_ledger(restaurant_id,reversal_of) WHERE reversal_of IS NOT NULL;
CREATE INDEX idx_club_ledger_member ON vertice_club_ledger(restaurant_id,member_id,seq);
CREATE INDEX idx_club_ledger_time ON vertice_club_ledger(restaurant_id,occurred_at);
CREATE TRIGGER vertice_club_ledger_no_update BEFORE UPDATE ON vertice_club_ledger
BEGIN SELECT RAISE(ABORT,'VERTICE_CLUB_LEDGER_IMMUTABLE'); END;
CREATE TRIGGER vertice_club_ledger_no_delete BEFORE DELETE ON vertice_club_ledger
BEGIN SELECT RAISE(ABORT,'VERTICE_CLUB_LEDGER_IMMUTABLE'); END;
-- O saldo do membro só muda junto com a linha do livro de mesma sequência.
CREATE TRIGGER vertice_club_member_balance_matches BEFORE UPDATE OF balance,seq ON vertice_club_members
WHEN NEW.seq<>OLD.seq OR NEW.balance<>OLD.balance
BEGIN
 SELECT RAISE(ABORT,'VERTICE_CLUB_BALANCE_MISMATCH') WHERE NOT EXISTS(
  SELECT 1 FROM vertice_club_ledger l WHERE l.restaurant_id=NEW.restaurant_id AND l.member_id=NEW.id
   AND l.seq=NEW.seq AND l.balance_after=NEW.balance) OR NEW.seq<=OLD.seq;
END;
