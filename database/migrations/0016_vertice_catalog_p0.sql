-- VERTICE P0/P1: módulos OFF por padrão e catálogo nativo multi-tenant.
-- Migração ADITIVA; não altera as tabelas NFC, chamados ou contas legadas.
-- NÃO APLICAR em D1 remoto até o backup independente e restore isolado serem comprovados.
CREATE TABLE vertice_restaurant_modules (
 restaurant_id TEXT PRIMARY KEY REFERENCES restaurants(id),
 menu_enabled INTEGER NOT NULL DEFAULT 0 CHECK(menu_enabled IN (0,1)),
 orders_enabled INTEGER NOT NULL DEFAULT 0 CHECK(orders_enabled IN (0,1)),
 staff_enabled INTEGER NOT NULL DEFAULT 0 CHECK(staff_enabled IN (0,1)),
 kds_enabled INTEGER NOT NULL DEFAULT 0 CHECK(kds_enabled IN (0,1)),
 billing_enabled INTEGER NOT NULL DEFAULT 0 CHECK(billing_enabled IN (0,1)),
 manual_print_enabled INTEGER NOT NULL DEFAULT 0 CHECK(manual_print_enabled IN (0,1)),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
 updated_at TEXT NOT NULL,
 CHECK(orders_enabled=0 OR menu_enabled=1),
 CHECK(kds_enabled=0 OR orders_enabled=1),
 CHECK(billing_enabled=0 OR orders_enabled=1),
 CHECK(manual_print_enabled=0 OR kds_enabled=1)
);
CREATE TABLE vertice_menu_categories (
 id TEXT PRIMARY KEY CHECK(id GLOB 'vmc_*'),
 restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
 name TEXT NOT NULL CHECK(length(name) BETWEEN 2 AND 80),
 position INTEGER NOT NULL DEFAULT 0 CHECK(position BETWEEN 0 AND 9999),
 visible INTEGER NOT NULL DEFAULT 1 CHECK(visible IN (0,1)),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE(restaurant_id,id)
);
CREATE INDEX idx_vertice_categories_tenant ON vertice_menu_categories(restaurant_id,visible,position,id);
CREATE TABLE vertice_menu_products (
 id TEXT PRIMARY KEY CHECK(id GLOB 'vmp_*'),
 restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
 category_id TEXT NOT NULL,
 name TEXT NOT NULL CHECK(length(name) BETWEEN 2 AND 120),
 description TEXT NOT NULL DEFAULT '' CHECK(length(description)<=800),
 price_cents INTEGER NOT NULL CHECK(price_cents BETWEEN 0 AND 100000000),
 photo_url TEXT CHECK(photo_url IS NULL OR length(photo_url)<=2048),
 availability TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK(availability IN ('AVAILABLE','SOLD_OUT','ARCHIVED')),
 position INTEGER NOT NULL DEFAULT 0 CHECK(position BETWEEN 0 AND 9999),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE(restaurant_id,id),
 FOREIGN KEY(restaurant_id,category_id) REFERENCES vertice_menu_categories(restaurant_id,id)
);
CREATE INDEX idx_vertice_products_tenant ON vertice_menu_products(restaurant_id,availability,category_id,position,id);
