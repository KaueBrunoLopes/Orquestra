-- Substituição voluntária do autenticador mediante prova de fator existente.
-- Enquanto a confirmação não terminar, o fator ativo e os códigos antigos permanecem válidos.
CREATE TABLE vertice_staff_mfa_rotations (
 restaurant_id TEXT NOT NULL,staff_id TEXT NOT NULL,
 rotation_id TEXT NOT NULL UNIQUE,
 session_id TEXT NOT NULL REFERENCES vertice_staff_sessions(id),
 old_ciphertext TEXT NOT NULL,new_ciphertext TEXT NOT NULL,
 proof_kind TEXT NOT NULL CHECK(proof_kind IN ('TOTP','RECOVERY')),
 proof_value TEXT NOT NULL CHECK(length(proof_value) BETWEEN 1 AND 64),
 expires_at TEXT NOT NULL,
 PRIMARY KEY(restaurant_id,staff_id),
 FOREIGN KEY(restaurant_id,staff_id) REFERENCES vertice_staff_mfa(restaurant_id,staff_id)
);
