-- Pacote 1 — cadastro seguro de mesas e NFC (aditivo, sem perda de registros).
-- A tabela usa status='BLOCKED' para bloqueio operacional; disabled_at distingue
-- desativacao administrativa. Reativar nao desbloqueia tags individuais.
ALTER TABLE tables ADD COLUMN disabled_at TEXT;
-- Tag retirada nunca e reutilizada: seu ID publico permanece imutavel e bloqueado.
ALTER TABLE nfc_tags ADD COLUMN retired_at TEXT;
-- Marca qual substituicao venceu, impedindo emissao duplicada sob corrida.
ALTER TABLE nfc_tags ADD COLUMN replaced_by_tag_id TEXT;
ALTER TABLE nfc_tags ADD COLUMN access_epoch INTEGER NOT NULL DEFAULT 1 CHECK(access_epoch > 0);
-- Sessao nova e vinculada a UMA tag e sua epoca, para bloqueio por tag sem
-- revogar sessoes de outras tags associadas a mesma mesa.
-- Sessoes historicas sem vinculo mantem a verificacao de tag na rota publica.
ALTER TABLE client_sessions ADD COLUMN nfc_tag_id TEXT REFERENCES nfc_tags(id);
ALTER TABLE client_sessions ADD COLUMN tag_access_epoch INTEGER;
CREATE INDEX idx_client_sessions_tag_epoch ON client_sessions(nfc_tag_id,tag_access_epoch,revoked_at);
-- O nome que constava na abertura nao muda quando a mesa e renomeada.
ALTER TABLE table_sessions ADD COLUMN table_label_snapshot TEXT;
UPDATE table_sessions SET table_label_snapshot=(
 SELECT t.label FROM tables t WHERE t.id=table_sessions.table_id
) WHERE table_label_snapshot IS NULL;
