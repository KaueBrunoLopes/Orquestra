-- MENU-P4B1: persistência exclusiva de rascunhos de complementos.
-- Não há coluna/flag de publicação, nenhuma mudança na formação de pedidos.
-- Worker anterior ignora esta tabela; rollback não exige apagar dados.
CREATE TABLE vertice_menu_option_drafts (
 restaurant_id TEXT NOT NULL,
 product_id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision>=1),
 groups_json TEXT NOT NULL CHECK(json_valid(groups_json) AND json_type(groups_json)='array' AND length(CAST(groups_json AS BLOB))<=7800),
 updated_at TEXT NOT NULL,
 PRIMARY KEY(restaurant_id,product_id),
 FOREIGN KEY(restaurant_id,product_id) REFERENCES vertice_menu_products(restaurant_id,id)
);
