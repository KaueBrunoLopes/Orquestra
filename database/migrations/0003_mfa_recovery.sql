-- A sessão que efetivamente consome um código de recuperação fica registrada para evitar reutilização entre logins concorrentes.
ALTER TABLE admin_recovery_codes ADD COLUMN used_by_session_id TEXT;
CREATE INDEX idx_admin_recovery_unused ON admin_recovery_codes(admin_id,used_at);
