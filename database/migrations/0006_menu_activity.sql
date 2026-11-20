-- Pacote 3 / ID 3.1: apenas atividade informativa de abertura do cardápio.
-- Associada à ocupação corrente (nunca à URL NFC/mesa para visitas futuras).
-- A interface deixa de exibir o marcador após 120 s sem nova interação.
-- Nenhuma alteração em chamados, retenção, status de mesas ou tags.
ALTER TABLE table_sessions ADD COLUMN menu_viewed_at TEXT;
