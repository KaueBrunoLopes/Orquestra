-- Preferência visual por restaurante. Não modifica tags, mesas, sessões ou prioridade da fila.
-- Sem linha = ordem original (MENU, WAITER, BILL, QUICK).
CREATE TABLE restaurant_nfc_button_order(
 restaurant_id TEXT PRIMARY KEY REFERENCES restaurants(id) ON DELETE CASCADE,
 order_json TEXT NOT NULL CHECK(
  CASE WHEN json_valid(order_json) THEN
   json_type(order_json)='array' AND json_array_length(order_json)=4 AND length(order_json)<=128
  ELSE 0 END
 ),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
 updated_at TEXT NOT NULL
);
