-- Quantidade nos pedidos do botão próprio (pedido do proprietário, 07/12/2026: "nas bebidas o cliente escolhe a quantidade").
-- Migração aditiva: chamados existentes ficam com 1. Um novo pedido igual da mesma mesa, ainda pendente, soma na quantidade.
ALTER TABLE quick_requests ADD COLUMN quantity INTEGER NOT NULL DEFAULT 1 CHECK(quantity BETWEEN 1 AND 99);
