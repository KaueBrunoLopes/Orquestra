-- Toda ocupação com pedidos habilitados exige encerramento financeiro explícito,
-- inclusive se nunca houve consumo. Operações legadas não podem contornar o caixa.
-- Complementa 0020 (comanda aberta, inclusive módulo OFF) e 0026 (integridade financeira).
CREATE TRIGGER vertice_occupancy_requires_settlement BEFORE UPDATE OF closed_at ON table_sessions
 WHEN OLD.closed_at IS NULL AND NEW.closed_at IS NOT NULL
 AND EXISTS(SELECT 1 FROM vertice_restaurant_modules WHERE restaurant_id=OLD.restaurant_id AND orders_enabled=1)
 AND NOT EXISTS(SELECT 1 FROM vertice_checks c JOIN vertice_financial_closures f
   ON f.restaurant_id=c.restaurant_id AND f.check_id=c.id
   WHERE c.restaurant_id=OLD.restaurant_id AND c.table_session_id=OLD.id
   AND c.closed_at=NEW.closed_at AND f.closed_at=NEW.closed_at)
 BEGIN SELECT RAISE(ABORT,'VERTICE_CHECK_OPEN'); END;
