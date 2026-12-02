-- Transferência de itens/cadeiras após reconciliação explícita.
-- Estornos integrais preservam histórico e deixam o saldo fixo por comanda/cadeira zerado.
-- Qualquer valor fixo líquido (pagamento ou baixa) mantém o bloqueio.
DROP TRIGGER vertice_financial_transfer_guard;
CREATE TRIGGER vertice_financial_transfer_guard BEFORE UPDATE OF current_check_id,seat_number ON vertice_order_items
 WHEN (NEW.current_check_id<>OLD.current_check_id OR NEW.seat_number IS NOT OLD.seat_number)
 AND EXISTS(SELECT 1 FROM vertice_financial_effects e WHERE e.restaurant_id=OLD.restaurant_id
 AND e.check_id IN (OLD.current_check_id,NEW.current_check_id) AND e.item_id IS NULL
 GROUP BY e.check_id,e.seat_number HAVING SUM(e.signed_cents)<>0)
 BEGIN SELECT RAISE(ABORT,'VERTICE_FINANCIAL_RECONCILIATION'); END;
