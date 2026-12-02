-- P2: TOTP individual, isolado por restaurante, sem modificar MFA administrativo.
-- Aplicar remotamente SOMENTE após recuperação D1 comprovada.
ALTER TABLE vertice_staff_sessions ADD COLUMN mfa_verified_at TEXT;
CREATE TABLE vertice_staff_mfa (
 restaurant_id TEXT NOT NULL,
 staff_id TEXT NOT NULL,
 secret_ciphertext TEXT NOT NULL CHECK(length(secret_ciphertext) BETWEEN 60 AND 250),
 enrollment_session_id TEXT REFERENCES vertice_staff_sessions(id),
 enrollment_expires_at TEXT,
 activated_at TEXT,
 last_step INTEGER NOT NULL DEFAULT -1 CHECK(last_step>=-1),
 proof_nonce TEXT,
 PRIMARY KEY(restaurant_id,staff_id),
 FOREIGN KEY(restaurant_id,staff_id) REFERENCES vertice_staff_members(restaurant_id,id),
 CHECK((activated_at IS NULL AND enrollment_session_id IS NOT NULL AND enrollment_expires_at IS NOT NULL)
 OR (activated_at IS NOT NULL AND enrollment_session_id IS NULL AND enrollment_expires_at IS NULL))
);
CREATE TABLE vertice_staff_mfa_recovery (
 restaurant_id TEXT NOT NULL,
 staff_id TEXT NOT NULL,
 code_digest TEXT NOT NULL CHECK(length(code_digest)=64),
 used_at TEXT,
 proof_nonce TEXT,
 PRIMARY KEY(restaurant_id,staff_id,code_digest),
 FOREIGN KEY(restaurant_id,staff_id) REFERENCES vertice_staff_mfa(restaurant_id,staff_id)
);
