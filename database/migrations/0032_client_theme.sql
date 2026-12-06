-- Tema da página do cliente gerado por IA a partir da logo (pedido do proprietário, 06/12/2026).
-- Migração ADITIVA: uma linha opcional por restaurante; sem tema, a página continua como antes.
-- O JSON é validado no servidor (listas fechadas de fontes, ícones e estilos; nada de HTML/CSS livre).
CREATE TABLE restaurant_client_theme(
 restaurant_id TEXT PRIMARY KEY REFERENCES restaurants(id),
 theme_json TEXT NOT NULL CHECK(length(theme_json) BETWEEN 2 AND 4000),
 source TEXT NOT NULL DEFAULT 'AI' CHECK(source IN ('AI')),
 updated_at TEXT NOT NULL,
 updated_by TEXT NOT NULL
);
